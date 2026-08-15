import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { EstadoCaja, TipoCaja } from '@control-existencias/shared';
import { ReservasService } from './reservas.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { Reserva, EstadoReserva } from '../entities/reserva.entity';
import { NotificacionMedico } from '../entities/notificacion-medico.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES } from '../messaging/messaging.constants';

/**
 * Unit tests for ReservasService.confirmarReserva (Task 4.5)
 *
 * Tests cover:
 * - Caja completa → confirmación directa sin validación médica
 * - Caja incompleta + médico acepta → confirmación permitida
 * - Caja incompleta + medicoAcepta null → bloqueo
 * - Caja incompleta + médico rechaza → bloqueo
 * - CajaQuirurgica transiciona a RESERVADA
 * - ReservaConfirmadaEvent publicado al exchange vendedor-logistica
 * - Reserva no encontrada → NotFoundException
 * - Caja no encontrada → NotFoundException
 *
 * Requirements: 1.4, 1.5, 3.1
 */
describe('ReservasService - confirmarReserva', () => {
  let service: ReservasService;
  let reservaRepository: { findOne: jest.Mock; save: jest.Mock };
  let cajaRepository: { findOne: jest.Mock; find: jest.Mock; save: jest.Mock };
  let messagingService: { publish: jest.Mock };

  beforeEach(async () => {
    reservaRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
    };

    cajaRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
    };

    messagingService = {
      publish: jest.fn().mockResolvedValue('msg-id-123'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservasService,
        {
          provide: getRepositoryToken(CajaQuirurgica),
          useValue: cajaRepository,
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
          useValue: reservaRepository,
        },
        {
          provide: getRepositoryToken(NotificacionMedico),
          useValue: { findOne: jest.fn(), save: jest.fn() },
        },
        {
          provide: MessagingService,
          useValue: messagingService,
        },
      ],
    }).compile();

    service = module.get<ReservasService>(ReservasService);
  });

  // --- Helper factories ---

  function createReserva(overrides: Partial<Reserva> = {}): Reserva {
    const reserva = new Reserva();
    reserva.id = 'reserva-uuid-1';
    reserva.cajaId = 'caja-uuid-1';
    reserva.cirugiaId = 'cirugia-uuid-1';
    reserva.vendedorId = 'vendedor-uuid-1';
    reserva.medicoId = 'medico-uuid-1';
    reserva.hospitalDestinoId = 'hospital-uuid-1';
    reserva.estado = EstadoReserva.PENDIENTE_MEDICO;
    reserva.completa = true;
    reserva.medicoAcepta = null;
    reserva.fechaCirugia = new Date('2025-04-15T10:00:00.000Z');
    Object.assign(reserva, overrides);
    return reserva;
  }

  function createCaja(overrides: Partial<CajaQuirurgica> = {}): CajaQuirurgica {
    const caja = new CajaQuirurgica();
    caja.id = 'caja-uuid-1';
    caja.codigo = 'EVOS-001';
    caja.nombre = 'EVOS MINI Plating System';
    caja.empresaId = 'empresa-uuid-1';
    caja.estado = EstadoCaja.EN_BODEGA;
    caja.tipo = TipoCaja.MIXTA;
    Object.assign(caja, overrides);
    return caja;
  }

  // --- Tests ---

  describe('successful confirmation', () => {
    it('should confirm directly when caja is complete (no medical validation needed)', async () => {
      const reserva = createReserva({ completa: true, medicoAcepta: null });
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);
      cajaRepository.save.mockResolvedValue(caja);

      const result = await service.confirmarReserva('reserva-uuid-1', 'vendedor-uuid-1');

      expect(result.estado).toBe(EstadoReserva.CONFIRMADA);
    });

    it('should confirm when caja is incomplete but médico accepted', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: true });
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);
      cajaRepository.save.mockResolvedValue(caja);

      const result = await service.confirmarReserva('reserva-uuid-1', 'vendedor-uuid-1');

      expect(result.estado).toBe(EstadoReserva.CONFIRMADA);
    });

    it('should transition caja to RESERVADA state', async () => {
      const reserva = createReserva({ completa: true });
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);
      cajaRepository.save.mockResolvedValue(caja);

      await service.confirmarReserva('reserva-uuid-1', 'vendedor-uuid-1');

      expect(cajaRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ estado: EstadoCaja.RESERVADA }),
      );
    });

    it('should save both caja and reserva', async () => {
      const reserva = createReserva({ completa: true });
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);
      cajaRepository.save.mockResolvedValue(caja);

      await service.confirmarReserva('reserva-uuid-1', 'vendedor-uuid-1');

      expect(cajaRepository.save).toHaveBeenCalled();
      expect(reservaRepository.save).toHaveBeenCalled();
    });
  });

  describe('event publishing', () => {
    it('should publish ReservaConfirmadaEvent to vendedor-logistica exchange', async () => {
      const reserva = createReserva({ completa: true });
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);
      cajaRepository.save.mockResolvedValue(caja);

      await service.confirmarReserva('reserva-uuid-1', 'vendedor-uuid-1');

      expect(messagingService.publish).toHaveBeenCalledWith(
        EXCHANGES.VENDEDOR_LOGISTICA,
        'reserva.confirmada',
        expect.objectContaining({
          reservaId: 'reserva-uuid-1',
          cajaId: 'caja-uuid-1',
          cirugiaId: 'cirugia-uuid-1',
          hospitalDestino: 'hospital-uuid-1',
          vendedorId: 'vendedor-uuid-1',
          fechaCirugia: '2025-04-15T10:00:00.000Z',
        }),
        'vendedor',
        'ReservaConfirmadaEvent',
      );
    });

    it('should include correct routing key reserva.confirmada', async () => {
      const reserva = createReserva({ completa: true });
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);
      reservaRepository.save.mockResolvedValue(reserva);
      cajaRepository.save.mockResolvedValue(caja);

      await service.confirmarReserva('reserva-uuid-1');

      expect(messagingService.publish).toHaveBeenCalledWith(
        expect.any(String),
        'reserva.confirmada',
        expect.any(Object),
        expect.any(String),
        expect.any(String),
      );
    });
  });

  describe('validation errors', () => {
    it('should throw NotFoundException when reserva does not exist', async () => {
      reservaRepository.findOne.mockResolvedValue(null);

      await expect(
        service.confirmarReserva('non-existent-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when caja is incomplete and medicoAcepta is null', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });

      reservaRepository.findOne.mockResolvedValue(reserva);

      await expect(
        service.confirmarReserva('reserva-uuid-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when caja is incomplete and médico rejected', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: false });

      reservaRepository.findOne.mockResolvedValue(reserva);

      await expect(
        service.confirmarReserva('reserva-uuid-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when associated caja does not exist', async () => {
      const reserva = createReserva({ completa: true });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(null);

      await expect(
        service.confirmarReserva('reserva-uuid-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when caja state transition is invalid', async () => {
      const reserva = createReserva({ completa: true });
      // Caja already in EN_PABELLON cannot transition to RESERVADA
      const caja = createCaja({ estado: EstadoCaja.EN_PABELLON });

      reservaRepository.findOne.mockResolvedValue(reserva);
      cajaRepository.findOne.mockResolvedValue(caja);

      await expect(
        service.confirmarReserva('reserva-uuid-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should not publish event when confirmation fails', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });

      reservaRepository.findOne.mockResolvedValue(reserva);

      try {
        await service.confirmarReserva('reserva-uuid-1');
      } catch {
        // expected
      }

      expect(messagingService.publish).not.toHaveBeenCalled();
    });

    it('should not save caja when confirmation fails', async () => {
      const reserva = createReserva({ completa: false, medicoAcepta: null });

      reservaRepository.findOne.mockResolvedValue(reserva);

      try {
        await service.confirmarReserva('reserva-uuid-1');
      } catch {
        // expected
      }

      expect(cajaRepository.save).not.toHaveBeenCalled();
    });
  });
});
