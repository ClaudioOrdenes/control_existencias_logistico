import { Test, TestingModule } from '@nestjs/testing';
import { MessagingService } from './messaging.service';
import { MessagingHealthIndicator } from './messaging.health';
import {
  EXCHANGES,
  QUEUES,
  DLX_EXCHANGE,
  DLQ_SUFFIX,
  RETRY_DELAY_MS,
} from './messaging.constants';

// Mock amqp-connection-manager
const mockChannel = {
  assertExchange: jest.fn().mockResolvedValue(undefined),
  assertQueue: jest.fn().mockResolvedValue(undefined),
  bindQueue: jest.fn().mockResolvedValue(undefined),
  consume: jest.fn().mockResolvedValue(undefined),
  ack: jest.fn(),
  nack: jest.fn(),
};

let capturedSetupFn: ((channel: any) => Promise<void>) | null = null;
let connectHandler: (() => void) | null = null;

const mockChannelWrapper = {
  publish: jest.fn().mockResolvedValue(undefined),
  addSetup: jest.fn().mockImplementation(async (fn) => fn(mockChannel)),
  waitForConnect: jest.fn().mockResolvedValue(undefined),
  close: jest.fn().mockResolvedValue(undefined),
};

const mockConnection = {
  on: jest.fn().mockImplementation((event: string, handler: any) => {
    if (event === 'connect') {
      connectHandler = handler;
    }
  }),
  close: jest.fn().mockResolvedValue(undefined),
  createChannel: jest.fn().mockImplementation((opts: any) => {
    if (opts?.setup) {
      capturedSetupFn = opts.setup;
    }
    return mockChannelWrapper;
  }),
  channelCount: 1,
};

jest.mock('amqp-connection-manager', () => ({
  connect: jest.fn().mockImplementation((_urls, _opts) => {
    return mockConnection;
  }),
}));

