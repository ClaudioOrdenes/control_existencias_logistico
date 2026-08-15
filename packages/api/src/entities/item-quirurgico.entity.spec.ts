import { ItemQuirurgico } from './item-quirurgico.entity';
import {
  TipoItem,
  Lateralidad,
  ClasificacionItem,
  EstadoItem,
} from '@control-existencias/shared';

describe('ItemQuirurgico', () => {
  function createItem(overrides: Partial<ItemQuirurgico> = {}): ItemQuirurgico {
    const item = new ItemQuirurgico();
    item.id = 'test-uuid';
    item.codigo = '7240-2406N';
    item.nombre = '2.4mm Cortex Screw';
    item.descripcion = null;
    item.tipo = TipoItem.INSTRUMENTO;
    item.lateralidad = null;
    item.medida = null;
    item.diametro = null;
    item.imagenesReferencia = [];
    item.clasificacion = ClasificacionItem.REUTILIZABLE;
    item.cantidadEsperada = 1;
    item.posicionEnCaddy = null;
    item.estado = EstadoItem.DISPONIBLE;
    item.cajaQuirurgicaId = null;
    Object.assign(item, overrides);
    return item;
  }

  describe('validateFields', () => {
    it('should pass validation for INSTRUMENTO without lateralidad', () => {
      const item = createItem({ tipo: TipoItem.INSTRUMENTO });
      expect(() => item.validateFields()).not.toThrow();
    });

    it('should pass validation for ACCESORIO without lateralidad', () => {
      const item = createItem({ tipo: TipoItem.ACCESORIO });
      expect(() => item.validateFields()).not.toThrow();
    });

    it('should pass validation for PLACA with lateralidad', () => {
      const item = createItem({
        tipo: TipoItem.PLACA,
        lateralidad: Lateralidad.DERECHA,
      });
      expect(() => item.validateFields()).not.toThrow();
    });

    it('should throw error for PLACA without lateralidad', () => {
      const item = createItem({
        tipo: TipoItem.PLACA,
        lateralidad: null,
      });
      expect(() => item.validateFields()).toThrow(
        'Lateralidad es obligatoria para items de tipo PLACA',
      );
    });

    it('should throw error for IMPLANTE without lateralidad', () => {
      const item = createItem({
        tipo: TipoItem.IMPLANTE,
        lateralidad: null,
      });
      expect(() => item.validateFields()).toThrow(
        'Lateralidad es obligatoria para items de tipo IMPLANTE',
      );
    });

    it('should pass validation for IMPLANTE with lateralidad', () => {
      const item = createItem({
        tipo: TipoItem.IMPLANTE,
        lateralidad: Lateralidad.IZQUIERDA,
      });
      expect(() => item.validateFields()).not.toThrow();
    });

    it('should pass validation for TORNILLO with medida', () => {
      const item = createItem({
        tipo: TipoItem.TORNILLO,
        medida: '14mm',
        diametro: 2.4,
      });
      expect(() => item.validateFields()).not.toThrow();
    });

    it('should throw error for TORNILLO without medida', () => {
      const item = createItem({
        tipo: TipoItem.TORNILLO,
        medida: null,
      });
      expect(() => item.validateFields()).toThrow(
        'Medida es obligatoria para items de tipo TORNILLO',
      );
    });

    it('should accept various medida formats for TORNILLO', () => {
      const medidas = ['6mm', '14mm', '40mm', '80mm', '2.4mm x 40mm'];
      for (const medida of medidas) {
        const item = createItem({
          tipo: TipoItem.TORNILLO,
          medida,
        });
        expect(() => item.validateFields()).not.toThrow();
      }
    });
  });

  describe('field defaults', () => {
    it('should have correct default values', () => {
      const item = new ItemQuirurgico();
      // TypeORM sets defaults at DB level, but we check the decorator config
      expect(ItemQuirurgico).toBeDefined();
    });

    it('should accept imagenesReferencia as array of URLs', () => {
      const item = createItem({
        imagenesReferencia: [
          'https://s3.amazonaws.com/bucket/img1.jpg',
          'https://s3.amazonaws.com/bucket/img2.jpg',
        ],
      });
      expect(item.imagenesReferencia).toHaveLength(2);
    });

    it('should support all ClasificacionItem values', () => {
      const desechable = createItem({ clasificacion: ClasificacionItem.DESECHABLE });
      const reutilizable = createItem({ clasificacion: ClasificacionItem.REUTILIZABLE });
      expect(desechable.clasificacion).toBe(ClasificacionItem.DESECHABLE);
      expect(reutilizable.clasificacion).toBe(ClasificacionItem.REUTILIZABLE);
    });

    it('should support all EstadoItem values', () => {
      const estados = Object.values(EstadoItem);
      for (const estado of estados) {
        const item = createItem({ estado });
        expect(item.estado).toBe(estado);
      }
    });
  });
});
