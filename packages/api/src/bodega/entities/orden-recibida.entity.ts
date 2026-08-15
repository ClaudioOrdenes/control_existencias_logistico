/**
 * Estado de una orden recibida en Bodega.
 */
export enum EstadoOrdenRecibida {
  PENDIENTE = 'PENDIENTE',
  EN_PREPARACION = 'EN_PREPARACION',
  DESPACHADA = 'DESPACHADA',
}

/**
 * Entidad OrdenRecibida.
 *
 * Representa una orden de despacho recibida por Bodega desde Logística.
 * Almacena los datos del evento OrdenDespachoEvent para tracking interno.
 *
 * Requirements: 4.1
 */
export class OrdenRecibida {
  /** ID único del registro en bodega */
  id!: string;

  /** ID de la orden de despacho original (de Logística) */
  ordenId!: string;

  /** ID de la caja quirúrgica a preparar */
  cajaId!: string;

  /** ID de la bodega de origen */
  bodegaOrigen!: string;

  /** ID del hospital de destino */
  hospitalDestino!: string;

  /** Prioridad de la orden */
  prioridad!: 'normal' | 'urgente';

  /** Estado actual de la orden en bodega */
  estado!: EstadoOrdenRecibida;

  /** ID del ciclo logístico asociado */
  cicloLogisticoId!: string;

  /** Fecha de recepción de la orden */
  fechaRecepcion!: Date;

  /** Fecha de última actualización */
  fechaActualizacion!: Date;
}
