import { TipoContenedor } from '@control-existencias/shared';
import { ContenedorJerarquico } from './contenedor-jerarquico.entity';

describe('ContenedorJerarquico', () => {
  describe('validarJerarquia', () => {
    it('debe aceptar un CASE sin padre', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.CASE;
      contenedor.nivel = 1;
      contenedor.padreId = null;

      expect(() => contenedor.validarJerarquia()).not.toThrow();
    });

    it('debe rechazar un CASE con padre', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.CASE;
      contenedor.nivel = 1;
      contenedor.padreId = 'some-uuid';

      expect(() => contenedor.validarJerarquia()).toThrow(
        'Un contenedor tipo CASE no puede tener padre.',
      );
    });

    it('debe rechazar un TRAY sin padre', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.TRAY;
      contenedor.nivel = 2;
      contenedor.padreId = null;

      expect(() => contenedor.validarJerarquia()).toThrow(
        'Un contenedor tipo TRAY debe tener un padre.',
      );
    });

    it('debe aceptar un TRAY con padre y nivel 2', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.TRAY;
      contenedor.nivel = 2;
      contenedor.padreId = 'case-uuid';

      expect(() => contenedor.validarJerarquia()).not.toThrow();
    });

    it('debe rechazar un MODULE sin padre', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.MODULE;
      contenedor.nivel = 3;
      contenedor.padreId = null;

      expect(() => contenedor.validarJerarquia()).toThrow(
        'Un contenedor tipo MODULE debe tener un padre.',
      );
    });

    it('debe aceptar un MODULE con padre y nivel 3', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.MODULE;
      contenedor.nivel = 3;
      contenedor.padreId = 'tray-uuid';

      expect(() => contenedor.validarJerarquia()).not.toThrow();
    });

    it('debe rechazar un CADDY sin padre', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.CADDY;
      contenedor.nivel = 4;
      contenedor.padreId = null;

      expect(() => contenedor.validarJerarquia()).toThrow(
        'Un contenedor tipo CADDY debe tener un padre.',
      );
    });

    it('debe aceptar un CADDY con padre y nivel 4', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.CADDY;
      contenedor.nivel = 4;
      contenedor.padreId = 'module-uuid';

      expect(() => contenedor.validarJerarquia()).not.toThrow();
    });

    it('debe rechazar nivel incorrecto para TRAY', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.TRAY;
      contenedor.nivel = 3; // debería ser 2
      contenedor.padreId = 'case-uuid';

      expect(() => contenedor.validarJerarquia()).toThrow(
        'El nivel del contenedor tipo TRAY debe ser 2, recibido: 3',
      );
    });

    it('debe rechazar nivel incorrecto para CADDY', () => {
      const contenedor = new ContenedorJerarquico();
      contenedor.tipo = TipoContenedor.CADDY;
      contenedor.nivel = 2; // debería ser 4
      contenedor.padreId = 'module-uuid';

      expect(() => contenedor.validarJerarquia()).toThrow(
        'El nivel del contenedor tipo CADDY debe ser 4, recibido: 2',
      );
    });
  });
});
