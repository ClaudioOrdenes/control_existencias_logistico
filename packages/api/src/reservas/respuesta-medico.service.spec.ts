import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { EstadoCaja } from '@control-existencias/shared';
import { ReservasService } from './reservas.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { Reserva, EstadoReserva } from '../entities/reserva.entity';
import { NotificacionMedico } from '../entities/notificacion-medico.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES } from '../messaging/messaging.constants';

describe('ReservasService - Respuesta Médico y Confirmación (Task 4.4)', () => {
  let service: ReservasService;
  let reservaRepository: jest.Mocked<Repository<Reserva>>;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let notificacionRepository: jest.Mocked<Repository<NotificacionMedico>>;
  let messagingService: jest.Mocked<MessagingService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservasService,
        {
          provide: getRepositoryToken(CajaQuirurgica),
          useValue: { find: jest.fn(), findOne: jest.fn(), save: jest.fn() },
        },
        {
          provide: getRepositoryToken(ContenidoMaestroItem),
          useValue: { find: jest.fn() },
        },
        {
          provide: getRepositoryToken(ItemQuirurgico),
          useValue: { find: jest.fn() },
        },
        {
          provide: getRepositoryToken(Reserva),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(NotificacionMedico),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: MessagingService,
          useValue: {
            publish: jest.fn().mockResolvedValue('msg-id'),
          },
        },
      ],
    }).compile();

    service = module.get<ReservasService>(ReservasService);
    reservaRepository = module.get(getRepositoryToken(Reserva));
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica));
    notificacionRepository = module.get(getRepositoryToken(NotificacionMedico));
    messagingService = module.get(MessagingService);
  });

  // ─── registrarRespuestaMedico ────────────────────────────────────────

  describe('registrarRespuestaMedico', () => {
    it('debe actualizar medicoAcepta=true cuando el médico acepta', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);
      reservaRepository.save.mockResolvedValue(reserva);
      notificacionRepository.findOne.mockResolvedValue(createNotificacion(reserva.id));
      notificacionRepository.save.mockResolvedValue({} as any);

      const result = await service.registrarRespuestaMedico(reserva.id, true);

      expect(result.medicoAcepta).toBe(true);
      expect(reservaRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ medicoAcepta: true }),
      );
    });

    it('debe actualizar medicoAcepta=false y estado=EN_REPOSICION cuando el médico rechaza', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);
      reservaRepository.save.mockResolvedValue(reserva);
      notificacionRepository.findOne.mockResolvedValue(createNotificacion(reserva.id));
      notificacionRepository.save.mockResolvedValue({} as any);

      const result = await service.registrarRespuestaMedico(reserva.id, false);

      expect(result.medicoAcepta).toBe(false);
      expect(result.estado).toBe(EstadoReserva.EN_REPOSICION);
    });

    it('debe actualizar NotificacionMedico.respuesta y fechaRespuesta', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      const notificacion = createNotificacion(reserva.id);
      reservaRepository.findOne.mockResolvedValue(reserva);
      reservaRepository.save.mockResolvedValue(reserva);
      notificacionRepository.findOne.mockResolvedValue(notificacion);
      notificacionRepository.save.mockResolvedValue(notificacion);

      await service.registrarRespuestaMedico(reserva.id, true);

      expect(notificacionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          respuesta: true,
          fechaRespuesta: expect.any(Date),
        }),
      );
    });

    it('debe publicar ReposicionUrgenteEvent cuando el médico rechaza', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);
      reservaRepository.save.mockResolvedValue(reserva);
      notificacionRepository.findOne.mockResolvedValue(null);

      await service.registrarRespuestaMedico(reserva.id, false);

      expect(messagingService.publish).toHaveBeenCalledWith(
        EXCHANGES.VENDEDOR_LOGISTICA,
        'reposicion.urgente',
        expect.objectContaining({
          cajaId: reserva.cajaId,
          cirugiaId: reserva.cirugiaId,
          fechaLimite: reserva.fechaCirugia.toISOString(),
        }),
        'vendedor',
        'ReposicionUrgenteEvent',
        { priority: 9 },
      );
    });

    it('NO debe publicar ReposicionUrgenteEvent cuando el médico acepta', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);
      reservaRepository.save.mockResolvedValue(reserva);
      notificacionRepository.findOne.mockResolvedValue(null);

      await service.registrarRespuestaMedico(reserva.id, true);

      expect(messagingService.publish).not.toHaveBeenCalled();
    });

    it('debe lanzar NotFoundException si la reserva no existe', async () => {
      reservaRepository.findOne.mockResolvedValue(null);

      await expect(
        service.registrarRespuestaMedico('no-existe', true),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe funcionar sin NotificacionMedico asociada (notificacion null)', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);
      reservaRepository.save.mockResolvedValue(reserva);
      notificacionRepository.findOne.mockResolvedValue(null);

      const result = await service.registrarRespuestaMedico(reserva.id, true);

      expect(result.medicoAcepta).toBe(true);
      expect(notificacionRepository.save).not.toHaveBeenCalled();
    });
  });

  // ─── confirmarReserva ────────────────────────────────────────────────

  describe('confirmarReserva', () => {
    it('debe confirmar reserva cuando caja está completa', async () => {
      const reserva = createReserva({ completa: true, medicoAcepta: null });
      const caja = createCaja(reserva.cajaId);
      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      cajaRepository.save.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);

      const result = await service.confirmarReserva(reserva.id);

      expect(result.estado).toBe(EstadoReserva.CONFIRMADA);
      expect(reservaRepository.save).toHaveBeenCalled();
    });

    it('debe confirmar reserva cuando caja incompleta y médico acepta', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: true });
      const caja = createCaja(reserva.cajaId);
      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      cajaRepository.save.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);

      const result = await service.confirmarReserva(reserva.id);

      expect(result.estado).toBe(EstadoReserva.CONFIRMADA);
    });

    it('debe BLOQUEAR confirmación si caja incompleta y medicoAcepta es null', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);

      await expect(service.confirmarReserva(reserva.id)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.confirmarReserva(reserva.id)).rejects.toThrow(
        /pendiente de respuesta/,
      );
    });

    it('debe BLOQUEAR confirmación si caja incompleta y médico rechazó', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: false });
      reservaRepository.findOne.mockResolvedValue(reserva);

      await expect(service.confirmarReserva(reserva.id)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.confirmarReserva(reserva.id)).rejects.toThrow(
        /rechazó/,
      );
    });

    it('debe lanzar NotFoundException si la reserva no existe', async () => {
      reservaRepository.findOne.mockResolvedValue(null);

      await expect(service.confirmarReserva('no-existe')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('NO debe persistir cambios si la confirmación falla por regla de negocio', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });
      reservaRepository.findOne.mockResolvedValue(reserva);

      try {
        await service.confirmarReserva(reserva.id);
      } catch {
        // expected
      }

      expect(reservaRepository.save).not.toHaveBeenCalled();
      expect(cajaRepository.save).not.toHaveBeenCalled();
    });
  });
});

