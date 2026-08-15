import { Test, TestingModule } from '@nestjs/testing';
import { LogisticaConsumerService } from './logistica-consumer.service';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import { MessageEnvelope, ReservaConfirmadaEvent } from '../messaging/messaging.interfaces';
import { EstadoPedidoLogistica } from './entities/pedido-logistica.entity';

describe('LogisticaConsumerService', () => {
  let service: LogisticaConsumerService;
  let messagingService: jest.Mocked<MessagingService>;

  beforeEach(async () => {
    const mockMessagingService = {
      subscribe: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockResolvedValue('msg-id'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LogisticaConsumerService,
        { provide: MessagingService, useValue: mockMessagingService },
      ],
    }).compile();

    service = module.get<LogisticaConsumerService>(LogisticaConsumerService);
    messagingService = module.get(MessagingService) as jest.Mocked<MessagingService>;
  });

  describe('onModuleInit', () => {
    it('should subscribe to QUEUES.RESERVA_CONFIRMADA on init', async () => {
      await service.onModuleInit();

      expect(messagingService.subscribe).toHaveBeenCalledWith(
        QUEUES.RESERVA_CONFIRMADA,
        expect.any(Function),
      );
    });
  });

  describe('handleReservaConfirmada', () => {
    const createMessage = (
      overrides?: Partial<ReservaConfirmadaEvent>,
    ): MessageEnvelope<ReservaConfirmadaEvent> => ({
      messageId: 'msg-001',
      timestamp: '2024-01-15T10:00:00.000Z',
      source: 'vendedor',
      eventType: 'ReservaConfirmadaEvent',
      retryCount: 0,
      correlationId: 'corr-001',
      payload: {
        reservaId: 'reserva-001',
        cajaId: 'caja-001',
        cirugiaId: 'cirugia-001',
        hospitalDestino: 'hospital-001',
        vendedorId: 'vendedor-001',
        fechaCirugia: '2024-02-01T08:00:00.000Z',
        ...overrides,
      },
    });

    it('should create a PedidoLogistica with estado RECIBIDO', async () => {
      const message = createMessage();

      const pedido = await service.handleReservaConfirmada(message);

      expect(pedido).toBeDefined();
      expect(pedido.id).toBeDefined();
      expect(pedido.estado).toBe(EstadoPedidoLogistica.RECIBIDO);
    });

    it('should register pedido with correct cirugía data', async () => {
      const message = createMessage({
        cirugiaId: 'cirugia-123',
        fechaCirugia: '2024-03-10T09:00:00.000Z',
      });

      const pedido = await service.handleReservaConfirmada(message);

      expect(pedido.cirugiaId).toBe('cirugia-123');
      expect(pedido.fechaCirugia).toBe('2024-03-10T09:00:00.000Z');
    });

    it('should register pedido with hospital destino', async () => {
      const message = createMessage({ hospitalDestino: 'hospital-central' });

      const pedido = await service.handleReservaConfirmada(message);

      expect(pedido.hospitalDestino).toBe('hospital-central');
    });

    it('should register pedido with caja solicitada', async () => {
      const message = createMessage({ cajaId: 'caja-evos-mini' });

      const pedido = await service.handleReservaConfirmada(message);

      expect(pedido.cajaId).toBe('caja-evos-mini');
    });

    it('should register pedido with reserva and vendedor IDs', async () => {
      const message = createMessage({
        reservaId: 'reserva-abc',
        vendedorId: 'vendedor-xyz',
      });

      const pedido = await service.handleReservaConfirmada(message);

      expect(pedido.reservaId).toBe('reserva-abc');
      expect(pedido.vendedorId).toBe('vendedor-xyz');
    });

    it('should set fechaRecepcion to current date', async () => {
      const before = new Date();
      const message = createMessage();

      const pedido = await service.handleReservaConfirmada(message);

      const after = new Date();
      expect(pedido.fechaRecepcion.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(pedido.fechaRecepcion.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should store pedido in internal registry', async () => {
      const message = createMessage();

      const pedido = await service.handleReservaConfirmada(message);

      const stored = service.getPedidoById(pedido.id);
      expect(stored).toBeDefined();
      expect(stored?.reservaId).toBe('reserva-001');
    });

    it('should handle multiple pedidos independently', async () => {
      const msg1 = createMessage({ reservaId: 'reserva-1', cajaId: 'caja-1' });
      const msg2 = createMessage({ reservaId: 'reserva-2', cajaId: 'caja-2' });

      await service.handleReservaConfirmada(msg1);
      await service.handleReservaConfirmada(msg2);

      const pedidos = service.getPedidos();
      expect(pedidos).toHaveLength(2);
      expect(pedidos.map((p) => p.reservaId).sort()).toEqual(['reserva-1', 'reserva-2']);
    });
  });

  describe('getPedidosByEstado', () => {
    it('should filter pedidos by estado', async () => {
      const msg1 = createMessageHelper('reserva-1');
      const msg2 = createMessageHelper('reserva-2');

      await service.handleReservaConfirmada(msg1);
      await service.handleReservaConfirmada(msg2);

      const recibidos = service.getPedidosByEstado(EstadoPedidoLogistica.RECIBIDO);
      expect(recibidos).toHaveLength(2);

      const despachados = service.getPedidosByEstado(EstadoPedidoLogistica.DESPACHADO);
      expect(despachados).toHaveLength(0);
    });
  });
});

// Helper
function createMessageHelper(
  reservaId: string,
): MessageEnvelope<ReservaConfirmadaEvent> {
  return {
    messageId: `msg-${reservaId}`,
    timestamp: new Date().toISOString(),
    source: 'vendedor',
    eventType: 'ReservaConfirmadaEvent',
    retryCount: 0,
    correlationId: `corr-${reservaId}`,
    payload: {
      reservaId,
      cajaId: `caja-${reservaId}`,
      cirugiaId: `cirugia-${reservaId}`,
      hospitalDestino: `hospital-${reservaId}`,
      vendedorId: `vendedor-${reservaId}`,
      fechaCirugia: '2024-02-01T08:00:00.000Z',
    },
  };
}
