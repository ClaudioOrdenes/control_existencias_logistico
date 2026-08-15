import { Module, Global } from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { MessagingHealthIndicator } from './messaging.health';

/**
 * Global messaging module providing RabbitMQ integration for BPMN message flows.
 *
 * Exports:
 * - MessagingService: Publish/subscribe to exchanges between pools
 * - MessagingHealthIndicator: Health check for RabbitMQ connection
 *
 * Configuration via environment variables:
 * - RABBITMQ_URL (full connection string, takes precedence)
 * - RABBITMQ_HOST, RABBITMQ_PORT, RABBITMQ_USER, RABBITMQ_PASSWORD, RABBITMQ_VHOST
 */
@Global()
@Module({
  providers: [MessagingService, MessagingHealthIndicator],
  exports: [MessagingService, MessagingHealthIndicator],
})
export class MessagingModule {}
