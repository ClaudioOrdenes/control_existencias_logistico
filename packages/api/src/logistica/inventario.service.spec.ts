import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import {
  EstadoCaja,
  EstadoItem,
  EstadoCiclo,
  TipoCaja,
  TipoItem,
  ClasificacionItem,
} from '@control-existencias/shared';
import { InventarioService } from './inventario.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { ItemDisponibleDto } from './dto';

describe('InventarioService', () => {
  let service: InventarioService;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let contenidoMaestroRepository: jest.Mocked<Repository<ContenidoMaestroItem>>;
  let itemRepository: jest.Mocked<Repository<ItemQuirurgico>>;
  let cicloRepository: jest.Mocked<Repository<CicloLogistico>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventarioService,
        {
          provide: getRepositoryToken(CajaQuirurgica),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(ContenidoMaestroItem),
          useValue: {
            find: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(ItemQuirurgico),
          useValue: {
            find: jest.fn(),
            createQueryBuilder: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(CicloLogistico),
          useValue: {
            find: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<InventarioService>(InventarioService);
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica));
    contenidoMaestroRepository = module.get(getRepositoryToken(ContenidoMaestroItem));
    itemRepository = module.get(getRepositoryToken(ItemQuirurgico));
    cicloRepository = module.get(getRepositoryToken(CicloLogistico));
  });

  describe('evaluarInventario', () => {
    it('should throw NotFoundException when caja does not exist', async () => {
      cajaRepository.findOne.mockResolvedValue(null);

      await expect(service.evaluarInventario('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return completaDisponible=true when all items are present', async () => {
      const cajaId = 'caja-1';
      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo 2.0mm', 4),
        createMaestroItem('SKU-002', 'Placa T', 1),
      ]);
      itemRepository.find.mockResolvedValue([
        ...createItems('SKU-001', 4),
        ...createItems('SKU-002', 1),
      ]);
      cicloRepository.find.mockResolvedValue([]);
      mockQueryBuilder([]);

      const resultado = await service.evaluarInventario(cajaId);

      expect(resultado.completaDisponible).toBe(true);
      expect(resultado.itemsDisponibles).toHaveLength(5);
      expect(resultado.itemsEnTransito).toHaveLength(0);
      expect(resultado.etaCompletitud).toBeNull();
      expect(resultado.totalEsperado).toBe(5);
      expect(resultado.totalDisponibles).toBe(5);
    });

    it('should return completaDisponible=false when items are missing', async () => {
      const cajaId = 'caja-2';
      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo 2.0mm', 4),
        createMaestroItem('SKU-002', 'Placa T', 1),
      ]);
      // Only 2 of 4 tornillos present, placa missing
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));
      cicloRepository.find.mockResolvedValue([]);
      mockQueryBuilder([]);

      const resultado = await service.evaluarInventario(cajaId);

      expect(resultado.completaDisponible).toBe(false);
      expect(resultado.totalEsperado).toBe(5);
      expect(resultado.totalDisponibles).toBe(2);
    });

    it('should include items en tránsito when there are active cycles', async () => {
      const cajaId = 'caja-3';
      const fechaInicio = new Date('2024-01-10T10:00:00Z');
      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo 2.0mm', 4),
      ]);
      // Only 2 items in the box
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));

      const cicloActivo = createCiclo(cajaId, fechaInicio);
      cicloRepository.find.mockResolvedValue([cicloActivo]);

      // 2 items not in the box (in transit)
      const itemsEnTransito = createItems('SKU-001', 2, EstadoItem.DISPONIBLE);
      mockQueryBuilder(itemsEnTransito);

      const resultado = await service.evaluarInventario(cajaId);

      expect(resultado.itemsEnTransito).toHaveLength(2);
      expect(resultado.itemsEnTransito[0].cicloLogisticoId).toBe(cicloActivo.id);
      expect(resultado.itemsEnTransito[0].fechaInicioCiclo).toEqual(fechaInicio);
      expect(resultado.totalEnTransito).toBe(2);
    });

    it('should calculate ETA based on active cycle start dates', async () => {
      const cajaId = 'caja-4';
      const fechaInicio = new Date('2024-01-10T10:00:00Z');
      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo 2.0mm', 4),
      ]);
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));

      const ciclo = createCiclo(cajaId, fechaInicio);
      cicloRepository.find.mockResolvedValue([ciclo]);
      mockQueryBuilder(createItems('SKU-001', 2, EstadoItem.DISPONIBLE));

      const resultado = await service.evaluarInventario(cajaId);

      // ETA should be fechaInicio + 3 days
      const expectedETA = new Date(fechaInicio.getTime() + 3 * 24 * 60 * 60 * 1000);
      expect(resultado.etaCompletitud).toEqual(expectedETA);
    });
  });

  describe('calcularItemsDisponibles', () => {
    it('should return items with estado EN_CAJA', async () => {
      const items = createItems('SKU-001', 3);
      itemRepository.find.mockResolvedValue(items);

      const disponibles = await service.calcularItemsDisponibles('caja-1');

      expect(disponibles).toHaveLength(3);
      expect(disponibles[0].codigo).toBe('SKU-001');
      expect(itemRepository.find).toHaveBeenCalledWith({
        where: {
          cajaQuirurgicaId: 'caja-1',
          estado: EstadoItem.EN_CAJA,
        },
      });
    });

    it('should return empty array when no items available', async () => {
      itemRepository.find.mockResolvedValue([]);

      const disponibles = await service.calcularItemsDisponibles('caja-empty');

      expect(disponibles).toEqual([]);
    });

    it('should map item properties correctly', async () => {
      const item = new ItemQuirurgico();
      item.id = 'item-1';
      item.codigo = 'SKU-100';
      item.nombre = 'Placa T 6 holes';
      item.tipo = TipoItem.PLACA;
      item.medida = null;
      item.lateralidad = null;
      item.estado = EstadoItem.EN_CAJA;
      itemRepository.find.mockResolvedValue([item]);

      const disponibles = await service.calcularItemsDisponibles('caja-1');

      expect(disponibles[0]).toEqual({
        itemId: 'item-1',
        codigo: 'SKU-100',
        nombre: 'Placa T 6 holes',
        tipo: TipoItem.PLACA,
        medida: null,
        lateralidad: null,
      });
    });
  });

  describe('calcularItemsEnTransito', () => {
    it('should return empty array when no active cycles', async () => {
      cicloRepository.find.mockResolvedValue([]);

      const enTransito = await service.calcularItemsEnTransito('caja-1');

      expect(enTransito).toEqual([]);
    });

    it('should return items not in caja when active cycles exist', async () => {
      const fechaInicio = new Date('2024-02-01T08:00:00Z');
      const ciclo = createCiclo('caja-1', fechaInicio);
      cicloRepository.find.mockResolvedValue([ciclo]);

      const itemsNoEnCaja = createItems('SKU-001', 2, EstadoItem.DISPONIBLE);
      mockQueryBuilder(itemsNoEnCaja);

      const enTransito = await service.calcularItemsEnTransito('caja-1');

      expect(enTransito).toHaveLength(2);
      expect(enTransito[0].cicloLogisticoId).toBe(ciclo.id);
      expect(enTransito[0].etaRetorno).toEqual(
        new Date(fechaInicio.getTime() + 3 * 24 * 60 * 60 * 1000),
      );
    });
  });

  describe('calcularETA', () => {
    it('should return null when no active cycles', async () => {
      cicloRepository.find.mockResolvedValue([]);

      const eta = await service.calcularETA('caja-1');

      expect(eta).toBeNull();
    });

    it('should return latest ETA when multiple active cycles', async () => {
      const fecha1 = new Date('2024-01-10T10:00:00Z');
      const fecha2 = new Date('2024-01-12T10:00:00Z'); // Later start → later ETA

      cicloRepository.find.mockResolvedValue([
        createCiclo('caja-1', fecha1),
        createCiclo('caja-1', fecha2),
      ]);

      const eta = await service.calcularETA('caja-1');

      // Should be fecha2 + 3 days (the later one)
      const expectedETA = new Date(fecha2.getTime() + 3 * 24 * 60 * 60 * 1000);
      expect(eta).toEqual(expectedETA);
    });

    it('should calculate ETA as startDate + 3 days for single cycle', async () => {
      const fechaInicio = new Date('2024-03-01T12:00:00Z');
      cicloRepository.find.mockResolvedValue([createCiclo('caja-1', fechaInicio)]);

      const eta = await service.calcularETA('caja-1');

      const expected = new Date('2024-03-04T12:00:00Z'); // +3 days
      expect(eta).toEqual(expected);
    });
  });

  describe('determinarCompletitud', () => {
    it('should return true when all maestro items have sufficient quantities', () => {
      const maestro = [
        createMaestroItem('SKU-001', 'Tornillo', 4),
        createMaestroItem('SKU-002', 'Placa', 1),
      ];
      const disponibles: ItemDisponibleDto[] = [
        ...createDisponiblesDto('SKU-001', 4),
        ...createDisponiblesDto('SKU-002', 1),
      ];

      const resultado = service.determinarCompletitud(maestro, disponibles);

      expect(resultado).toBe(true);
    });

    it('should return false when any item has insufficient quantity', () => {
      const maestro = [
        createMaestroItem('SKU-001', 'Tornillo', 4),
        createMaestroItem('SKU-002', 'Placa', 1),
      ];
      const disponibles: ItemDisponibleDto[] = [
        ...createDisponiblesDto('SKU-001', 2), // Only 2 of 4
        ...createDisponiblesDto('SKU-002', 1),
      ];

      const resultado = service.determinarCompletitud(maestro, disponibles);

      expect(resultado).toBe(false);
    });

    it('should return true when contenido maestro is empty', () => {
      const resultado = service.determinarCompletitud([], []);

      expect(resultado).toBe(true);
    });

    it('should return false when an entire item is absent', () => {
      const maestro = [createMaestroItem('SKU-001', 'Tornillo', 4)];
      const disponibles: ItemDisponibleDto[] = []; // Nothing available

      const resultado = service.determinarCompletitud(maestro, disponibles);

      expect(resultado).toBe(false);
    });

    it('should return true when excess items are present', () => {
      const maestro = [createMaestroItem('SKU-001', 'Tornillo', 2)];
      const disponibles: ItemDisponibleDto[] = createDisponiblesDto('SKU-001', 5);

      const resultado = service.determinarCompletitud(maestro, disponibles);

      expect(resultado).toBe(true);
    });
  });

  // --- Helper functions ---

  function mockQueryBuilder(items: ItemQuirurgico[]) {
    const qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(items),
    };
    itemRepository.createQueryBuilder.mockReturnValue(qb as any);
  }

  function createCaja(id: string): CajaQuirurgica {
    const caja = new CajaQuirurgica();
    caja.id = id;
    caja.codigo = `COD-${id}`;
    caja.nombre = `Caja ${id}`;
    caja.estado = EstadoCaja.EN_BODEGA;
    caja.tipo = TipoCaja.MIXTA;
    caja.empresaId = 'empresa-1';
    return caja;
  }

  function createMaestroItem(
    codigoFabricante: string,
    descripcion: string,
    cantidadEsperada: number,
  ): ContenidoMaestroItem {
    const item = new ContenidoMaestroItem();
    item.id = `maestro-${codigoFabricante}`;
    item.codigoFabricante = codigoFabricante;
    item.descripcion = descripcion;
    item.cantidadEsperada = cantidadEsperada;
    item.tipo = TipoItem.TORNILLO;
    item.clasificacion = ClasificacionItem.REUTILIZABLE;
    item.cajaId = 'caja-1';
    return item;
  }

  function createItems(
    codigo: string,
    cantidad: number,
    estado: EstadoItem = EstadoItem.EN_CAJA,
  ): ItemQuirurgico[] {
    return Array.from({ length: cantidad }, (_, i) => {
      const item = new ItemQuirurgico();
      item.id = `item-${codigo}-${i}`;
      item.codigo = codigo;
      item.nombre = `Item ${codigo}`;
      item.tipo = TipoItem.TORNILLO;
      item.estado = estado;
      item.clasificacion = ClasificacionItem.REUTILIZABLE;
      item.medida = '10mm';
      item.lateralidad = null;
      item.cajaQuirurgicaId = 'caja-1';
      return item;
    });
  }

  function createDisponiblesDto(codigo: string, cantidad: number): ItemDisponibleDto[] {
    return Array.from({ length: cantidad }, (_, i) => ({
      itemId: `item-${codigo}-${i}`,
      codigo,
      nombre: `Item ${codigo}`,
      tipo: TipoItem.TORNILLO,
      medida: '10mm',
      lateralidad: null,
    }));
  }

  function createCiclo(cajaId: string, fechaInicio: Date): CicloLogistico {
    const ciclo = new CicloLogistico();
    ciclo.id = `ciclo-${cajaId}-${fechaInicio.getTime()}`;
    ciclo.cajaId = cajaId;
    ciclo.estado = EstadoCiclo.ACTIVO;
    ciclo.fechaInicio = fechaInicio;
    ciclo.fechaCierre = null;
    ciclo.hospitalDestinoId = 'hospital-1';
    ciclo.operadorDespachadorId = 'operador-1';
    return ciclo;
  }
});
