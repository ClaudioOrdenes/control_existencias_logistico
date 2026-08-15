/**
 * DTOs para la evaluación de inventario del módulo de Logística.
 * Requirements: 3.2
 */

/**
 * Item disponible actualmente en la caja (estado EN_CAJA).
 */
export interface ItemDisponibleDto {
  itemId: string;
  codigo: string;
  nombre: string;
  tipo: string;
  medida: string | null;
  lateralidad: string | null;
}

/**
 * Item que está en tránsito (en un ciclo logístico activo que retornará).
 */
export interface ItemEnTransitoDto {
  itemId: string;
  codigo: string;
  nombre: string;
  tipo: string;
  cicloLogisticoId: string;
  fechaInicioCiclo: Date;
  etaRetorno: Date | null;
}

/**
 * Resultado completo de la evaluación de inventario de una caja.
 * Determina si la caja está completa y disponible para despacho.
 */
export interface ResultadoEvaluacionDto {
  cajaId: string;
  /** Si la caja tiene todos los items del contenido maestro presentes y disponibles */
  completaDisponible: boolean;
  /** Items actualmente en la caja (estado EN_CAJA) */
  itemsDisponibles: ItemDisponibleDto[];
  /** Items en ciclos logísticos activos que eventualmente retornarán */
  itemsEnTransito: ItemEnTransitoDto[];
  /** Fecha estimada hasta que la caja esté completa (null si ya está completa) */
  etaCompletitud: Date | null;
  /** Cantidad total de items esperados según contenido maestro */
  totalEsperado: number;
  /** Cantidad de items actualmente disponibles */
  totalDisponibles: number;
  /** Cantidad de items en tránsito */
  totalEnTransito: number;
}
