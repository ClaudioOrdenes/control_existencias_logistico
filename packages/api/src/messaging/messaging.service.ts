import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import * as amqp from 'amqp-connection-manager';
import { ChannelWrapper, AmqpConnectionManager } from 'amqp-connection-manager';
import { ConsumeMessage, Channel } from 'amqplib';
import { randomUUID } from 'crypto';
import {
  EXCHANGES,
  QUEUES,
  DLX_EXCHANGE,
  DLQ_SUFFIX,
  MAX_RETRIES,
  RETRY_DELAY_MS,
  MESSAGING_CONFIG,
  ExchangeName,
  QueueConfig,
} from './messaging.constants';
import {
  MessageEnvelope,
  MessageHandler,
  PoolName,
  PublishOptions,
} from './messaging.interfaces';

@Injectable()
export class MessagingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MessagingService.name);
  private connection!: AmqpConnectionManager;
  private channelWrapper!: ChannelWrapper;
  private connected = false;

  async onModuleInit(): Promise<void> {
    const url = this.buildConnectionUrl();
    this.logger.log(`Connecting to RabbitMQ...`);

    this.connection = amqp.connect([url], {
      heartbeatIntervalInSeconds: 30,
      reconnectTimeInSeconds: 5,
    });

    this.connection.on('connect', () => {
      this.connected = true;
      this.logger.log('Connected to RabbitMQ');
    });

    this.connection.on('disconnect', ({ err }) => {
      this.connected = false;
      this.logger.warn(`Disconnected from RabbitMQ: ${err?.message || 'unknown'}`);
    });

    this.channelWrapper = this.connection.createChannel({
      json: true,
      setup: async (channel: Channel) => {
        await this.setupTopology(channel);
      },
    });

    await this.channelWrapper.waitForConnect();
    this.logger.log('RabbitMQ channel ready');
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.channelWrapper?.close();
      await this.connection?.close();
      this.logger.log('RabbitMQ connection closed');
    } catch (err) {
      this.logger.warn(`Error closing RabbitMQ: ${(err as Error).message}`);
    }
  }

  /**
   * Publish a typed message to a specific exchange.
   */
  async publish<T>(
    exchange: ExchangeName,
    routingKey: string,
    payload: T,
    source: PoolName,
    eventType: string,
    options?: PublishOptions,
  ): Promise<string> {
    const messageId = randomUUID();
    const envelope: MessageEnvelope<T> = {
      messageId,
      timestamp: new Date().toISOString(),
      source,
      eventType,
      payload,
      retryCount: 0,
      correlationId: options?.correlationId || randomUUID(),
    };

    await this.channelWrapper.publish(exchange, routingKey, envelope, {
      persistent: true,
      messageId,
      correlationId: envelope.correlationId,
      timestamp: Date.now(),
      headers: {
        'x-source-pool': source,
        'x-event-type': eventType,
      },
      ...(options?.priority !== undefined && { priority: options.priority }),
      ...(options?.expiration !== undefined && { expiration: String(options.expiration) }),
    });

    this.logger.debug(
      `Published [${eventType}] to ${exchange}/${routingKey} (id=${messageId})`,
    );

    return messageId;
  }

  /**
   * Subscribe to a queue with a typed handler.
   * Handles dead letter routing on failure and retry logic.
   */
  async subscribe<T>(
    queueConfig: QueueConfig,
    handler: MessageHandler<T>,
  ): Promise<void> {
    await this.channelWrapper.addSetup(async (channel: Channel) => {
      await channel.consume(
        queueConfig.name,
        async (msg: ConsumeMessage | null) => {
          if (!msg) return;

          try {
            const envelope = JSON.parse(
              msg.content.toString(),
            ) as MessageEnvelope<T>;

            await handler(envelope);
            channel.ack(msg);
          } catch (err) {
            const retryCount = (msg.properties.headers?.['x-retry-count'] as number) || 0;

            if (retryCount < MAX_RETRIES) {
              this.logger.warn(
                `Message ${msg.properties.messageId} failed (attempt ${retryCount + 1}/${MAX_RETRIES}): ${(err as Error).message}`,
              );
              // Reject and let DLX handle retry with delay
              channel.nack(msg, false, false);
            } else {
              this.logger.error(
                `Message ${msg.properties.messageId} exhausted retries, moving to DLQ`,
              );
              channel.nack(msg, false, false);
            }
          }
        },
        { noAck: false },
      );

      this.logger.log(`Subscribed to queue: ${queueConfig.name}`);
    });
  }

  /**
   * Check if the RabbitMQ connection is healthy.
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Get connection details for health check reporting.
   */
  getConnectionStatus(): { connected: boolean; channelCount: number } {
    return {
      connected: this.connected,
      channelCount: this.connection?.channelCount ?? 0,
    };
  }

  /**
   * Build AMQP connection URL from environment variables.
   */
  private buildConnectionUrl(): string {
    // Prefer full URL if provided
    const fullUrl = process.env[MESSAGING_CONFIG.ENV_URL];
    if (fullUrl) {
      return fullUrl;
    }

    // Build from individual components
    const host = process.env[MESSAGING_CONFIG.ENV_HOST] || 'localhost';
    const port = process.env[MESSAGING_CONFIG.ENV_PORT] || '5672';
    const user = process.env[MESSAGING_CONFIG.ENV_USER] || 'guest';
    const password = process.env[MESSAGING_CONFIG.ENV_PASSWORD] || 'guest';
    const vhost = process.env[MESSAGING_CONFIG.ENV_VHOST] || '/';

    return `amqp://${user}:${password}@${host}:${port}${vhost === '/' ? '' : `/${vhost}`}`;
  }

  /**
   * Set up all exchanges, queues, and bindings.
   * Includes dead letter exchange (DLX) configuration for retry logic.
   */
  private async setupTopology(channel: Channel): Promise<void> {
    // 1. Assert Dead Letter Exchange
    await channel.assertExchange(DLX_EXCHANGE, 'direct', { durable: true });

    // 2. Assert main exchanges (topic type for flexible routing)
    for (const exchangeName of Object.values(EXCHANGES)) {
      await channel.assertExchange(exchangeName, 'topic', { durable: true });
    }

    // 3. Assert queues with DLX configuration and bind them
    for (const queueConfig of Object.values(QUEUES)) {
      // Main queue with DLX routing
      await channel.assertQueue(queueConfig.name, {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': DLX_EXCHANGE,
          'x-dead-letter-routing-key': queueConfig.name + DLQ_SUFFIX,
        },
      });

      // Bind main queue to its exchange
      await channel.bindQueue(
        queueConfig.name,
        queueConfig.exchange,
        queueConfig.routingKey,
      );

      // Dead letter queue for this queue
      const dlqName = queueConfig.name + DLQ_SUFFIX;
      await channel.assertQueue(dlqName, {
        durable: true,
        arguments: {
          // Messages in DLQ get re-routed back to main exchange after delay
          'x-dead-letter-exchange': queueConfig.exchange,
          'x-dead-letter-routing-key': queueConfig.routingKey,
          'x-message-ttl': RETRY_DELAY_MS,
        },
      });

      // Bind DLQ to DLX
      await channel.bindQueue(dlqName, DLX_EXCHANGE, dlqName);
    }

    this.logger.log('RabbitMQ topology configured successfully');
  }
}
