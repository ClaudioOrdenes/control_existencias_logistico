/**
 * Puntos de control BPMN donde se capturan registros fotográficos.
 * Cada punto de control corresponde a un prefijo en el bucket S3.
 */
export enum PuntoControl {
  BODEGA_SALIDA = 'BODEGA_SALIDA',
  ESTERILIZACION_RECEPCION = 'ESTERILIZACION_RECEPCION',
  ESTERILIZACION_SALIDA = 'ESTERILIZACION_SALIDA',
  PABELLON_RECEPCION = 'PABELLON_RECEPCION',
  PABELLON_POST_CIRUGIA = 'PABELLON_POST_CIRUGIA',
  ESTERILIZACION_RETORNO = 'ESTERILIZACION_RETORNO',
  BODEGA_RETORNO = 'BODEGA_RETORNO',
}

/** Default presigned URL expiration for uploads (15 minutes) */
export const PRESIGNED_UPLOAD_EXPIRATION_SECONDS = 15 * 60;

/** Default presigned URL expiration for downloads (60 minutes) */
export const PRESIGNED_DOWNLOAD_EXPIRATION_SECONDS = 60 * 60;
