/**
 * Tipos y enums compartidos del sistema de trazabilidad de cajas quirúrgicas.
 * Basado en el proceso BPMN de 5 pools.
 */

/** Identificador único universal */
export type UUID = string;

/** Roles del sistema correspondientes a los pools BPMN */
export enum RolUsuario {
  VENDEDOR = 'VENDEDOR',
  LOGISTICA = 'LOGISTICA',
  BODEGA = 'BODEGA',
  ESTERILIZACION = 'ESTERILIZACION',
  PABELLON = 'PABELLON',
  ADMIN = 'ADMIN',
}

/** Puntos de control en el flujo BPMN donde se registran firmas y fotos */
export enum PuntoControl {
  BODEGA_SALIDA = 'BODEGA_SALIDA',
  ESTERILIZACION_RECEPCION = 'ESTERILIZACION_RECEPCION',
  ESTERILIZACION_SALIDA = 'ESTERILIZACION_SALIDA',
  PABELLON_RECEPCION = 'PABELLON_RECEPCION',
  PABELLON_POST_CIRUGIA = 'PABELLON_POST_CIRUGIA',
  ESTERILIZACION_RETORNO = 'ESTERILIZACION_RETORNO',
  BODEGA_RETORNO = 'BODEGA_RETORNO',
}

/** Estado de una caja quirúrgica en el ciclo logístico */
export enum EstadoCaja {
  EN_BODEGA = 'EN_BODEGA',
  RESERVADA = 'RESERVADA',
  EN_PREPARACION = 'EN_PREPARACION',
  EN_TRANSITO_HOSPITAL = 'EN_TRANSITO_HOSPITAL',
  EN_ESTERILIZACION = 'EN_ESTERILIZACION',
  EN_PABELLON = 'EN_PABELLON',
  EN_RETORNO_ESTERILIZACION = 'EN_RETORNO_ESTERILIZACION',
  EN_RETORNO_BODEGA = 'EN_RETORNO_BODEGA',
}

/** Tipos de items quirúrgicos */
export enum TipoItem {
  PLACA = 'PLACA',
  TORNILLO = 'TORNILLO',
  INSTRUMENTO = 'INSTRUMENTO',
  IMPLANTE = 'IMPLANTE',
  ACCESORIO = 'ACCESORIO',
}

/** Lateralidad de un implante o placa */
export enum Lateralidad {
  DERECHA = 'DERECHA',
  IZQUIERDA = 'IZQUIERDA',
}

/** Clasificación de items faltantes */
export enum TipoFaltante {
  CONSUMIDO_JUSTIFICADO = 'CONSUMIDO_JUSTIFICADO',
  PERDIDA = 'PERDIDA',
}

/** Estado de un ciclo logístico */
export enum EstadoCiclo {
  ACTIVO = 'ACTIVO',
  CERRADO_OK = 'CERRADO_OK',
  CERRADO_CON_DISCREPANCIA = 'CERRADO_CON_DISCREPANCIA',
}

/** Clasificación de items quirúrgicos por durabilidad */
export enum ClasificacionItem {
  DESECHABLE = 'DESECHABLE',
  REUTILIZABLE = 'REUTILIZABLE',
}

/** Estado de un item quirúrgico individual */
export enum EstadoItem {
  DISPONIBLE = 'DISPONIBLE',
  EN_CAJA = 'EN_CAJA',
  CONSUMIDO = 'CONSUMIDO',
  PERDIDO = 'PERDIDO',
  EN_INVESTIGACION = 'EN_INVESTIGACION',
  PENDIENTE_REPOSICION = 'PENDIENTE_REPOSICION',
}

/** Fases de identificación IA */
export enum FaseIdentificacion {
  FASE_1_VISUAL = 'FASE_1_VISUAL',
  FASE_2_CODIGOS = 'FASE_2_CODIGOS',
}

/** Tipo de caja quirúrgica */
export enum TipoCaja {
  INSTRUMENTAL = 'INSTRUMENTAL',
  IMPLANTES = 'IMPLANTES',
  MIXTA = 'MIXTA',
}

/** Tipo de contenedor en la jerarquía */
export enum TipoContenedor {
  CASE = 'CASE',
  TRAY = 'TRAY',
  MODULE = 'MODULE',
  CADDY = 'CADDY',
}

/** Grupo de tamaño para clasificación de tornillos */
export enum GrupoTamano {
  CORTO = 'CORTO',
  MEDIO = 'MEDIO',
  LARGO = 'LARGO',
  EXTRA_LARGO = 'EXTRA_LARGO',
}
