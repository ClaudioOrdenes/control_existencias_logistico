import { TipoCaja } from '@control-existencias/shared';

/**
 * DTO para los query params del endpoint GET /reservas/disponibilidad
 */
export class ConsultarDisponibilidadQueryDto {
  /** ID de la cirugía programada (opcional, para contexto futuro de predicción) */
  cirugiaId?: string;

  /** Filtro por tipo de caja: INSTRUMENTAL, IMPLANTES, MIXTA */
  tipoCaja?: TipoCaja;
}

/**
 * Información de un item faltante en la caja
 */
export interface ItemFaltanteDto {
  /** Código del fabricante del item maestro */
  codigoFabricante: string;
  /** Descripción del item */
  descripcion: string;
  /** Cantidad esperada según contenido maestro */
  cantidadEsperada: number;
  /** Cantidad actualmente presente en la caja */
  cantidadPresente: number;
  /** Cantidad faltante (esperada - presente) */
  cantidadFaltante: number;
}

/**
 * DTO de respuesta con la disponibilidad de una caja
 */
export interface DisponibilidadCajaDto {
  /** ID de la caja */
  cajaId: string;
  /** Nombre de la caja */
  nombre: string;
  /** Código de la caja */
  codigo: string;
  /** true si la caja está completa (sin items faltantes) */
  completa: boolean;
  /** Total de items esperados según contenido maestro */
  totalEsperado: number;
  /** Total de items actualmente presentes */
  totalPresente: number;
  /** Lista de items faltantes (vacía si está completa) */
  itemsFaltantes: ItemFaltanteDto[];
}
