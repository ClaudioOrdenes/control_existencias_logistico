import { PrioridadOrden } from '../../entities/orden-despacho.entity';

/**
 * DTO para crear una orden de despacho desde el pool de Logística.
 *
 * Requirements: 3.3, 3.5
 */
export interface CrearOrdenDespachoDto {
  /** ID de la reserva que origina la orden */
  reservaId: string;

  /** ID de la caja quirúrgica a despachar */
  cajaId: string;

  /** ID de la bodega de origen */
  bodegaOrigenId: string;

  /** ID del hospital de destino */
  hospitalDestinoId: string;

  /** Prioridad de la orden (NORMAL o URGENTE) */
  prioridad: PrioridadOrden;

  /** Tiempo estimado de llegada al hospital (ISO 8601 string) */
  eta: string;
}
