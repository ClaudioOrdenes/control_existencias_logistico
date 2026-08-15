import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoCaja, EstadoCiclo } from '@control-existencias/shared';
import { BodegaConsumerService } from './bodega-consumer.service';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import { MessageEnvelope, OrdenDespachoEvent } from '../messaging/messaging.interfaces';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { OrdenDespacho, EstadoOrdenDespacho } from '../entities/orden-despacho.entity';
import { EstadoOrdenRecibida } from './entities/orden-recibida.entity';

describe('BodegaConsumerService', () => {
  let service: BodegaConsumerService;
  let messagingService: jest.Mocked<MessagingService>;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let cicloRepository: jest.Mocked<Repository<CicloLogistico>>;
  let ordenDespachoRepository: jest.Mocked<Repository<OrdenDespacho>>;

  beforeEach(async () => {
    const mockMessagingService = {
      subscribe: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockResolvedValue('msg-id'),
    };

    const mockCajaRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
    };

    const mockCicloRepository = {
      create: jest.fn(),
      save: jest.fn(),
    };

    const mockOrdenDespachoRepository = {
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BodegaConsumerService,
        { provide: MessagingService, useValue: mockMessagingService },
        { provide: getRepositoryToken(CajaQuirurgica), useValue: mockCajaRepository },
        { provide: getRepositoryToken(CicloLogistico), useValue: mockCicloRepository },
        { provide: getRepositoryToken(OrdenDespacho), useValue: mockOrdenDespachoRepository },
      ],
    }).compile();

    service = module.get<BodegaConsumerService>(BodegaConsumerService);
    messagingService = module.get(MessagingService) as jest.Mocked<MessagingService>;
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica)) as jest.Mocked<Repository<CajaQuirurgica>>;
    cicloRepository = module.get(getRepositoryToken(CicloLogistico)) as jest.Mocked<Repository<CicloLogistico>>;
    ordenDespachoRepository = module.get(getRepositoryToken(OrdenDespacho)) as jest.Mocked<Repository<OrdenDespacho>>;
  });

  const createMessage = (
    overrides?: Partial<OrdenDespachoEvent>,
  ): MessageEnvelope<OrdenDespachoEvent> => ({
    messageId: 'msg-001',
    timestamp: '2024-01-15T10:00:00.000Z',
    source: 'logistica',
    eventType: 'orden.despacho.creada',
    retryCount: 0,
    correlationId: 'corr-001',
    payload: {
      ordenId: 'orden-001',
      cajaId: 'caja-001',
      bodegaOrigen: 'bodega-central',
      hospitalDestino: 'hospital-001',
      prioridad: 'normal',
      ...overrides,
    },
  });

  const createMockCaja = (estado: EstadoCaja = EstadoCaja.RESERVADA): CajaQuirurgica => {
    const caja = new CajaQuirurgica();
    caja.id = 'caja-001';
    caja.codigo = 'EVOS-MINI-001';
    caja.nombre = 'EVOS Mini Plating System';
    caja.estado = estado;
    caja.empresaId = 'empresa-001';
    return caja;
  };

  describe('onModuleInit', () => {
    it('should subscribe to QUEUES.ORDEN_DESPACHO on init', async () => {
      await service.onModuleInit();

      expect(messagingService.subscribe).toHaveBeenCalledWith(
        QUEUES.ORDEN_DESPACHO,
        expect.any(Function),
      );
    });
  });

  describe('handleOrdenDespacho', () => {
    beforeEach(() => {
      const mockCaja = createMockCaja(EstadoCaja.RESERVADA);
      cajaRepository.findOne.mockResolvedValue(mockCaja);
      cajaRepository.save.mockImplementation(async (caja) => caja as CajaQuirurgica);

      cicloRepository.create.mockImplementation((data) => ({
        id: 'ciclo-001',
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }) as CicloLogistico);
      cicloRepository.save.mockImplementation(async (ciclo) => ciclo as CicloLogistico);
    });

    it('should transition caja state to EN_PREPARACION', async () => {
      const message = createMessage();

      await service.handleOrdenDespacho(message);

      expect(cajaRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'caja-001' },
      });
      expect(cajaRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ estado: EstadoCaja.EN_PREPARACION }),
      );
    });

    it('should create a CicloLogistico with estado ACTIVO', async () => {
      const message = createMessage();

      await service.handleOrdenDespacho(message);

      expect(cicloRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          cajaId: 'caja-001',
          estado: EstadoCiclo.ACTIVO,
          hospitalDestinoId: 'hospital-001',
        }),
      );
      expect(cicloRepository.save).toHaveBeenCalled();
    });

    it('should set fechaInicio on CicloLogistico', async () => {
      const before = new Date();
      const message = createMessage();

      await service.handleOrdenDespacho(message);

      const createCall = cicloRepository.create.mock.calls[0][0] as any;
      const fechaInicio = createCall.fechaInicio as Date;
      const after = new Date();

      expect(fechaInicio.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(fechaInicio.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should update OrdenDespacho state to EN_PREPARACION', async () => {
      const message = createMessage();

      await service.handleOrdenDespacho(message);

      expect(ordenDespachoRepository.update).toHaveBeenCalledWith(
        { id: 'orden-001' },
        { estado: EstadoOrdenDespacho.EN_PREPARACION },
      );
    });

    it('should return an OrdenRecibida with correct data', async () => {
      const message = createMessage({
        ordenId: 'orden-xyz',
        cajaId: 'caja-001',
        hospitalDestino: 'hospital-central',
        prioridad: 'urgente',
      });

      const result = await service.handleOrdenDespacho(message);

      expect(result).toBeDefined();
      expect(result.id).toBeDefined();
      expect(result.ordenId).toBe('orden-xyz');
      expect(result.cajaId).toBe('caja-001');
      expect(result.hospitalDestino).toBe('hospital-central');
      expect(result.prioridad).toBe('urgente');
      expect(result.estado).toBe(EstadoOrdenRecibida.EN_PREPARACION);
      expect(result.cicloLogisticoId).toBe('ciclo-001');
    });

    it('should store the orden in internal registry', async () => {
      const message = createMessage();

      const result = await service.handleOrdenDespacho(message);

      const stored = service.getOrdenById(result.id);
      expect(stored).toBeDefined();
      expect(stored?.ordenId).toBe('orden-001');
    });

    it('should throw error if caja is not found', async () => {
      cajaRepository.findOne.mockResolvedValue(null);
      const message = createMessage({ cajaId: 'caja-inexistente' });

      await expect(service.handleOrdenDespacho(message)).rejects.toThrow(
        'Caja quirúrgica con ID caja-inexistente no encontrada',
      );
    });

    it('should throw error if caja state transition is invalid', async () => {
      const cajaEnPabellon = createMockCaja(EstadoCaja.EN_PABELLON);
      cajaRepository.findOne.mockResolvedValue(cajaEnPabellon);

      const message = createMessage();

      await expect(service.handleOrdenDespacho(message)).rejects.toThrow(
        'Transición de estado inválida',
      );
    });

    it('should handle multiple orders independently', async () => {
      const msg1 = createMessage({ ordenId: 'orden-1', cajaId: 'caja-001' });
      const msg2 = createMessage({ ordenId: 'orden-2', cajaId: 'caja-001' });

      // Reset findOne for second call
      const caja1 = createMockCaja(EstadoCaja.RESERVADA);
      const caja2 = createMockCaja(EstadoCaja.RESERVADA);
      cajaRepository.findOne
        .mockResolvedValueOnce(caja1)
        .mockResolvedValueOnce(caja2);

      cicloRepository.create
        .mockImplementationOnce((data) => ({ id: 'ciclo-1', ...data }) as any)
        .mockImplementationOnce((data) => ({ id: 'ciclo-2', ...data }) as any);
      cicloRepository.save.mockImplementation(async (ciclo) => ciclo as CicloLogistico);

      await service.handleOrdenDespacho(msg1);
      await service.handleOrdenDespacho(msg2);

      const ordenes = service.getOrdenesRecibidas();
      expect(ordenes).toHaveLength(2);
      expect(ordenes.map((o) => o.ordenId).sort()).toEqual(['orden-1', 'orden-2']);
    });
  });

  describe('getOrdenesPendientes', () => {
    beforeEach(() => {
      const mockCaja = createMockCaja(EstadoCaja.RESERVADA);
      cajaRepository.findOne.mockResolvedValue(mockCaja);
      cajaRepository.save.mockImplementation(async (caja) => caja as CajaQuirurgica);
      cicloRepository.create.mockImplementation((data) => ({
        id: 'ciclo-001',
        ...data,
      }) as CicloLogistico);
      cicloRepository.save.mockImplementation(async (ciclo) => ciclo as CicloLogistico);
    });

    it('should return ordenes in EN_PREPARACION state', async () => {
      const message = createMessage();
      await service.handleOrdenDespacho(message);

      const pendientes = service.getOrdenesPendientes();

      expect(pendientes).toHaveLength(1);
      expect(pendientes[0].estado).toBe(EstadoOrdenRecibida.EN_PREPARACION);
    });

    it('should return empty array when no ordenes exist', () => {
      const pendientes = service.getOrdenesPendientes();
      expect(pendientes).toHaveLength(0);
    });
  });

  describe('getOrdenByOrdenId', () => {
    beforeEach(() => {
      const mockCaja = createMockCaja(EstadoCaja.RESERVADA);
      cajaRepository.findOne.mockResolvedValue(mockCaja);
      cajaRepository.save.mockImplementation(async (caja) => caja as CajaQuirurgica);
      cicloRepository.create.mockImplementation((data) => ({
        id: 'ciclo-001',
        ...data,
      }) as CicloLogistico);
      cicloRepository.save.mockImplementation(async (ciclo) => ciclo as CicloLogistico);
    });

    it('should find an orden by its original orden despacho ID', async () => {
      const message = createMessage({ ordenId: 'orden-original-123' });
      await service.handleOrdenDespacho(message);

      const found = service.getOrdenByOrdenId('orden-original-123');

      expect(found).toBeDefined();
      expect(found?.ordenId).toBe('orden-original-123');
    });

    it('should return undefined for non-existent ordenId', () => {
      const found = service.getOrdenByOrdenId('non-existent');
      expect(found).toBeUndefined();
    });
  });
});
