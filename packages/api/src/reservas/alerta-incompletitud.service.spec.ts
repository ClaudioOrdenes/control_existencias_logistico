import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  AlertaIncompletitudService,
  ClasificacionCriticidad,
} from './alerta-incompletitud.service';
import {
  IPrediccionService,
  PREDICCION_SERVICE_TOKEN,
  ContextoPrediccion,
  ResultadoPrediccionItem,
} from './prediccion.service';

describe('AlertaIncompletitudService', () => {
  let service: AlertaIncompletitudService;
  let prediccionService: jest.Mocked<IPrediccionService>;

  const defaultUmbral = 0.7;
  const contexto: ContextoPrediccion = {
    cirugiaId: 'cirugia-001',
    medicoId: 'medico-001',
    tipoCirugia: 'osteosintesis',
  };

  beforeEach(async () => {
    prediccionService = {
      predecirProbabilidadUso: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlertaIncompletitudService,
        {
          provide: PREDICCION_SERVICE_TOKEN,
          useValue: prediccionService,
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: number) => {
              if (key === 'PREDICCION_UMBRAL_CRITICO') {
                return defaultUmbral;
              }
              return defaultValue;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AlertaIncompletitudService>(AlertaIncompletitudService);
  });

  describe('clasificarItems', () => {
    it('should classify item with probabilidad 0.8 as CRITICO (>= umbral 0.7)', () => {
      const predicciones: ResultadoPrediccionItem[] = [
        { itemId: 'item-001', probabilidad: 0.8 },
      ];

      const resultado = service.clasificarItems(predicciones);

      expect(resultado).toHaveLength(1);
      expect(resultado[0].itemId).toBe('item-001');
      expect(resultado[0].probabilidadUso).toBe(0.8);
      expect(resultado[0].clasificacion).toBe(ClasificacionCriticidad.CRITICO);
      expect(resultado[0].esCritico).toBe(true);
    });

    it('should classify item with probabilidad 0.4 as NO_PRIORITARIO (< umbral 0.7)', () => {
      const predicciones: ResultadoPrediccionItem[] = [
        { itemId: 'item-002', probabilidad: 0.4 },
      ];

      const resultado = service.clasificarItems(predicciones);

      expect(resultado).toHaveLength(1);
      expect(resultado[0].itemId).toBe('item-002');
      expect(resultado[0].probabilidadUso).toBe(0.4);
      expect(resultado[0].clasificacion).toBe(ClasificacionCriticidad.NO_PRIORITARIO);
      expect(resultado[0].esCritico).toBe(false);
    });

    it('should classify item exactly at umbral (0.7) as CRITICO', () => {
      const predicciones: ResultadoPrediccionItem[] = [
        { itemId: 'item-003', probabilidad: 0.7 },
      ];

      const resultado = service.clasificarItems(predicciones);

      expect(resultado[0].clasificacion).toBe(ClasificacionCriticidad.CRITICO);
      expect(resultado[0].esCritico).toBe(true);
    });

    it('should classify item just below umbral (0.69) as NO_PRIORITARIO', () => {
      const predicciones: ResultadoPrediccionItem[] = [
        { itemId: 'item-004', probabilidad: 0.69 },
      ];

      const resultado = service.clasificarItems(predicciones);

      expect(resultado[0].clasificacion).toBe(ClasificacionCriticidad.NO_PRIORITARIO);
      expect(resultado[0].esCritico).toBe(false);
    });

    it('should classify multiple items correctly with mixed probabilities', () => {
      const predicciones: ResultadoPrediccionItem[] = [
        { itemId: 'item-a', probabilidad: 0.9 },
        { itemId: 'item-b', probabilidad: 0.3 },
        { itemId: 'item-c', probabilidad: 0.75 },
        { itemId: 'item-d', probabilidad: 0.5 },
      ];

      const resultado = service.clasificarItems(predicciones);

      expect(resultado[0].esCritico).toBe(true);  // 0.9 >= 0.7
      expect(resultado[1].esCritico).toBe(false); // 0.3 < 0.7
      expect(resultado[2].esCritico).toBe(true);  // 0.75 >= 0.7
      expect(resultado[3].esCritico).toBe(false); // 0.5 < 0.7
    });

    it('should handle empty list of predicciones', () => {
      const resultado = service.clasificarItems([]);
      expect(resultado).toHaveLength(0);
    });
  });

  describe('generarAlerta', () => {
    it('should generate alert with esCritico=true when at least one item is critical', async () => {
      prediccionService.predecirProbabilidadUso.mockResolvedValue([
        { itemId: 'item-001', probabilidad: 0.85 },
        { itemId: 'item-002', probabilidad: 0.3 },
      ]);

      const alerta = await service.generarAlerta(
        'caja-001',
        ['item-001', 'item-002'],
        contexto,
      );

      expect(alerta.cajaId).toBe('caja-001');
      expect(alerta.esCritico).toBe(true);
      expect(alerta.itemsFaltantes).toHaveLength(2);
      expect(alerta.umbralAplicado).toBe(defaultUmbral);
      expect(alerta.contexto).toEqual(contexto);
      expect(alerta.generadaEn).toBeInstanceOf(Date);
    });

    it('should generate alert with esCritico=false when no items are critical', async () => {
      prediccionService.predecirProbabilidadUso.mockResolvedValue([
        { itemId: 'item-001', probabilidad: 0.4 },
        { itemId: 'item-002', probabilidad: 0.2 },
      ]);

      const alerta = await service.generarAlerta(
        'caja-002',
        ['item-001', 'item-002'],
        contexto,
      );

      expect(alerta.esCritico).toBe(false);
      expect(alerta.itemsFaltantes.every((i) => !i.esCritico)).toBe(true);
    });

    it('should call prediccion service with correct items and contexto', async () => {
      prediccionService.predecirProbabilidadUso.mockResolvedValue([
        { itemId: 'item-x', probabilidad: 0.5 },
      ]);

      await service.generarAlerta('caja-003', ['item-x'], contexto);

      expect(prediccionService.predecirProbabilidadUso).toHaveBeenCalledWith(
        ['item-x'],
        contexto,
      );
    });

    it('should include recomendacion when all items are critical', async () => {
      prediccionService.predecirProbabilidadUso.mockResolvedValue([
        { itemId: 'item-001', probabilidad: 0.9 },
        { itemId: 'item-002', probabilidad: 0.8 },
      ]);

      const alerta = await service.generarAlerta(
        'caja-004',
        ['item-001', 'item-002'],
        contexto,
      );

      expect(alerta.recomendacion).toContain('ALERTA');
      expect(alerta.recomendacion).toContain('reposición urgente');
    });

    it('should include recomendacion for acceptable risk when no items critical', async () => {
      prediccionService.predecirProbabilidadUso.mockResolvedValue([
        { itemId: 'item-001', probabilidad: 0.3 },
      ]);

      const alerta = await service.generarAlerta(
        'caja-005',
        ['item-001'],
        contexto,
      );

      expect(alerta.recomendacion).toContain('riesgo aceptable');
    });

    it('should include mixed recomendacion when some items are critical', async () => {
      prediccionService.predecirProbabilidadUso.mockResolvedValue([
        { itemId: 'item-001', probabilidad: 0.9 },
        { itemId: 'item-002', probabilidad: 0.3 },
      ]);

      const alerta = await service.generarAlerta(
        'caja-006',
        ['item-001', 'item-002'],
        contexto,
      );

      expect(alerta.recomendacion).toContain('ALERTA');
      expect(alerta.recomendacion).toContain('1 item(s) crítico(s)');
      expect(alerta.recomendacion).toContain('1 item(s) no prioritario(s)');
    });
  });

  describe('getUmbralCritico', () => {
    it('should return the configured umbral value', () => {
      expect(service.getUmbralCritico()).toBe(0.7);
    });
  });
});

describe('AlertaIncompletitudService with custom umbral', () => {
  let service: AlertaIncompletitudService;
  let prediccionService: jest.Mocked<IPrediccionService>;

  const customUmbral = 0.5;

  beforeEach(async () => {
    prediccionService = {
      predecirProbabilidadUso: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlertaIncompletitudService,
        {
          provide: PREDICCION_SERVICE_TOKEN,
          useValue: prediccionService,
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: number) => {
              if (key === 'PREDICCION_UMBRAL_CRITICO') {
                return customUmbral;
              }
              return defaultValue;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AlertaIncompletitudService>(AlertaIncompletitudService);
  });

  it('should use custom umbral 0.5 for classification', () => {
    const predicciones: ResultadoPrediccionItem[] = [
      { itemId: 'item-001', probabilidad: 0.6 }, // >= 0.5 → CRITICO
      { itemId: 'item-002', probabilidad: 0.4 }, // < 0.5 → NO_PRIORITARIO
    ];

    const resultado = service.clasificarItems(predicciones);

    expect(resultado[0].esCritico).toBe(true);
    expect(resultado[0].clasificacion).toBe(ClasificacionCriticidad.CRITICO);
    expect(resultado[1].esCritico).toBe(false);
    expect(resultado[1].clasificacion).toBe(ClasificacionCriticidad.NO_PRIORITARIO);
  });

  it('should return custom umbral value', () => {
    expect(service.getUmbralCritico()).toBe(0.5);
  });
});
