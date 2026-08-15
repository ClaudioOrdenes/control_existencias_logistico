/**
 * Estado de una recepción en Pabellón quirúrgico.
 *
 * - RECIBIDA: Caja recién recibida de esterilización, pendiente de verificación fotográfica
 * - EN_VERIFICACION: En proceso de comparación fotográfica vs registro de esterilización
 * - VERIFICADA: Recepción conforme firmada, lista para cirugía
 * - EN_CIRUGIA: Cirugía en curso, implantes en uso
 * - POST_CIRUGIA: Cirugía finalizada, registro de consumo completado
 * - DEVUELTA: Caja devuelta a esterilización con firma post-cirugía
 */
export enum EstadoRecepcionPabellon {
  RECIBIDA = 'RECIBIDA',
  EN_VERIFICACION = 'EN_VERIFICACION',
  VERIFICADA = 'VERIFICADA',
  EN_CIRUGIA = 'EN_CIRUGIA',
  POST_CIRUGIA = 'POST_CIRUGIA',
  DEVUELTA = 'DEVUELTA',
}

/**
 * Entidad RecepcionPabellon.
 *
 * Representa la recepción de una caja quirúrgica esterilizada en el Pabellón
 * proveniente de la Central de Esterilización, mediante la cola
 * esterilizacion-pabellon (evento CajaEntregadaEvent).
 *
 * Almacena la referencia al registro de esterilización para comparación posterior.
 *
 * Requirements: 6.1
 */
export class RecepcionPabellon {
  /** ID único de la recepción */
  id!: string;

  /** ID de la caja quirúrgica recibida */
  cajaId!: string;

  /** ID del ciclo logístico al que pertenece */
  cicloId!: string;

  /** ID del registro de esterilización (referencia para comparación) */
  registroEsterilizacionId!: string;

  /** ID del operador de esterilización que entregó la caja */
  operadorEntregaId!: string;

  /** Indica si la caja fue esterilizada correctamente */
  esterilizada!: boolean;

  /** Estado actual de la recepción */
  estado!: EstadoRecepcionPabellon;

  /** Fecha de recepción */
  fechaRecepcion!: Date;

  /** Fecha de última actualización */
  fechaActualizacion!: Date;
}
