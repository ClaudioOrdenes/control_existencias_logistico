/**
 * Estado de un pedido de logística en el flujo BPMN del Pool Logística.
 *
 * - RECIBIDO: Pedido recién llegado de la cola del vendedor
 * - EN_EVALUACION: Logística está evaluando inventario y completitud
 * - DESPACHADO: Orden de despacho generada y enviada a bodega
 */
export enum EstadoPedidoLogistica {
  RECIBIDO = 'RECIBIDO',
  EN_EVALUACION = 'EN_EVALUACION',
  DESPACHADO = 'DESPACHADO',
}

/**
 * Entidad PedidoLogistica.
 *
 * Representa un pedido recibido por el pool de Logística desde el Vendedor
 * mediante la cola vendedor-logistica (evento ReservaConfirmadaEvent).
 * Contiene los datos de cirugía, hospital destino y caja solicitada.
 *
 * Requirements: 3.1
 */
export class PedidoLogistica {
  /** ID único del pedido */
  id!: string;

  /** ID de la reserva que originó este pedido */
  reservaId!: string;

  /** ID de la caja quirúrgica solicitada */
  cajaId!: string;

  /** ID de la cirugía programada */
  cirugiaId!: string;

  /** ID del hospital de destino */
  hospitalDestino!: string;

  /** ID del vendedor que confirmó la reserva */
  vendedorId!: string;

  /** Fecha programada de la cirugía (ISO string) */
  fechaCirugia!: string;

  /** Estado actual del pedido */
  estado!: EstadoPedidoLogistica;

  /** Fecha de recepción del pedido */
  fechaRecepcion!: Date;

  /** Fecha de última actualización */
  fechaActualizacion!: Date;
}
