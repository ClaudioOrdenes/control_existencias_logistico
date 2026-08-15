import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import {
  OrdenDespacho,
  EstadoOrdenDespacho,
  PrioridadOrden,
} from '../entities/orden-despacho.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES, QUEUES } from '../messaging/messaging.constants';
import { OrdenDespachoService } from './orden-despacho.service';
import { CrearOrdenDespachoDto } from './dto';

describe('OrdenDespachoService', () => {
  let service: OrdenDespachoService;
  let ordenRepository: jest.Mocked<Repository<OrdenDespacho>>;
  let messagingService: jest.Mocked<MessagingService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdenDespachoService,
        {
          provide: getRepositoryToken(OrdenDespacho),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: MessagingService,
          useValue: {
            publish: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<OrdenDespachoService>(OrdenDespachoService);
    ordenRepository = module.get(getRepositoryToken(OrdenDespacho));
    messagingService = module.get(MessagingService) as jest.Mocked<MessagingService>;
  });

  describe('crearOrdenDespacho', () => {
    const dto: CrearOrdenDespachoDto = {
      reservaId: 'reserva-123',
      cajaId: 'caja-456',
      bodegaOrigenId: 'bodega-789',
      hospitalDestinoId: 'hospital-101',
      prioridad: PrioridadOrden.NORMAL,
      eta: '2024-03-15T10:00:00Z',
    };

    it('should create and persist an OrdenDespacho with estado GENERADA', async () => {
      const ordenCreada = createOrden(dto);
      ordenRepository.create.mockReturnValue(ordenCreada);
      ordenRepository.save.mockResolvedValue(ordenCreada);
      messagingService.publish.mockResolvedValue('msg-id-1');

      const resultado = await service.crearOrdenDespacho(dto);

      expect(ordenRepository.create).toHaveBeenCalledWith({
        reservaId: dto.reservaId,
        cajaId: dto.cajaId,
        bodegaOrigenId: dto.bodegaOrigenId,
        hospitalDestinoId: dto.hospitalDestinoId,
        prioridad: dto.prioridad,
        eta: new Date(dto.eta),
        estado: EstadoOrdenDespacho.GENERADA,
      });
      expect(ordenRepository.save).toHaveBeenCalledWith(ordenCreada);
      expect(resultado.estado).toBe(EstadoOrdenDespacho.GENERADA);
    });

    it('should publish OrdenDespachoEvent to exchange logistica-bodega', async () => {
      const ordenCreada = createOrden(dto);
      ordenRepository.create.mockReturnValue(ordenCreada);
      ordenRepository.save.mockResolvedValue(ordenCreada);
      messagingService.publish.mockResolvedValue('msg-id-2');

      await service.crearOrdenDespacho(dto);

      expect(messagingService.publish).toHaveBeenCalledWith(
        EXCHANGES.LOGISTICA_BODEGA,
        QUEUES.ORDEN_DESPACHO.routingKey,
        {
          ordenId: ordenCreada.id,
          cajaId: dto.cajaId,
          bodegaOrigen: dto.bodegaOrigenId,
          hospitalDestino: dto.hospitalDestinoId,
          prioridad: 'normal',
        },
        'logistica',
        'orden.despacho.creada',
      );
    });

    it('should publish with prioridad urgente when dto has URGENTE', async () => {
      const dtoUrgente: CrearOrdenDespachoDto = {
        ...dto,
        prioridad: PrioridadOrden.URGENTE,
      };
      const ordenCreada = createOrden(dtoUrgente);
      ordenRepository.create.mockReturnValue(ordenCreada);
      ordenRepository.save.mockResolvedValue(ordenCreada);
      messagingService.publish.mockResolvedValue('msg-id-3');

      await service.crearOrdenDespacho(dtoUrgente);

      expect(messagingService.publish).toHaveBeenCalledWith(
        EXCHANGES.LOGISTICA_BODEGA,
        QUEUES.ORDEN_DESPACHO.routingKey,
        expect.objectContaining({ prioridad: 'urgente' }),
        'logistica',
        'orden.despacho.creada',
      );
    });

    it('should return the saved orden de despacho', async () => {
      const ordenCreada = createOrden(dto);
      ordenRepository.create.mockReturnValue(ordenCreada);
      ordenRepository.save.mockResolvedValue(ordenCreada);
      messagingService.publish.mockResolvedValue('msg-id-4');

      const resultado = await service.crearOrdenDespacho(dto);

      expect(resultado.id).toBe(ordenCreada.id);
      expect(resultado.reservaId).toBe(dto.reservaId);
      expect(resultado.cajaId).toBe(dto.cajaId);
      expect(resultado.bodegaOrigenId).toBe(dto.bodegaOrigenId);
      expect(resultado.hospitalDestinoId).toBe(dto.hospitalDestinoId);
    });

    it('should set ETA as a Date from the ISO string in dto', async () => {
      const ordenCreada = createOrden(dto);
      ordenRepository.create.mockReturnValue(ordenCreada);
      ordenRepository.save.mockResolvedValue(ordenCreada);
      messagingService.publish.mockResolvedValue('msg-id-5');

      await service.crearOrdenDespacho(dto);

      expect(ordenRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          eta: new Date('2024-03-15T10:00:00Z'),
        }),
      );
    });
  });

  describe('obtenerOrdenDespacho', () => {
    it('should return the orden when found', async () => {
      const orden = createOrden({
        reservaId: 'r-1',
        cajaId: 'c-1',
        bodegaOrigenId: 'b-1',
        hospitalDestinoId: 'h-1',
        prioridad: PrioridadOrden.NORMAL,
        eta: '2024-03-15T10:00:00Z',
      });
      ordenRepository.findOne.mockResolvedValue(orden);

      const resultado = await service.obtenerOrdenDespacho(orden.id);

      expect(resultado).toBe(orden);
      expect(ordenRepository.findOne).toHaveBeenCalledWith({
        where: { id: orden.id },
      });
    });

    it('should throw NotFoundException when orden does not exist', async () => {
      ordenRepository.findOne.mockResolvedValue(null);

      await expect(
        service.obtenerOrdenDespacho('non-existent-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // --- Helper functions ---

  function createOrden(dto: CrearOrdenDespachoDto): OrdenDespacho {
    const orden = new OrdenDespacho();
    orden.id = 'orden-' + Math.random().toString(36).substring(7);
    orden.reservaId = dto.reservaId;
    orden.cajaId = dto.cajaId;
    orden.bodegaOrigenId = dto.bodegaOrigenId;
    orden.hospitalDestinoId = dto.hospitalDestinoId;
    orden.prioridad = dto.prioridad;
    orden.eta = new Date(dto.eta);
    orden.estado = EstadoOrdenDespacho.GENERADA;
    orden.createdAt = new Date();
    orden.updatedAt = new Date();
    return orden;
  }
});
