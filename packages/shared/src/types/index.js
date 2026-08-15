"use strict";
/**
 * Tipos y enums compartidos del sistema de trazabilidad de cajas quirúrgicas.
 * Basado en el proceso BPMN de 5 pools.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.GrupoTamano = exports.TipoContenedor = exports.TipoCaja = exports.FaseIdentificacion = exports.EstadoItem = exports.ClasificacionItem = exports.EstadoCiclo = exports.TipoFaltante = exports.Lateralidad = exports.TipoItem = exports.EstadoCaja = exports.PuntoControl = exports.RolUsuario = void 0;
/** Roles del sistema correspondientes a los pools BPMN */
var RolUsuario;
(function (RolUsuario) {
    RolUsuario["VENDEDOR"] = "VENDEDOR";
    RolUsuario["LOGISTICA"] = "LOGISTICA";
    RolUsuario["BODEGA"] = "BODEGA";
    RolUsuario["ESTERILIZACION"] = "ESTERILIZACION";
    RolUsuario["PABELLON"] = "PABELLON";
    RolUsuario["ADMIN"] = "ADMIN";
})(RolUsuario || (exports.RolUsuario = RolUsuario = {}));
/** Puntos de control en el flujo BPMN donde se registran firmas y fotos */
var PuntoControl;
(function (PuntoControl) {
    PuntoControl["BODEGA_SALIDA"] = "BODEGA_SALIDA";
    PuntoControl["ESTERILIZACION_RECEPCION"] = "ESTERILIZACION_RECEPCION";
    PuntoControl["ESTERILIZACION_SALIDA"] = "ESTERILIZACION_SALIDA";
    PuntoControl["PABELLON_RECEPCION"] = "PABELLON_RECEPCION";
    PuntoControl["PABELLON_POST_CIRUGIA"] = "PABELLON_POST_CIRUGIA";
    PuntoControl["ESTERILIZACION_RETORNO"] = "ESTERILIZACION_RETORNO";
    PuntoControl["BODEGA_RETORNO"] = "BODEGA_RETORNO";
})(PuntoControl || (exports.PuntoControl = PuntoControl = {}));
/** Estado de una caja quirúrgica en el ciclo logístico */
var EstadoCaja;
(function (EstadoCaja) {
    EstadoCaja["EN_BODEGA"] = "EN_BODEGA";
    EstadoCaja["RESERVADA"] = "RESERVADA";
    EstadoCaja["EN_PREPARACION"] = "EN_PREPARACION";
    EstadoCaja["EN_TRANSITO_HOSPITAL"] = "EN_TRANSITO_HOSPITAL";
    EstadoCaja["EN_ESTERILIZACION"] = "EN_ESTERILIZACION";
    EstadoCaja["EN_PABELLON"] = "EN_PABELLON";
    EstadoCaja["EN_RETORNO_ESTERILIZACION"] = "EN_RETORNO_ESTERILIZACION";
    EstadoCaja["EN_RETORNO_BODEGA"] = "EN_RETORNO_BODEGA";
})(EstadoCaja || (exports.EstadoCaja = EstadoCaja = {}));
/** Tipos de items quirúrgicos */
var TipoItem;
(function (TipoItem) {
    TipoItem["PLACA"] = "PLACA";
    TipoItem["TORNILLO"] = "TORNILLO";
    TipoItem["INSTRUMENTO"] = "INSTRUMENTO";
    TipoItem["IMPLANTE"] = "IMPLANTE";
    TipoItem["ACCESORIO"] = "ACCESORIO";
})(TipoItem || (exports.TipoItem = TipoItem = {}));
/** Lateralidad de un implante o placa */
var Lateralidad;
(function (Lateralidad) {
    Lateralidad["DERECHA"] = "DERECHA";
    Lateralidad["IZQUIERDA"] = "IZQUIERDA";
})(Lateralidad || (exports.Lateralidad = Lateralidad = {}));
/** Clasificación de items faltantes */
var TipoFaltante;
(function (TipoFaltante) {
    TipoFaltante["CONSUMIDO_JUSTIFICADO"] = "CONSUMIDO_JUSTIFICADO";
    TipoFaltante["PERDIDA"] = "PERDIDA";
})(TipoFaltante || (exports.TipoFaltante = TipoFaltante = {}));
/** Estado de un ciclo logístico */
var EstadoCiclo;
(function (EstadoCiclo) {
    EstadoCiclo["ACTIVO"] = "ACTIVO";
    EstadoCiclo["CERRADO_OK"] = "CERRADO_OK";
    EstadoCiclo["CERRADO_CON_DISCREPANCIA"] = "CERRADO_CON_DISCREPANCIA";
})(EstadoCiclo || (exports.EstadoCiclo = EstadoCiclo = {}));
/** Clasificación de items quirúrgicos por durabilidad */
var ClasificacionItem;
(function (ClasificacionItem) {
    ClasificacionItem["DESECHABLE"] = "DESECHABLE";
    ClasificacionItem["REUTILIZABLE"] = "REUTILIZABLE";
})(ClasificacionItem || (exports.ClasificacionItem = ClasificacionItem = {}));
/** Estado de un item quirúrgico individual */
var EstadoItem;
(function (EstadoItem) {
    EstadoItem["DISPONIBLE"] = "DISPONIBLE";
    EstadoItem["EN_CAJA"] = "EN_CAJA";
    EstadoItem["CONSUMIDO"] = "CONSUMIDO";
    EstadoItem["PERDIDO"] = "PERDIDO";
    EstadoItem["EN_INVESTIGACION"] = "EN_INVESTIGACION";
    EstadoItem["PENDIENTE_REPOSICION"] = "PENDIENTE_REPOSICION";
})(EstadoItem || (exports.EstadoItem = EstadoItem = {}));
/** Fases de identificación IA */
var FaseIdentificacion;
(function (FaseIdentificacion) {
    FaseIdentificacion["FASE_1_VISUAL"] = "FASE_1_VISUAL";
    FaseIdentificacion["FASE_2_CODIGOS"] = "FASE_2_CODIGOS";
})(FaseIdentificacion || (exports.FaseIdentificacion = FaseIdentificacion = {}));
/** Tipo de caja quirúrgica */
var TipoCaja;
(function (TipoCaja) {
    TipoCaja["INSTRUMENTAL"] = "INSTRUMENTAL";
    TipoCaja["IMPLANTES"] = "IMPLANTES";
    TipoCaja["MIXTA"] = "MIXTA";
})(TipoCaja || (exports.TipoCaja = TipoCaja = {}));
/** Tipo de contenedor en la jerarquía */
var TipoContenedor;
(function (TipoContenedor) {
    TipoContenedor["CASE"] = "CASE";
    TipoContenedor["TRAY"] = "TRAY";
    TipoContenedor["MODULE"] = "MODULE";
    TipoContenedor["CADDY"] = "CADDY";
})(TipoContenedor || (exports.TipoContenedor = TipoContenedor = {}));
/** Grupo de tamaño para clasificación de tornillos */
var GrupoTamano;
(function (GrupoTamano) {
    GrupoTamano["CORTO"] = "CORTO";
    GrupoTamano["MEDIO"] = "MEDIO";
    GrupoTamano["LARGO"] = "LARGO";
    GrupoTamano["EXTRA_LARGO"] = "EXTRA_LARGO";
})(GrupoTamano || (exports.GrupoTamano = GrupoTamano = {}));
//# sourceMappingURL=index.js.map