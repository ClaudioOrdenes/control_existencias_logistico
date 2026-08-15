import { Reserva, EstadoReserva } from './reserva.entity';

describe('Reserva', () => {
  let reserva: Reserva;

  beforeEach(() => {
    reserva = new Reserva();
    reserva.id = 'test-uuid';
    reserva.cajaId = 'caja-uuid';
    reserva.cirugiaId = 'cirugia-uuid';
    reserva.vendedorId = 'vendedor-uuid';
    reserva.medicoId = 'medico-uuid';
    reserva.hospitalDestinoId = 'hospital-uuid';
    reserva.estado = EstadoReserva.PENDIENTE_MEDICO;
    reserva.fechaCirugia = new Date('2025-03-15');
  });

  describe('EstadoReserva enum', () => {
    it('debe tener los 4 estados definidos', () => {
      expect(EstadoReserva.PENDIENTE_MEDICO).toBe('PENDIENTE_MEDICO');
      expect(EstadoReserva.CONFIRMADA).toBe('CONFIRMADA');
      expect(EstadoReserva.EN_REPOSICION).toBe('EN_REPOSICION');
      expect(EstadoReserva.CANCELADA).toBe('CANCELADA');
    });
  });

  describe('puedeConfirmar', () => {
    it('debe permitir confirmación directa si la caja está completa', () => {
      reserva.completa = true;
      reserva.medicoAcepta = null;

      expect(reserva.puedeConfirmar()).toBe(true);
    });

    it('debe permitir confirmación si caja completa independientemente de medicoAcepta', () => {
      reserva.completa = true;
      reserva.medicoAcepta = false;

      expect(reserva.puedeConfirmar()).toBe(true);
    });

    it('debe permitir confirmación si caja incompleta y médico acepta', () => {
      reserva.completa = false;
      reserva.medicoAcepta = true;

      expect(reserva.puedeConfirmar()).toBe(true);
    });

    it('NO debe permitir confirmación si caja incompleta y medicoAcepta es null (pendiente)', () => {
      reserva.completa = false;
      reserva.medicoAcepta = null;

      expect(reserva.puedeConfirmar()).toBe(false);
    });

    it('NO debe permitir confirmación si caja incompleta y médico rechaza', () => {
      reserva.completa = false;
      reserva.medicoAcepta = false;

      expect(reserva.puedeConfirmar()).toBe(false);
    });
  });

  describe('confirmar', () => {
    it('debe transicionar a CONFIRMADA cuando caja está completa', () => {
      reserva.completa = true;
      reserva.medicoAcepta = null;

      reserva.confirmar();

      expect(reserva.estado).toBe(EstadoReserva.CONFIRMADA);
    });

    it('debe transicionar a CONFIRMADA cuando caja incompleta y médico acepta', () => {
      reserva.completa = false;
      reserva.medicoAcepta = true;

      reserva.confirmar();

      expect(reserva.estado).toBe(EstadoReserva.CONFIRMADA);
    });

    it('debe lanzar error cuando caja incompleta y medicoAcepta es null', () => {
      reserva.completa = false;
      reserva.medicoAcepta = null;

      expect(() => reserva.confirmar()).toThrow(
        'No se puede confirmar la reserva: la caja está incompleta y no existe aceptación del médico (pendiente de respuesta)',
      );
    });

    it('debe lanzar error cuando caja incompleta y médico rechaza', () => {
      reserva.completa = false;
      reserva.medicoAcepta = false;

      expect(() => reserva.confirmar()).toThrow(
        'No se puede confirmar la reserva: el médico rechazó la caja incompleta',
      );
    });

    it('NO debe cambiar el estado si la confirmación falla', () => {
      reserva.completa = false;
      reserva.medicoAcepta = null;
      reserva.estado = EstadoReserva.PENDIENTE_MEDICO;

      try {
        reserva.confirmar();
      } catch {
        // expected
      }

      expect(reserva.estado).toBe(EstadoReserva.PENDIENTE_MEDICO);
    });
  });
});
