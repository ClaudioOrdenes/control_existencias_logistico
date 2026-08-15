/**
 * Estado de una recepción en la Central de Esterilización.
 *
 * - RECIBIDA: Caja recién recibida de bodega, pendiente de verificación fotográfica
 * - EN_VERIFICACION: En proceso de comparación fotográfica vs registro de bodega
 * - VERIFICADA: Recepción conforme firmada, lista para esterilización
 * - EN_ESTERILIZACION: Proceso de esterilización en curso
 * - LISTA_ENTREGA: Esterilizada y lista para entregar a pabellón
 * - ENTREGADA: Entregada a pabellón con firma de salida
 */
export enum EstadoRecepcionEsterilizacion {
  RECIBIDA = 'RECIBIDA',
  EN_VERIFICACION = 'EN_VERIFICACION',
  VERIFICADA = 'VERIFICADA',
  EN_ESTERILIZACION = 'EN_ESTERILIZACION',
  LISTA_ENTREGA = 'LISTA_ENTREGA',
  ENTREGADA = 'ENTREGADA',
}

/**
 * Entidad RecepcionEsterilizacion.
 *
 * Representa la recepción de una caja quirúrgica en la Central de Esterilización
 * proveniente de Bodega, mediante la cola bodega-esterilizacion (evento CajaDespachadadEvent).
 *
 * Almacena la referencia al registro de salida de bodega para comparación posterior.
 *
 * Requirements: 5.1
 */
export class RecepcionEsterilizacion {
  /** ID único de la recepción */
  id!: string;

  /** ID de la caja quirúrgica recibida */
  cajaId!: string;

  /** ID del ciclo logístico al que pertenece */
  cicloId!: string;

  /** ID del registro de salida de bodega (referencia para comparación) */
  registroSalidaId!: string;

  /** ID del operador que despachó desde bodega */
  operadorDespachoId!: string;

  /** Número de items confirmados en el despacho */
  itemsConfirmados!: number;

  /** Hospital de destino */
  hospitalDestino!: string;

  /** Estado actual de la recepción */
  estado!: EstadoRecepcionEsterilizacion;

  /** Fecha de recepción */
  fechaRecepcion!: Date;

  /** Fecha de última actualización */
  fechaActualizacion!: Date;
}
