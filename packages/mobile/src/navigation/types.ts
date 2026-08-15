/**
 * Tipos de navegación para la app de trazabilidad de cajas quirúrgicas.
 * Las pantallas se organizan por pool del proceso BPMN.
 */

export type RootStackParamList = {
  // Autenticación
  Login: undefined;

  // Pantalla principal (según rol)
  Home: undefined;

  // Pool Vendedor
  DisponibilidadCajas: { cirugiaId?: string };
  DetalleReserva: { reservaId: string };
  NotificarMedico: { reservaId: string };

  // Pool Bodega
  OrdenesDespacho: undefined;
  CapturarFoto: { cajaId: string; puntoControl: string };
  ResultadoIA: { sesionId: string; cajaId: string };
  FirmaDigital: { cajaId: string; tipo: string };

  // Pool Esterilización
  RecepcionEsterilizacion: { cajaId: string };
  RevisionManual: { cajaId: string; discrepanciaId: string };

  // Pool Pabellón
  RecepcionPabellon: { cajaId: string };
  RegistroConsumo: { cajaId: string; cirugiaId: string };

  // Compartidas
  Historial: undefined;
  Notificaciones: undefined;
  CadenaCustodia: { cicloId: string };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
