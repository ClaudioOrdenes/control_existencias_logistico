/**
 * DTOs para las opciones de disponibilidad del loop del BPMN.
 * Cuando una caja no está disponible, se presentan alternativas a Logística.
 *
 * Requirements: 3.4, 3.6
 */

/**
 * Opción: Esperar retorno de una caja en uso.
 */
export interface OpcionEsperarRetornoDto {
  /** Fecha estimada de retorno */
  eta: Date | null;
  /** Probabilidad estimada de que retorne a tiempo para la cirugía (0-1) */
  probabilidad: number;
  /** ID del ciclo logístico activo que contiene los items */
  cicloLogisticoId: string | null;
}

/**
 * Caja alternativa que podría completar los items faltantes.
 */
export interface CajaAlternativaDto {
  /** ID de la caja alternativa */
  cajaId: string;
  /** Código de la caja */
  codigo: string;
  /** Nombre de la caja */
  nombre: string;
  /** Items que puede aportar de los faltantes */
  itemsDisponibles: string[];
  /** Porcentaje de items faltantes que cubre */
  cobertura: number;
}

/**
 * Opción: Completar con items de otra caja.
 */
export interface OpcionCompletarConOtraDto {
  /** Cajas alternativas disponibles que tienen items compatibles */
  cajasAlternativas: CajaAlternativaDto[];
}

/**
 * Opción: Despachar la caja incompleta.
 */
export interface OpcionDespacharIncompletaDto {
  /** Indica si requiere aceptación previa del médico para despachar incompleta */
  requiereAceptacionMedica: boolean;
  /** Items faltantes que no estarán en la caja */
  itemsFaltantes: string[];
}

/**
 * Resultado completo de la evaluación de opciones cuando la caja no está disponible.
 */
export interface OpcionesDisponibilidadDto {
  /** ID del pedido */
  pedidoId: string;
  /** ID de la caja evaluada */
  cajaId: string;
  /** Si la caja está completa (si true, no se necesitan opciones) */
  cajaCompleta: boolean;
  /** Opción 1: Esperar retorno de items en tránsito */
  esperarRetorno: OpcionEsperarRetornoDto;
  /** Opción 2: Completar con items de otra caja */
  completarConOtra: OpcionCompletarConOtraDto;
  /** Opción 3: Despachar incompleta con aceptación médica */
  despacharIncompleta: OpcionDespacharIncompletaDto;
  /** Tiempo transcurrido desde que se inició la evaluación (ms) */
  tiempoTranscurridoMs: number;
  /** Indica si se ha superado el umbral de 24h y se generó alerta de escalamiento */
  escalamientoGenerado: boolean;
  /** Timestamp de inicio del loop de evaluación */
  loopIniciadoEn: Date;
}

/**
 * Alerta de escalamiento generada cuando el loop supera 24 horas.
 */
export interface AlertaEscalamientoDto {
  /** ID del pedido afectado */
  pedidoId: string;
  /** ID de la caja */
  cajaId: string;
  /** Horas transcurridas desde el inicio */
  horasTranscurridas: number;
  /** Motivo del escalamiento */
  motivo: string;
  /** Fecha de generación */
  generadaEn: Date;
}