describe('MessagingService', () => {
  let service: MessagingService;

  beforeEach(async () => {
    jest.clearAllMocks();
    capturedSetupFn = null;
    connectHandler = null;

    // Reset env
    delete process.env.RABBITMQ_URL;
    process.env.RABBITMQ_HOST = 'localhost';
    process.env.RABBITMQ_PORT = '5672';
    process.env.RABBITMQ_USER = 'guest';
    process.env.RABBITMQ_PASSWORD = 'guest';

    const module: TestingModule = await Test.createTestingModule({
      providers: [MessagingService],
    }).compile();

    service = module.get<MessagingService>(MessagingService);
  });

  describe('onModuleInit', () => {
    it('should connect to RabbitMQ and set up topology', async () => {
      await service.onModuleInit();

      // The setup function should have been captured
      expect(capturedSetupFn).toBeDefined();

      // Execute the setup function (simulates channel being ready)
      await capturedSetupFn!(mockChannel);

      // Should have set up main exchanges
      const exchangeNames = Object.values(EXCHANGES);
      for (const exchangeName of exchangeNames) {
        expect(mockChannel.assertExchange).toHaveBeenCalledWith(
          exchangeName,
          'topic',
          { durable: true },
        );
      }

      // Should have set up DLX exchange
      expect(mockChannel.assertExchange).toHaveBeenCalledWith(
        DLX_EXCHANGE,
        'direct',
        { durable: true },
      );
    });

    it('should create queues with DLX configuration', async () => {
      await service.onModuleInit();
      await capturedSetupFn!(mockChannel);

      // Check each queue is created with dead-letter config
      for (const queueConfig of Object.values(QUEUES)) {
        expect(mockChannel.assertQueue).toHaveBeenCalledWith(
          queueConfig.name,
          expect.objectContaining({
            durable: true,
            arguments: {
              'x-dead-letter-exchange': DLX_EXCHANGE,
              'x-dead-letter-routing-key': queueConfig.name + DLQ_SUFFIX,
            },
          }),
        );

        // DLQ should also be created
        expect(mockChannel.assertQueue).toHaveBeenCalledWith(
          queueConfig.name + DLQ_SUFFIX,
          expect.objectContaining({
            durable: true,
            arguments: expect.objectContaining({
              'x-dead-letter-exchange': queueConfig.exchange,
              'x-message-ttl': RETRY_DELAY_MS,
            }),
          }),
        );
      }
    });

    it('should bind queues to their exchanges with routing keys', async () => {
      await service.onModuleInit();
      await capturedSetupFn!(mockChannel);

      for (const queueConfig of Object.values(QUEUES)) {
        expect(mockChannel.bindQueue).toHaveBeenCalledWith(
          queueConfig.name,
          queueConfig.exchange,
          queueConfig.routingKey,
        );
      }
    });
  });

  describe('publish', () => {
    beforeEach(async () => {
      await service.onModuleInit();
      // Simulate connect event
      if (connectHandler) connectHandler();
    });

    it('should publish a message envelope to the specified exchange', async () => {
      const messageId = await service.publish(
        EXCHANGES.VENDEDOR_LOGISTICA,
        'reserva.confirmada',
        { reservaId: '123', cajaId: '456' },
        'vendedor',
        'reserva.confirmada',
      );

      expect(messageId).toBeDefined();
      expect(mockChannelWrapper.publish).toHaveBeenCalledWith(
        EXCHANGES.VENDEDOR_LOGISTICA,
        'reserva.confirmada',
        expect.objectContaining({
          messageId: expect.any(String),
          source: 'vendedor',
          eventType: 'reserva.confirmada',
          payload: { reservaId: '123', cajaId: '456' },
          retryCount: 0,
        }),
        expect.objectContaining({
          persistent: true,
        }),
      );
    });

    it('should include correlation ID in published message', async () => {
      await service.publish(
        EXCHANGES.LOGISTICA_BODEGA,
        'orden.despacho',
        { ordenId: 'ord-1' },
        'logistica',
        'orden.despacho',
        { correlationId: 'corr-123' },
      );

      expect(mockChannelWrapper.publish).toHaveBeenCalledWith(
        EXCHANGES.LOGISTICA_BODEGA,
        'orden.despacho',
        expect.objectContaining({
          correlationId: 'corr-123',
        }),
        expect.objectContaining({
          correlationId: 'corr-123',
        }),
      );
    });
  });

  describe('subscribe', () => {
    beforeEach(async () => {
      await service.onModuleInit();
    });

    it('should set up a consumer for the specified queue', async () => {
      const handler = jest.fn().mockResolvedValue(undefined);
      await service.subscribe(QUEUES.RESERVA_CONFIRMADA, handler);

      expect(mockChannel.consume).toHaveBeenCalledWith(
        QUEUES.RESERVA_CONFIRMADA.name,
        expect.any(Function),
        { noAck: false },
      );
    });
  });

  describe('connection URL building', () => {
    it('should prefer RABBITMQ_URL over individual vars', async () => {
      process.env.RABBITMQ_URL = 'amqp://custom:pass@remote:5673';
      const amqpModule = require('amqp-connection-manager');

      await service.onModuleInit();

      expect(amqpModule.connect).toHaveBeenCalledWith(
        ['amqp://custom:pass@remote:5673'],
        expect.any(Object),
      );
    });

    it('should build URL from individual components when no RABBITMQ_URL', async () => {
      delete process.env.RABBITMQ_URL;
      process.env.RABBITMQ_HOST = 'myhost';
      process.env.RABBITMQ_PORT = '5673';
      process.env.RABBITMQ_USER = 'myuser';
      process.env.RABBITMQ_PASSWORD = 'mypass';

      const amqpModule = require('amqp-connection-manager');

      await service.onModuleInit();

      expect(amqpModule.connect).toHaveBeenCalledWith(
        ['amqp://myuser:mypass@myhost:5673'],
        expect.any(Object),
      );
    });
  });

  describe('isConnected', () => {
    it('should return false before connection', () => {
      expect(service.isConnected()).toBe(false);
    });

    it('should return true after connect event', async () => {
      await service.onModuleInit();
      // Simulate connect event
      if (connectHandler) connectHandler();

      expect(service.isConnected()).toBe(true);
    });
  });
});

describe('MessagingHealthIndicator', () => {
  let healthIndicator: MessagingHealthIndicator;
  let messagingService: MessagingService;

  beforeEach(async () => {
    jest.clearAllMocks();
    connectHandler = null;

    const module: TestingModule = await Test.createTestingModule({
      providers: [MessagingService, MessagingHealthIndicator],
    }).compile();

    messagingService = module.get<MessagingService>(MessagingService);
    healthIndicator = module.get<MessagingHealthIndicator>(MessagingHealthIndicator);
  });

  it('should report down when not connected', () => {
    const result = healthIndicator.check();
    expect(result.status).toBe('down');
    expect(result.details.connected).toBe(false);
  });

  it('should report up after successful connection', async () => {
    await messagingService.onModuleInit();
    // Simulate connect event
    if (connectHandler) connectHandler();

    const result = healthIndicator.check();
    expect(result.status).toBe('up');
    expect(result.details.connected).toBe(true);
  });

  it('isHealthy should return boolean status', () => {
    expect(healthIndicator.isHealthy()).toBe(false);
  });
});
