import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ContextoPrediccion,
  IPrediccionService,
  PREDICCION_SERVICE_TOKEN,
  ResultadoPrediccionItem,
} from './prediccion.service';

/**
 * Clasificación de criticidad de un item faltante.
 * Determinada comparando la probabilidad de uso contra el umbral configurable.
 *
 * Requirements: 10.3, 10.4
 */
export enum ClasificacionCriticidad {
  CRITICO = 'CRITICO',
  NO_PRIORITARIO = 'NO_PRIORITARIO',
}

/**
 * Item faltante clasificado con su probabilidad de uso y criticidad.
 */
export interface ItemFaltanteClasificado {
  itemId: string;
  probabilidadUso: number;
  clasificacion: ClasificacionCriticidad;
  esCritico: boolean;
}

/**
 * Alerta de incompletitud generada cuando una caja quirúrgica
 * no contiene todos los items del contenido maestro.
 *
 * Requirements: 1.2, 1.3, 10.3, 10.4
 */
export interface AlertaIncompletitud {
  cajaId: string;
  itemsFaltantes: ItemFaltanteClasificado[];
  esCritico: boolean; // true si al menos un item es crítico
  umbralAplicado: number;
  recomendacion: string;
  contexto: ContextoPrediccion;
  generadaEn: Date;
}

/**
 * Servicio de generación de alertas de incompletitud con predicción IA.
 *
 * Cuando una caja quirúrgica está incompleta, este servicio:
 * 1. Recibe la lista de items faltantes y el contexto de la cirugía
 * 2. Llama al servicio de predicción para estimar la probabilidad de uso
 * 3. Aplica un umbral configurable (default 0.7) para clasificar cada item
 * 4. Genera una alerta con la clasificación y recomendación
 *
 * Requirements: 1.2, 1.3, 10.3, 10.4
 */
@Injectable()
export class AlertaIncompletitudService {
  private readonly umbralCritico: number;

  constructor(
    @Inject(PREDICCION_SERVICE_TOKEN)
    private readonly prediccionService: IPrediccionService,
    private readonly configService: ConfigService,
  ) {
    this.umbralCritico = this.configService.get<number>(
      'PREDICCION_UMBRAL_CRITICO',
      0.7,
    );
  }

  /**
   * Genera una alerta de incompletitud para una caja con items faltantes.
   *
   * @param cajaId ID de la caja quirúrgica incompleta
   * @param itemsFaltantesIds IDs de los items faltantes
   * @param contexto Datos de la cirugía programada para la predicción
   * @returns Alerta con items clasificados y recomendación
   */
  async generarAlerta(
    cajaId: string,
    itemsFaltantesIds: string[],
    contexto: ContextoPrediccion,
  ): Promise<AlertaIncompletitud> {
    // Obtener predicciones del servicio de predicción IA
    const predicciones = await this.prediccionService.predecirProbabilidadUso(
      itemsFaltantesIds,
      contexto,
    );

    // Clasificar cada item según el umbral
    const itemsClasificados = this.clasificarItems(predicciones);

    // Determinar si la alerta es crítica (al menos un item crítico)
    const esCritico = itemsClasificados.some((item) => item.esCritico);

    // Generar recomendación basada en la clasificación
    const recomendacion = this.generarRecomendacion(itemsClasificados, esCritico);

    return {
      cajaId,
      itemsFaltantes: itemsClasificados,
      esCritico,
      umbralAplicado: this.umbralCritico,
      recomendacion,
      contexto,
      generadaEn: new Date(),
    };
  }

  /**
   * Clasifica items faltantes como críticos o no prioritarios
   * según la probabilidad de uso respecto al umbral configurable.
   *
   * Regla: probabilidad >= umbral → CRITICO, caso contrario → NO_PRIORITARIO
   *
   * @param predicciones Resultados de la predicción IA por item
   * @returns Items clasificados con su criticidad
   */
  clasificarItems(
    predicciones: ResultadoPrediccionItem[],
  ): ItemFaltanteClasificado[] {
    return predicciones.map((prediccion) => {
      const esCritico = prediccion.probabilidad >= this.umbralCritico;

      return {
        itemId: prediccion.itemId,
        probabilidadUso: prediccion.probabilidad,
        clasificacion: esCritico
          ? ClasificacionCriticidad.CRITICO
          : ClasificacionCriticidad.NO_PRIORITARIO,
        esCritico,
      };
    });
  }

  /**
   * Genera una recomendación textual basada en la clasificación de items.
   */
  private generarRecomendacion(
    items: ItemFaltanteClasificado[],
    esCritico: boolean,
  ): string {
    const criticos = items.filter((i) => i.esCritico);
    const noPrioritarios = items.filter((i) => !i.esCritico);

    if (!esCritico) {
      return `La caja puede despacharse con riesgo aceptable. ${noPrioritarios.length} item(s) faltante(s) tienen baja probabilidad de uso.`;
    }

    if (noPrioritarios.length === 0) {
      return `ALERTA: Todos los ${criticos.length} item(s) faltante(s) son críticos. Se recomienda reposición urgente antes del despacho.`;
    }

    return `ALERTA: ${criticos.length} item(s) crítico(s) con alta probabilidad de uso. ${noPrioritarios.length} item(s) no prioritario(s). Se recomienda reponer los items críticos.`;
  }

  /**
   * Obtiene el umbral de criticidad configurado.
   */
  getUmbralCritico(): number {
    return this.umbralCritico;
  }
}
