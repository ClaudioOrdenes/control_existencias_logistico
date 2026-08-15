import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import { MessageEnvelope, CajaDespachadadEvent } from '../messaging/messaging.interfaces';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { EstadoCaja } from '@control-existencias/shared';
import { EstadoRecepcionEsterilizacion } from './entities/recepcion-esterilizacion.entity';

describe('EsterilizacionConsumerService', () => {
  let service: EsterilizacionConsumerService;
  let messagingService: jest.Mocked<MessagingService>;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let cicloRepository: jest.Mocked<Repository<CicloLogistico>>;

  beforeEach(async () => {
    const mockMessagingService = {
      subscribe: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockResolvedValue('msg-id'),
    };

    const mockCajaRepository = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
    };

    const mockCicloRepository = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EsterilizacionConsumerService,
        { provide: MessagingService, useValue: mockMessagingService },
        { provide: getRepositoryToken(CajaQuirurgica), useValue: mockCajaRepository },
        { provide: getRepositoryToken(CicloLogistico), useValue: mockCicloRepository },
      ],
    }).compile();

    service = module.get<EsterilizacionConsumerService>(EsterilizacionConsumerService);
    messagingService = module.get(MessagingService) as jest.Mocked<MessagingService>;
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica)) as jest.Mocked<Repository<CajaQuirurgica>>;
    cicloRepository = module.get(getRepositoryToken(CicloLogistico)) as jest.Mocked<Repository<CicloLogistico>>;
  });

  const createMessage = (
    overrides?: Partial<CajaDespachadadEvent>,
  ): MessageEnvelope<CajaDespachadadEvent> => ({
    messageId: 'msg-001',
    timestamp: '2024-01-15T10:00:00.000Z',
    source: 'bodega',
    eventType: 'CajaDespachadadEvent',
    retryCount: 0,
    correlationId: 'corr-001',
    payload: {
      cajaId: 'caja-001',
      cicloId: 'ciclo-001',
      registroSalidaId: 'registro-salida-001',
      operadorId: 'operador-bodega-001',
      itemsConfirmados: 15,
      hospitalDestino: 'hospital-central',
      ...overrides,
    },
  });

  describe('onModuleInit', () => {
    it('should subscribe to QUEUES.CAJA_DESPACHADA on init', async () => {
      await service.onModuleInit();

      expect(messagingService.subscribe).toHaveBeenCalledWith(
        QUEUES.CAJA_DESPACHADA,
        expect.any(Function),
      );
    });
  });

  describe('handleCajaDespachada', () => {
    it('should create a RecepcionEsterilizacion with estado RECIBIDA', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage();
      const recepcion = await service.handleCajaDespachada(message);

      expect(recepcion).toBeDefined();
      expect(recepcion.id).toBeDefined();
      expect(recepcion.estado).toBe(EstadoRecepcionEsterilizacion.RECIBIDA);
    });

    it('should store reference to registroSalidaId from bodega', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage({ registroSalidaId: 'registro-xyz' });
      const recepcion = await service.handleCajaDespachada(message);

      expect(recepcion.registroSalidaId).toBe('registro-xyz');
    });

    it('should transition caja state to EN_ESTERILIZACION', async () => {
      const mockCaja = {
        id: 'caja-001',
        estado: EstadoCaja.EN_TRANSITO_HOSPITAL,
        transicionarEstado: jest.fn(),
      } as unknown as CajaQuirurgica;

      cajaRepository.findOne.mockResolvedValue(mockCaja);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage();
      await service.handleCajaDespachada(message);

      expect(mockCaja.transicionarEstado).toHaveBeenCalledWith(EstadoCaja.EN_ESTERILIZACION);
      expect(cajaRepository.save).toHaveBeenCalledWith(mockCaja);
    });

    it('should handle missing caja gracefully (warn but still create recepcion)', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage({ cajaId: 'caja-no-existe' });
      const recepcion = await service.handleCajaDespachada(message);

      expect(recepcion).toBeDefined();
      expect(recepcion.cajaId).toBe('caja-no-existe');
      expect(recepcion.estado).toBe(EstadoRecepcionEsterilizacion.RECIBIDA);
    });

    it('should update ciclo logistico with esterilizacion reception reference', async () => {
      cajaRepository.findOne.mockResolvedValue(null);

      const mockCiclo = {
        id: 'ciclo-001',
        registroEsterilizacionRecepcionId: null,
      } as unknown as CicloLogistico;

      cicloRepository.findOne.mockResolvedValue(mockCiclo);

      const message = createMessage({
        cicloId: 'ciclo-001',
        registroSalidaId: 'registro-salida-abc',
      });
      await service.handleCajaDespachada(message);

      expect(mockCiclo.registroEsterilizacionRecepcionId).toBe('registro-salida-abc');
      expect(cicloRepository.save).toHaveBeenCalledWith(mockCiclo);
    });

    it('should register recepcion with correct caja and ciclo data', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage({
        cajaId: 'caja-evos-mini',
        cicloId: 'ciclo-123',
        itemsConfirmados: 42,
        hospitalDestino: 'hospital-norte',
      });

      const recepcion = await service.handleCajaDespachada(message);

      expect(recepcion.cajaId).toBe('caja-evos-mini');
      expect(recepcion.cicloId).toBe('ciclo-123');
      expect(recepcion.itemsConfirmados).toBe(42);
      expect(recepcion.hospitalDestino).toBe('hospital-norte');
    });

    it('should register recepcion with operador despacho ID', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage({ operadorId: 'op-bod-xyz' });
      const recepcion = await service.handleCajaDespachada(message);

      expect(recepcion.operadorDespachoId).toBe('op-bod-xyz');
    });

    it('should set fechaRecepcion to current date', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const before = new Date();
      const message = createMessage();
      const recepcion = await service.handleCajaDespachada(message);
      const after = new Date();

      expect(recepcion.fechaRecepcion.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(recepcion.fechaRecepcion.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should store recepcion in internal registry', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const message = createMessage();
      const recepcion = await service.handleCajaDespachada(message);

      const stored = service.getRecepcionById(recepcion.id);
      expect(stored).toBeDefined();
      expect(stored?.cajaId).toBe('caja-001');
    });

    it('should handle multiple recepciones independently', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const msg1 = createMessage({ cajaId: 'caja-1', cicloId: 'ciclo-1' });
      const msg2 = createMessage({ cajaId: 'caja-2', cicloId: 'ciclo-2' });

      await service.handleCajaDespachada(msg1);
      await service.handleCajaDespachada(msg2);

      const recepciones = service.getRecepciones();
      expect(recepciones).toHaveLength(2);
      expect(recepciones.map((r) => r.cajaId).sort()).toEqual(['caja-1', 'caja-2']);
    });
  });

  describe('getRecepcionesPendientes', () => {
    it('should return only recepciones with estado RECIBIDA', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      const msg1 = createMessage({ cajaId: 'caja-1' });
      const msg2 = createMessage({ cajaId: 'caja-2' });

      await service.handleCajaDespachada(msg1);
      await service.handleCajaDespachada(msg2);

      const pendientes = service.getRecepcionesPendientes();
      expect(pendientes).toHaveLength(2);
      expect(pendientes.every((r) => r.estado === EstadoRecepcionEsterilizacion.RECIBIDA)).toBe(true);
    });

    it('should return empty array when no recepciones exist', () => {
      const pendientes = service.getRecepcionesPendientes();
      expect(pendientes).toHaveLength(0);
    });
  });

  describe('getRecepcionesByEstado', () => {
    it('should filter recepciones by estado', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      cicloRepository.findOne.mockResolvedValue(null);

      await service.handleCajaDespachada(createMessage({ cajaId: 'caja-1' }));
      await service.handleCajaDespachada(createMessage({ cajaId: 'caja-2' }));

      const recibidas = service.getRecepcionesByEstado(EstadoRecepcionEsterilizacion.RECIBIDA);
      expect(recibidas).toHaveLength(2);

      const verificadas = service.getRecepcionesByEstado(EstadoRecepcionEsterilizacion.VERIFICADA);
      expect(verificadas).toHaveLength(0);
    });
  });
});
