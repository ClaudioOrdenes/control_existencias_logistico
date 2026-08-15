import { EstadoCaja } from '@control-existencias/shared';
import {
  CajaQuirurgica,
  TRANSICIONES_VALIDAS,
  esTransicionValida,
} from './caja-quirurgica.entity';

describe('CajaQuirurgica', () => {
  describe('TRANSICIONES_VALIDAS', () => {
    it('debe definir transiciones para todos los estados', () => {
      const todosLosEstados = Object.values(EstadoCaja);
      const estadosConTransiciones = Object.keys(TRANSICIONES_VALIDAS);

      expect(estadosConTransiciones).toHaveLength(todosLosEstados.length);
      for (const estado of todosLosEstados) {
        expect(TRANSICIONES_VALIDAS[estado]).toBeDefined();
        expect(Array.isArray(TRANSICIONES_VALIDAS[estado])).toBe(true);
      }
    });

    it('debe seguir el flujo BPMN secuencial (ciclo completo ida y vuelta)', () => {
      // Flujo de ida: EN_BODEGA → RESERVADA → EN_PREPARACION → EN_TRANSITO → EN_ESTERILIZACION → EN_PABELLON
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_BODEGA]).toContain(EstadoCaja.RESERVADA);
      expect(TRANSICIONES_VALIDAS[EstadoCaja.RESERVADA]).toContain(EstadoCaja.EN_PREPARACION);
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_PREPARACION]).toContain(EstadoCaja.EN_TRANSITO_HOSPITAL);
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_TRANSITO_HOSPITAL]).toContain(EstadoCaja.EN_ESTERILIZACION);
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_ESTERILIZACION]).toContain(EstadoCaja.EN_PABELLON);

      // Flujo de retorno: EN_PABELLON → EN_RETORNO_ESTERILIZACION → EN_RETORNO_BODEGA → EN_BODEGA
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_PABELLON]).toContain(EstadoCaja.EN_RETORNO_ESTERILIZACION);
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_RETORNO_ESTERILIZACION]).toContain(EstadoCaja.EN_RETORNO_BODEGA);
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_RETORNO_BODEGA]).toContain(EstadoCaja.EN_BODEGA);
    });

    it('debe permitir cancelar una reserva (RESERVADA → EN_BODEGA)', () => {
      expect(TRANSICIONES_VALIDAS[EstadoCaja.RESERVADA]).toContain(EstadoCaja.EN_BODEGA);
    });

    it('debe permitir cancelar preparación (EN_PREPARACION → EN_BODEGA)', () => {
      expect(TRANSICIONES_VALIDAS[EstadoCaja.EN_PREPARACION]).toContain(EstadoCaja.EN_BODEGA);
    });
  });

  describe('esTransicionValida', () => {
    it('debe retornar true para transiciones válidas', () => {
      expect(esTransicionValida(EstadoCaja.EN_BODEGA, EstadoCaja.RESERVADA)).toBe(true);
      expect(esTransicionValida(EstadoCaja.RESERVADA, EstadoCaja.EN_PREPARACION)).toBe(true);
      expect(esTransicionValida(EstadoCaja.EN_PABELLON, EstadoCaja.EN_RETORNO_ESTERILIZACION)).toBe(true);
    });

    it('debe retornar false para transiciones inválidas', () => {
      // No se puede ir de EN_BODEGA directamente a EN_PABELLON
      expect(esTransicionValida(EstadoCaja.EN_BODEGA, EstadoCaja.EN_PABELLON)).toBe(false);
      // No se puede ir de EN_BODEGA directamente a EN_ESTERILIZACION
      expect(esTransicionValida(EstadoCaja.EN_BODEGA, EstadoCaja.EN_ESTERILIZACION)).toBe(false);
      // No se puede retroceder de EN_ESTERILIZACION a EN_BODEGA
      expect(esTransicionValida(EstadoCaja.EN_ESTERILIZACION, EstadoCaja.EN_BODEGA)).toBe(false);
      // No se puede ir directamente de EN_PABELLON a EN_BODEGA
      expect(esTransicionValida(EstadoCaja.EN_PABELLON, EstadoCaja.EN_BODEGA)).toBe(false);
    });

    it('debe prevenir transiciones al mismo estado', () => {
      expect(esTransicionValida(EstadoCaja.EN_BODEGA, EstadoCaja.EN_BODEGA)).toBe(false);
      expect(esTransicionValida(EstadoCaja.EN_PABELLON, EstadoCaja.EN_PABELLON)).toBe(false);
    });
  });

  describe('transicionarEstado', () => {
    let caja: CajaQuirurgica;

    beforeEach(() => {
      caja = new CajaQuirurgica();
      caja.estado = EstadoCaja.EN_BODEGA;
    });

    it('debe transicionar correctamente para transiciones válidas', () => {
      caja.transicionarEstado(EstadoCaja.RESERVADA);
      expect(caja.estado).toBe(EstadoCaja.RESERVADA);

      caja.transicionarEstado(EstadoCaja.EN_PREPARACION);
      expect(caja.estado).toBe(EstadoCaja.EN_PREPARACION);
    });

    it('debe lanzar error para transiciones inválidas', () => {
      expect(() => {
        caja.transicionarEstado(EstadoCaja.EN_PABELLON);
      }).toThrow('Transición de estado inválida: EN_BODEGA → EN_PABELLON');
    });

    it('debe incluir transiciones permitidas en el mensaje de error', () => {
      expect(() => {
        caja.transicionarEstado(EstadoCaja.EN_ESTERILIZACION);
      }).toThrow('Transiciones permitidas desde EN_BODEGA: [RESERVADA]');
    });

    it('debe permitir el ciclo completo de ida', () => {
      caja.transicionarEstado(EstadoCaja.RESERVADA);
      caja.transicionarEstado(EstadoCaja.EN_PREPARACION);
      caja.transicionarEstado(EstadoCaja.EN_TRANSITO_HOSPITAL);
      caja.transicionarEstado(EstadoCaja.EN_ESTERILIZACION);
      caja.transicionarEstado(EstadoCaja.EN_PABELLON);
      expect(caja.estado).toBe(EstadoCaja.EN_PABELLON);
    });

    it('debe permitir el ciclo completo de retorno', () => {
      caja.estado = EstadoCaja.EN_PABELLON;
      caja.transicionarEstado(EstadoCaja.EN_RETORNO_ESTERILIZACION);
      caja.transicionarEstado(EstadoCaja.EN_RETORNO_BODEGA);
      caja.transicionarEstado(EstadoCaja.EN_BODEGA);
      expect(caja.estado).toBe(EstadoCaja.EN_BODEGA);
    });
  });
});
