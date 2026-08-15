import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoCaja, EstadoItem, TipoCaja, TipoItem, ClasificacionItem } from '@control-existencias/shared';
import { ReservasService } from './reservas.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { Reserva } from '../entities/reserva.entity';
import { NotificacionMedico } from '../entities/notificacion-medico.entity';
import { MessagingService } from '../messaging/messaging.service';
import { ItemFaltanteDto } from './dto';

describe('ReservasService', () => {
  let service: ReservasService;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let contenidoMaestroRepository: jest.Mocked<Repository<ContenidoMaestroItem>>;
  let itemRepository: jest.Mocked<Repository<ItemQuirurgico>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservasService,
        {
          provide: getRepositoryToken(CajaQuirurgica),
          useValue: {
            find: jest.fn(),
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
          provide: getRepositoryToken(NotificacionMedico),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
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

    service = module.get<ReservasService>(ReservasService);
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica));
    contenidoMaestroRepository = module.get(getRepositoryToken(ContenidoMaestroItem));
    itemRepository = module.get(getRepositoryToken(ItemQuirurgico));
  });

  describe('calcularItemsFaltantes', () => {
    it('should return empty array when box is complete (all items present)', () => {
      const contenidoMaestro = [
        createMaestroItem('SKU-001', 'Tornillo 2.0mm x 10mm', 4),
        createMaestroItem('SKU-002', 'Placa T 6 holes', 1),
      ];

      const itemsPresentes = [
        ...createItemsPresentes('SKU-001', 4),
        ...createItemsPresentes('SKU-002', 1),
      ];

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toEqual([]);
    });

    it('should detect missing items when quantity is insufficient', () => {
      const contenidoMaestro = [
        createMaestroItem('SKU-001', 'Tornillo 2.0mm x 10mm', 4),
        createMaestroItem('SKU-002', 'Placa T 6 holes', 1),
      ];

      const itemsPresentes = [
        ...createItemsPresentes('SKU-001', 2), // Only 2 of 4 expected
        ...createItemsPresentes('SKU-002', 1),
      ];

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toHaveLength(1);
      expect(faltantes[0]).toEqual({
        codigoFabricante: 'SKU-001',
        descripcion: 'Tornillo 2.0mm x 10mm',
        cantidadEsperada: 4,
        cantidadPresente: 2,
        cantidadFaltante: 2,
      });
    });

    it('should detect completely absent items (0 present)', () => {
      const contenidoMaestro = [
        createMaestroItem('SKU-001', 'Tornillo 2.0mm x 10mm', 4),
        createMaestroItem('SKU-002', 'Placa T 6 holes', 1),
        createMaestroItem('SKU-003', 'K-wire 1.0mm', 2),
      ];

      const itemsPresentes = [
        ...createItemsPresentes('SKU-001', 4),
        // SKU-002 and SKU-003 completely absent
      ];

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toHaveLength(2);
      expect(faltantes).toContainEqual({
        codigoFabricante: 'SKU-002',
        descripcion: 'Placa T 6 holes',
        cantidadEsperada: 1,
        cantidadPresente: 0,
        cantidadFaltante: 1,
      });
      expect(faltantes).toContainEqual({
        codigoFabricante: 'SKU-003',
        descripcion: 'K-wire 1.0mm',
        cantidadEsperada: 2,
        cantidadPresente: 0,
        cantidadFaltante: 2,
      });
    });

    it('should return all items as faltantes when box is empty', () => {
      const contenidoMaestro = [
        createMaestroItem('SKU-001', 'Tornillo 2.0mm x 10mm', 4),
        createMaestroItem('SKU-002', 'Placa T 6 holes', 1),
      ];

      const itemsPresentes: ItemQuirurgico[] = [];

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toHaveLength(2);
      expect(faltantes[0].cantidadPresente).toBe(0);
      expect(faltantes[1].cantidadPresente).toBe(0);
    });

    it('should return empty when contenido maestro is empty', () => {
      const contenidoMaestro: ContenidoMaestroItem[] = [];
      const itemsPresentes = createItemsPresentes('SKU-001', 3);

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toEqual([]);
    });

    it('should handle excess items without reporting them as faltantes', () => {
      const contenidoMaestro = [
        createMaestroItem('SKU-001', 'Tornillo 2.0mm x 10mm', 2),
      ];

      // More items present than expected (5 present, only 2 expected)
      const itemsPresentes = createItemsPresentes('SKU-001', 5);

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toEqual([]);
    });

    it('should correctly calculate faltantes for multiple items with mixed completeness', () => {
      const contenidoMaestro = [
        createMaestroItem('SKU-001', 'Tornillo corto', 4),
        createMaestroItem('SKU-002', 'Tornillo largo', 3),
        createMaestroItem('SKU-003', 'Placa Y', 1),
        createMaestroItem('SKU-004', 'Forceps', 1),
      ];

      const itemsPresentes = [
        ...createItemsPresentes('SKU-001', 4), // Complete
        ...createItemsPresentes('SKU-002', 1), // Missing 2
        // SKU-003 absent - Missing 1
        ...createItemsPresentes('SKU-004', 1), // Complete
      ];

      const faltantes = service.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

      expect(faltantes).toHaveLength(2);
      expect(faltantes).toContainEqual({
        codigoFabricante: 'SKU-002',
        descripcion: 'Tornillo largo',
        cantidadEsperada: 3,
        cantidadPresente: 1,
        cantidadFaltante: 2,
      });
      expect(faltantes).toContainEqual({
        codigoFabricante: 'SKU-003',
        descripcion: 'Placa Y',
        cantidadEsperada: 1,
        cantidadPresente: 0,
        cantidadFaltante: 1,
      });
    });
  });

  describe('consultarDisponibilidad', () => {
    it('should return only EN_BODEGA boxes', async () => {
      const cajaMock = createCajaMock('caja-1', 'Caja EVOS MINI', 'EVOS-001');
      cajaRepository.find.mockResolvedValue([cajaMock]);
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Item 1', 2),
      ]);
      itemRepository.find.mockResolvedValue(createItemsPresentes('SKU-001', 2));

      const resultado = await service.consultarDisponibilidad();

      expect(cajaRepository.find).toHaveBeenCalledWith({
        where: { estado: EstadoCaja.EN_BODEGA },
      });
      expect(resultado).toHaveLength(1);
      expect(resultado[0].cajaId).toBe('caja-1');
      expect(resultado[0].completa).toBe(true);
    });

    it('should filter by tipoCaja when provided', async () => {
      cajaRepository.find.mockResolvedValue([]);

      await service.consultarDisponibilidad(undefined, TipoCaja.INSTRUMENTAL);

      expect(cajaRepository.find).toHaveBeenCalledWith({
        where: { estado: EstadoCaja.EN_BODEGA, tipo: TipoCaja.INSTRUMENTAL },
      });
    });

    it('should calculate completitud correctly for an incomplete box', async () => {
      const cajaMock = createCajaMock('caja-2', 'Caja Incomplete', 'INC-001');
      cajaRepository.find.mockResolvedValue([cajaMock]);
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-A', 'Tornillo A', 4),
        createMaestroItem('SKU-B', 'Placa B', 1),
      ]);
      itemRepository.find.mockResolvedValue([
        ...createItemsPresentes('SKU-A', 2),
        // SKU-B is absent
      ]);

      const resultado = await service.consultarDisponibilidad();

      expect(resultado).toHaveLength(1);
      expect(resultado[0].completa).toBe(false);
      expect(resultado[0].totalEsperado).toBe(5); // 4 + 1
      expect(resultado[0].totalPresente).toBe(2);
      expect(resultado[0].itemsFaltantes).toHaveLength(2);
    });

    it('should return empty array when no boxes are available', async () => {
      cajaRepository.find.mockResolvedValue([]);

      const resultado = await service.consultarDisponibilidad();

      expect(resultado).toEqual([]);
    });
  });
});

// --- Helper factories ---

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

function createItemsPresentes(codigo: string, cantidad: number): ItemQuirurgico[] {
  return Array.from({ length: cantidad }, (_, i) => {
    const item = new ItemQuirurgico();
    item.id = `item-${codigo}-${i}`;
    item.codigo = codigo;
    item.nombre = `Item ${codigo}`;
    item.tipo = TipoItem.TORNILLO;
    item.estado = EstadoItem.EN_CAJA;
    item.clasificacion = ClasificacionItem.REUTILIZABLE;
    item.medida = '10mm';
    item.cajaQuirurgicaId = 'caja-1';
    return item;
  });
}

function createCajaMock(id: string, nombre: string, codigo: string): CajaQuirurgica {
  const caja = new CajaQuirurgica();
  caja.id = id;
  caja.nombre = nombre;
  caja.codigo = codigo;
  caja.estado = EstadoCaja.EN_BODEGA;
  caja.tipo = TipoCaja.MIXTA;
  caja.empresaId = 'empresa-1';
  return caja;
}
