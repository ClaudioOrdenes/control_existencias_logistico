import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { NotificacionMedicoService } from './notificacion-medico.service';
import { ReservasService } from './reservas.service';
import { NotificacionMedico } from '../entities/notificacion-medico.entity';
import { Reserva, EstadoReserva } from '../entities/reserva.entity';

describe('NotificacionMedicoService', () => {
  let service: NotificacionMedicoService;
  let notificacionRepository: jest.Mocked<Repository<NotificacionMedico>>;
  let reservaRepository: jest.Mocked<Repository<Reserva>>;
  let reservasService: jest.Mocked<ReservasService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificacionMedicoService,
        {
          provide: getRepositoryToken(NotificacionMedico),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(Reserva),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: ReservasService,
          useValue: {
            calcularCompletitudCaja: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<NotificacionMedicoService>(NotificacionMedicoService);
    notificacionRepository = module.get(getRepositoryToken(NotificacionMedico));
    reservaRepository = module.get(getRepositoryToken(Reserva));
    reservasService = module.get(ReservasService) as jest.Mocked<ReservasService>;
  });

  describe('notificarMedico', () => {
    const reservaId = 'reserva-123';
    const medicoId = 'medico-456';
    const cajaId = 'caja-789';

    function createReservaMock(): Reserva {
      const reserva = new Reserva();
      reserva.id = reservaId;
      reserva.cajaId = cajaId;
      reserva.medicoId = medicoId;
      reserva.cirugiaId = 'cirugia-001';
      reserva.vendedorId = 'vendedor-001';
      reserva.hospitalDestinoId = 'hospital-001';
      reserva.estado = EstadoReserva.PENDIENTE_MEDICO;
      reserva.completa = false;
      reserva.medicoAcepta = null;
      reserva.fechaCirugia = new Date('2025-03-15');
      return reserva;
    }

    it('should throw NotFoundException when reserva does not exist', async () => {
      reservaRepository.findOne.mockResolvedValue(null);

      await expect(service.notificarMedico('non-existent-id'))
        .rejects
        .toThrow(NotFoundException);
    });

    it('should create a notification and set reserva estado to PENDIENTE_MEDICO', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja EVOS MINI',
        codigo: 'EVOS-001',
        completa: false,
        totalEsperado: 10,
        totalPresente: 7,
        itemsFaltantes: [
          {
            codigoFabricante: 'SKU-001',
            descripcion: 'Tornillo 2.0mm x 10mm',
            cantidadEsperada: 4,
            cantidadPresente: 2,
            cantidadFaltante: 2,
          },
          {
            codigoFabricante: 'SKU-002',
            descripcion: 'Placa T 6 holes',
            cantidadEsperada: 1,
            cantidadPresente: 0,
            cantidadFaltante: 1,
          },
        ],
      });

      const notificacionCreada = {
        id: 'notif-001',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      const resultado = await service.notificarMedico(reservaId);

      expect(resultado.notificacionId).toBe('notif-001');
      expect(resultado.reservaId).toBe(reservaId);
      expect(resultado.medicoId).toBe(medicoId);
      expect(resultado.estado).toBe(EstadoReserva.PENDIENTE_MEDICO);
      expect(resultado.mensaje).toContain('Notificación enviada al médico');
    });

    it('should include items faltantes in the notification content', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja Test',
        codigo: 'TEST-001',
        completa: false,
        totalEsperado: 5,
        totalPresente: 3,
        itemsFaltantes: [
          {
            codigoFabricante: 'SKU-A',
            descripcion: 'Item A',
            cantidadEsperada: 2,
            cantidadPresente: 1,
            cantidadFaltante: 1,
          },
          {
            codigoFabricante: 'SKU-B',
            descripcion: 'Item B',
            cantidadEsperada: 1,
            cantidadPresente: 0,
            cantidadFaltante: 1,
          },
        ],
      });

      const notificacionCreada = {
        id: 'notif-002',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      const resultado = await service.notificarMedico(reservaId);

      expect(resultado.contenido.itemsFaltantes).toHaveLength(2);
      expect(resultado.contenido.itemsFaltantes[0]).toEqual({
        itemId: 'SKU-A',
        codigo: 'SKU-A',
        nombre: 'Item A',
      });
      expect(resultado.contenido.itemsFaltantes[1]).toEqual({
        itemId: 'SKU-B',
        codigo: 'SKU-B',
        nombre: 'Item B',
      });
    });

    it('should set estadoCompletitud as INCOMPLETA with percentage', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja Test',
        codigo: 'TEST-001',
        completa: false,
        totalEsperado: 10,
        totalPresente: 7,
        itemsFaltantes: [
          {
            codigoFabricante: 'SKU-X',
            descripcion: 'Item X',
            cantidadEsperada: 3,
            cantidadPresente: 0,
            cantidadFaltante: 3,
          },
        ],
      });

      const notificacionCreada = {
        id: 'notif-003',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      const resultado = await service.notificarMedico(reservaId);

      expect(resultado.contenido.estadoCompletitud).toBe('INCOMPLETA (70% completa)');
    });

    it('should classify criticidad as ALTA when 5+ items are missing', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      const manyFaltantes = Array.from({ length: 6 }, (_, i) => ({
        codigoFabricante: `SKU-${i}`,
        descripcion: `Item ${i}`,
        cantidadEsperada: 2,
        cantidadPresente: 0,
        cantidadFaltante: 2,
      }));

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja',
        codigo: 'C-001',
        completa: false,
        totalEsperado: 20,
        totalPresente: 8,
        itemsFaltantes: manyFaltantes,
      });

      const notificacionCreada = {
        id: 'notif-004',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      const resultado = await service.notificarMedico(reservaId);

      expect(resultado.contenido.clasificacionCriticidad).toBe('ALTA');
    });

    it('should classify criticidad as MEDIA when 2-4 items are missing', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja',
        codigo: 'C-001',
        completa: false,
        totalEsperado: 10,
        totalPresente: 7,
        itemsFaltantes: [
          { codigoFabricante: 'SKU-1', descripcion: 'Item 1', cantidadEsperada: 2, cantidadPresente: 0, cantidadFaltante: 2 },
          { codigoFabricante: 'SKU-2', descripcion: 'Item 2', cantidadEsperada: 1, cantidadPresente: 0, cantidadFaltante: 1 },
          { codigoFabricante: 'SKU-3', descripcion: 'Item 3', cantidadEsperada: 1, cantidadPresente: 0, cantidadFaltante: 1 },
        ],
      });

      const notificacionCreada = {
        id: 'notif-005',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      const resultado = await service.notificarMedico(reservaId);

      expect(resultado.contenido.clasificacionCriticidad).toBe('MEDIA');
    });

    it('should classify criticidad as BAJA when only 1 item is missing', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja',
        codigo: 'C-001',
        completa: false,
        totalEsperado: 10,
        totalPresente: 9,
        itemsFaltantes: [
          { codigoFabricante: 'SKU-1', descripcion: 'Item 1', cantidadEsperada: 1, cantidadPresente: 0, cantidadFaltante: 1 },
        ],
      });

      const notificacionCreada = {
        id: 'notif-006',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      const resultado = await service.notificarMedico(reservaId);

      expect(resultado.contenido.clasificacionCriticidad).toBe('BAJA');
    });

    it('should save reserva with PENDIENTE_MEDICO estado', async () => {
      const reserva = createReservaMock();
      reserva.estado = EstadoReserva.CONFIRMADA; // Start with a different state
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja',
        codigo: 'C-001',
        completa: false,
        totalEsperado: 5,
        totalPresente: 4,
        itemsFaltantes: [
          { codigoFabricante: 'SKU-1', descripcion: 'Item 1', cantidadEsperada: 1, cantidadPresente: 0, cantidadFaltante: 1 },
        ],
      });

      const notificacionCreada = {
        id: 'notif-007',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      await service.notificarMedico(reservaId);

      expect(reservaRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ estado: EstadoReserva.PENDIENTE_MEDICO }),
      );
    });

    it('should call notificacionRepository.create with correct params', async () => {
      const reserva = createReservaMock();
      reservaRepository.findOne.mockResolvedValue(reserva);

      reservasService.calcularCompletitudCaja.mockResolvedValue({
        cajaId,
        nombre: 'Caja',
        codigo: 'C-001',
        completa: true,
        totalEsperado: 5,
        totalPresente: 5,
        itemsFaltantes: [],
      });

      const notificacionCreada = {
        id: 'notif-008',
        reservaId,
        medicoId,
        cajaId,
        contenido: {} as any,
        respuesta: null,
        fechaRespuesta: null,
      } as NotificacionMedico;

      notificacionRepository.create.mockReturnValue(notificacionCreada);
      notificacionRepository.save.mockResolvedValue(notificacionCreada);
      reservaRepository.save.mockResolvedValue(reserva);

      await service.notificarMedico(reservaId);

      expect(notificacionRepository.create).toHaveBeenCalledWith({
        reservaId,
        medicoId,
        cajaId,
        contenido: expect.objectContaining({
          estadoCompletitud: 'COMPLETA',
          itemsFaltantes: [],
        }),
        respuesta: null,
        fechaRespuesta: null,
      });
    });
  });
});