// ─── Helpers ───────────────────────────────────────────────────────────

function createReserva(overrides: {
  completa: boolean;
  medicoAcepta: boolean | null;
}): Reserva {
  const reserva = new Reserva();
  reserva.id = 'reserva-uuid-1';
  reserva.cajaId = 'caja-uuid-1';
  reserva.cirugiaId = 'cirugia-uuid-1';
  reserva.vendedorId = 'vendedor-uuid-1';
  reserva.medicoId = 'medico-uuid-1';
  reserva.hospitalDestinoId = 'hospital-uuid-1';
  reserva.estado = EstadoReserva.PENDIENTE_MEDICO;
  reserva.completa = overrides.completa;
  reserva.medicoAcepta = overrides.medicoAcepta;
  reserva.fechaCirugia = new Date('2025-04-01T10:00:00Z');
  reserva.createdAt = new Date();
  reserva.updatedAt = new Date();
  return reserva;
}

function createNotificacion(reservaId: string): NotificacionMedico {
  const notificacion = new NotificacionMedico();
  notificacion.id = 'notif-uuid-1';
  notificacion.reservaId = reservaId;
  notificacion.medicoId = 'medico-uuid-1';
  notificacion.cajaId = 'caja-uuid-1';
  notificacion.contenido = {
    estadoCompletitud: 'INCOMPLETA (80% completa)',
    itemsFaltantes: [
      { itemId: 'SKU-001', codigo: 'SKU-001', nombre: 'Tornillo 2.0mm x 10mm' },
    ],
    clasificacionCriticidad: 'MEDIA',
  };
  notificacion.respuesta = null;
  notificacion.fechaRespuesta = null;
  notificacion.createdAt = new Date();
  notificacion.updatedAt = new Date();
  return notificacion;
}

function createCaja(cajaId: string): CajaQuirurgica {
  const caja = new CajaQuirurgica();
  caja.id = cajaId;
  caja.codigo = 'EVOS-001';
  caja.nombre = 'EVOS MINI Plating System';
  caja.empresaId = 'empresa-uuid-1';
  caja.estado = EstadoCaja.EN_BODEGA;
  return caja;
}
