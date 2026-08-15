import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Contexto de la predicción: datos relevantes para estimar
 * la probabilidad de uso de un item en una cirugía programada.
 */
export interface ContextoPrediccion {
  cirugiaId: string;
  medicoId: string;
  tipoCirugia: string;
}

/**
 * Resultado de la predicción para un item individual.
 */
export interface ResultadoPrediccionItem {
  itemId: string;
  probabilidad: number; // 0.0 - 1.0
}

/**
 * Interfaz del servicio de predicción IA.
 * Define el contrato para predecir la probabilidad de uso
 * de items faltantes en una cirugía programada.
 *
 * Requirements: 10.1, 10.2
 */
export interface IPrediccionService {
  /**
   * Predice la probabilidad de uso para cada item faltante
   * basándose en datos históricos y contexto clínico.
   *
   * @param items IDs de los items faltantes a evaluar
   * @param contexto Datos de la cirugía programada
   * @returns Probabilidad de uso por cada item (0.0 a 1.0)
   */
  predecirProbabilidadUso(
    items: string[],
    contexto: ContextoPrediccion,
  ): Promise<ResultadoPrediccionItem[]>;
}

/**
 * Token de inyección para el servicio de predicción.
 */
export const PREDICCION_SERVICE_TOKEN = 'PREDICCION_SERVICE';

/**
 * Implementación stub del servicio de predicción.
 * Retorna probabilidades simuladas para desarrollo y testing.
 * En producción será reemplazado por el modelo ML real (Requirement 10.1).
 *
 * Requirements: 10.1, 10.2
 */
@Injectable()
export class PrediccionServiceStub implements IPrediccionService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Stub: genera probabilidades pseudo-aleatorias basadas en un seed
   * derivado del contexto para reproducibilidad en desarrollo.
   */
  async predecirProbabilidadUso(
    items: string[],
    contexto: ContextoPrediccion,
  ): Promise<ResultadoPrediccionItem[]> {
    return items.map((itemId) => {
      // Genera una probabilidad pseudo-aleatoria basada en el hash del itemId + contexto
      const seed = this.simpleHash(`${itemId}-${contexto.tipoCirugia}-${contexto.medicoId}`);
      const probabilidad = (seed % 100) / 100;

      return {
        itemId,
        probabilidad: Math.round(probabilidad * 100) / 100,
      };
    });
  }

  /**
   * Hash simple para generar valores pseudo-aleatorios reproducibles.
   */
  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash);
  }
}
