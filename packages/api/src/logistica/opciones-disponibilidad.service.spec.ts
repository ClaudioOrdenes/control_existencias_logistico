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
import { OpcionesDisponibilidadService } from './opciones-disponibilidad.service';
import { InventarioService } from './inventario.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';

describe('OpcionesDisponibilidadService', () => {
  let service: OpcionesDisponibilidadService;
  let inventarioService: jest.Mocked<InventarioService>;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let contenidoMaestroRepository: jest.Mocked<Repository<ContenidoMaestroItem>>;
  let itemRepository: jest.Mocked<Repository<ItemQuirurgico>>;
  let cicloRepository: jest.Mocked<Repository<CicloLogistico>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OpcionesDisponibilidadService,
        {
          provide: InventarioService,
          useValue: {
            evaluarInventario: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(CajaQuirurgica),
          useValue: {
            findOne: jest.fn(),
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
          provide: getRepositoryToken(CicloLogistico),
          useValue: {
            find: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<OpcionesDisponibilidadService>(OpcionesDisponibilidadService);
    inventarioService = module.get(InventarioService) as jest.Mocked<InventarioService>;
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica));
    contenidoMaestroRepository = module.get(getRepositoryToken(ContenidoMaestroItem));
    itemRepository = module.get(getRepositoryToken(ItemQuirurgico));
    cicloRepository = module.get(getRepositoryToken(CicloLogistico));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('evaluarOpciones', () => {
    it('should throw NotFoundException when caja does not exist', async () => {
      cajaRepository.findOne.mockResolvedValue(null);

      await expect(
        service.evaluarOpciones('non-existent', 'pedido-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return cajaCompleta=true when caja is complete (loop exit condition)', async () => {
      const cajaId = 'caja-1';
      const pedidoId = 'pedido-1';

      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      inventarioService.evaluarInventario.mockResolvedValue({
        cajaId,
        completaDisponible: true,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 5,
        totalEnTransito: 0,
      });

      const resultado = await service.evaluarOpciones(cajaId, pedidoId);

      expect(resultado.cajaCompleta).toBe(true);
      expect(resultado.pedidoId).toBe(pedidoId);
      expect(resultado.cajaId).toBe(cajaId);
      expect(resultado.escalamientoGenerado).toBe(false);
    });

    it('should return three options when caja is not complete', async () => {
      const cajaId = 'caja-1';
      const pedidoId = 'pedido-2';

      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      inventarioService.evaluarInventario.mockResolvedValue({
        cajaId,
        completaDisponible: false,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 2,
        totalEnTransito: 0,
      });
      cicloRepository.find.mockResolvedValue([]);
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 4),
      ]);
      itemRepository.find.mockResolvedValue([]);
      cajaRepository.find.mockResolvedValue([]);

      const resultado = await service.evaluarOpciones(cajaId, pedidoId);

      expect(resultado.cajaCompleta).toBe(false);
      expect(resultado.esperarRetorno).toBeDefined();
      expect(resultado.completarConOtra).toBeDefined();
      expect(resultado.despacharIncompleta).toBeDefined();
    });

    it('should track loop start time per pedido', async () => {
      const cajaId = 'caja-1';
      const pedidoId = 'pedido-3';

      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      inventarioService.evaluarInventario.mockResolvedValue({
        cajaId,
        completaDisponible: false,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 2,
        totalEnTransito: 0,
      });
      cicloRepository.find.mockResolvedValue([]);
      contenidoMaestroRepository.find.mockResolvedValue([]);
      itemRepository.find.mockResolvedValue([]);
      cajaRepository.find.mockResolvedValue([]);

      const resultado = await service.evaluarOpciones(cajaId, pedidoId);

      expect(resultado.loopIniciadoEn).toBeInstanceOf(Date);
      expect(service.getLoopStartTime(pedidoId)).toEqual(resultado.loopIniciadoEn);
    });

    it('should maintain the same start time on subsequent calls for the same pedido', async () => {
      const cajaId = 'caja-1';
      const pedidoId = 'pedido-4';

      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      inventarioService.evaluarInventario.mockResolvedValue({
        cajaId,
        completaDisponible: false,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 2,
        totalEnTransito: 0,
      });
      cicloRepository.find.mockResolvedValue([]);
      contenidoMaestroRepository.find.mockResolvedValue([]);
      itemRepository.find.mockResolvedValue([]);
      cajaRepository.find.mockResolvedValue([]);

      const result1 = await service.evaluarOpciones(cajaId, pedidoId);
      const result2 = await service.evaluarOpciones(cajaId, pedidoId);

      expect(result1.loopIniciadoEn).toEqual(result2.loopIniciadoEn);
    });

    it('should clear loop tracking when caja becomes complete', async () => {
      const cajaId = 'caja-1';
      const pedidoId = 'pedido-5';

      // First call: caja incomplete
      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      inventarioService.evaluarInventario.mockResolvedValueOnce({
        cajaId,
        completaDisponible: false,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 2,
        totalEnTransito: 0,
      });
      cicloRepository.find.mockResolvedValue([]);
      contenidoMaestroRepository.find.mockResolvedValue([]);
      itemRepository.find.mockResolvedValue([]);
      cajaRepository.find.mockResolvedValue([]);

      await service.evaluarOpciones(cajaId, pedidoId);
      expect(service.getLoopStartTime(pedidoId)).toBeDefined();

      // Second call: caja complete
      inventarioService.evaluarInventario.mockResolvedValueOnce({
        cajaId,
        completaDisponible: true,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 5,
        totalEnTransito: 0,
      });

      const result = await service.evaluarOpciones(cajaId, pedidoId);

      expect(result.cajaCompleta).toBe(true);
      expect(service.getLoopStartTime(pedidoId)).toBeUndefined();
    });
  });

  describe('verificarEscalamiento (24h alert)', () => {
    it('should not generate alert if time is under 24 hours', () => {
      const tiempoMs = 23 * 60 * 60 * 1000; // 23 hours

      const result = service.verificarEscalamiento('pedido-1', 'caja-1', tiempoMs);

      expect(result).toBe(false);
      expect(service.getAlertaEscalamiento('pedido-1')).toBeUndefined();
    });

    it('should generate alert when time exceeds 24 hours', () => {
      const tiempoMs = 25 * 60 * 60 * 1000; // 25 hours

      const result = service.verificarEscalamiento('pedido-esc', 'caja-1', tiempoMs);

      expect(result).toBe(true);
      const alerta = service.getAlertaEscalamiento('pedido-esc');
      expect(alerta).toBeDefined();
      expect(alerta!.pedidoId).toBe('pedido-esc');
      expect(alerta!.cajaId).toBe('caja-1');
      expect(alerta!.horasTranscurridas).toBeCloseTo(25, 0);
      expect(alerta!.motivo).toContain('24 horas');
    });

    it('should generate alert exactly at 24 hours', () => {
      const tiempoMs = 24 * 60 * 60 * 1000; // exactly 24 hours

      const result = service.verificarEscalamiento('pedido-exact', 'caja-1', tiempoMs);

      expect(result).toBe(true);
    });

    it('should only generate one alert per pedido', () => {
      const tiempoMs = 25 * 60 * 60 * 1000;

      service.verificarEscalamiento('pedido-once', 'caja-1', tiempoMs);
      const alertaBefore = service.getAlertaEscalamiento('pedido-once');

      service.verificarEscalamiento('pedido-once', 'caja-1', tiempoMs + 1000);
      const alertaAfter = service.getAlertaEscalamiento('pedido-once');

      // Same alert object (not regenerated)
      expect(alertaBefore).toEqual(alertaAfter);
    });

    it('should integrate with evaluarOpciones for time over 24h', async () => {
      const cajaId = 'caja-1';
      const pedidoId = 'pedido-24h';

      // Manually set a loop start time 25 hours ago
      const startTime = new Date(Date.now() - 25 * 60 * 60 * 1000);
      service.registrarInicioLoop(pedidoId);
      // Override the start time
      (service as any).loopStartTimes.set(pedidoId, startTime);

      cajaRepository.findOne.mockResolvedValue(createCaja(cajaId));
      inventarioService.evaluarInventario.mockResolvedValue({
        cajaId,
        completaDisponible: false,
        itemsDisponibles: [],
        itemsEnTransito: [],
        etaCompletitud: null,
        totalEsperado: 5,
        totalDisponibles: 2,
        totalEnTransito: 0,
      });
      cicloRepository.find.mockResolvedValue([]);
      contenidoMaestroRepository.find.mockResolvedValue([]);
      itemRepository.find.mockResolvedValue([]);
      cajaRepository.find.mockResolvedValue([]);

      const resultado = await service.evaluarOpciones(cajaId, pedidoId);

      expect(resultado.escalamientoGenerado).toBe(true);
      expect(resultado.tiempoTranscurridoMs).toBeGreaterThan(24 * 60 * 60 * 1000);
    });
  });

  describe('calcularOpcionEsperarRetorno', () => {
    it('should return eta=null and probabilidad=0 when no active cycles', async () => {
      cicloRepository.find.mockResolvedValue([]);

      const result = await service.calcularOpcionEsperarRetorno('caja-1');

      expect(result.eta).toBeNull();
      expect(result.probabilidad).toBe(0);
      expect(result.cicloLogisticoId).toBeNull();
    });

    it('should return ETA based on cycle start + 3 days', async () => {
      const fechaInicio = new Date('2024-01-10T10:00:00Z');
      const ciclo = createCiclo('caja-1', fechaInicio);
      cicloRepository.find.mockResolvedValue([ciclo]);

      const result = await service.calcularOpcionEsperarRetorno('caja-1');

      const expectedEta = new Date(fechaInicio.getTime() + 3 * 24 * 60 * 60 * 1000);
      expect(result.eta).toEqual(expectedEta);
      expect(result.cicloLogisticoId).toBe(ciclo.id);
      expect(result.probabilidad).toBeGreaterThanOrEqual(0);
      expect(result.probabilidad).toBeLessThanOrEqual(0.95);
    });

    it('should pick the most recent cycle when multiple exist', async () => {
      const fecha1 = new Date('2024-01-05T10:00:00Z');
      const fecha2 = new Date('2024-01-10T10:00:00Z');
      const ciclo1 = createCiclo('caja-1', fecha1);
      ciclo1.id = 'ciclo-old';
      const ciclo2 = createCiclo('caja-1', fecha2);
      ciclo2.id = 'ciclo-new';
      cicloRepository.find.mockResolvedValue([ciclo1, ciclo2]);

      const result = await service.calcularOpcionEsperarRetorno('caja-1');

      expect(result.cicloLogisticoId).toBe('ciclo-new');
    });
  });

  describe('calcularOpcionCompletarConOtra', () => {
    it('should return empty alternatives when no items are missing', async () => {
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 2),
      ]);
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));
      cajaRepository.find.mockResolvedValue([]);

      const result = await service.calcularOpcionCompletarConOtra('caja-1');

      expect(result.cajasAlternativas).toEqual([]);
    });

    it('should find alternative boxes with compatible items', async () => {
      const cajaId = 'caja-1';
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 4),
      ]);
      // Only 2 items present in original caja
      itemRepository.find
        .mockResolvedValueOnce(createItems('SKU-001', 2)) // items in caja-1
        .mockResolvedValueOnce(createItems('SKU-001', 3)); // items in caja-alt

      const cajaAlternativa = createCaja('caja-alt');
      cajaAlternativa.codigo = 'COD-ALT';
      cajaAlternativa.nombre = 'Caja Alternativa';
      cajaRepository.find.mockResolvedValue([cajaAlternativa]);

      const result = await service.calcularOpcionCompletarConOtra(cajaId);

      expect(result.cajasAlternativas).toHaveLength(1);
      expect(result.cajasAlternativas[0].cajaId).toBe('caja-alt');
      expect(result.cajasAlternativas[0].cobertura).toBe(1); // covers 1/1 missing code
    });

    it('should exclude the same caja from alternatives', async () => {
      const cajaId = 'caja-1';
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 4),
      ]);
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));

      // Only the same caja is in bodega
      cajaRepository.find.mockResolvedValue([createCaja(cajaId)]);

      const result = await service.calcularOpcionCompletarConOtra(cajaId);

      expect(result.cajasAlternativas).toEqual([]);
    });
  });

  describe('calcularOpcionDespacharIncompleta', () => {
    it('should always require medical acceptance', async () => {
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 4),
      ]);
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));

      const result = await service.calcularOpcionDespacharIncompleta('caja-1');

      expect(result.requiereAceptacionMedica).toBe(true);
    });

    it('should list the missing item codes', async () => {
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 4),
        createMaestroItem('SKU-002', 'Placa T', 1),
      ]);
      // Only SKU-001 partially present
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));

      const result = await service.calcularOpcionDespacharIncompleta('caja-1');

      expect(result.itemsFaltantes).toContain('SKU-001');
      expect(result.itemsFaltantes).toContain('SKU-002');
    });

    it('should return empty list when all items present', async () => {
      contenidoMaestroRepository.find.mockResolvedValue([
        createMaestroItem('SKU-001', 'Tornillo', 2),
      ]);
      itemRepository.find.mockResolvedValue(createItems('SKU-001', 2));

      const result = await service.calcularOpcionDespacharIncompleta('caja-1');

      expect(result.itemsFaltantes).toEqual([]);
    });
  });

  describe('registrarInicioLoop / finalizarLoop', () => {
    it('should register and retrieve loop start time', () => {
      const pedidoId = 'pedido-loop';
      const before = new Date();

      service.registrarInicioLoop(pedidoId);

      const startTime = service.getLoopStartTime(pedidoId);
      expect(startTime).toBeDefined();
      expect(startTime!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    });

    it('should not overwrite existing start time', () => {
      const pedidoId = 'pedido-no-overwrite';

      const first = service.registrarInicioLoop(pedidoId);
      const second = service.registrarInicioLoop(pedidoId);

      expect(first).toEqual(second);
    });

    it('should clear tracking on finalizarLoop', () => {
      const pedidoId = 'pedido-final';
      service.registrarInicioLoop(pedidoId);

      service.finalizarLoop(pedidoId);

      expect(service.getLoopStartTime(pedidoId)).toBeUndefined();
    });
  });

  // --- Helper functions ---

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
