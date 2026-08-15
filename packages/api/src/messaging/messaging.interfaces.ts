/**
 * Typed interfaces for messaging events between BPMN pools.
 */

export interface MessageEnvelope<T = unknown> {
  /** Unique message ID */
  messageId: string;
  /** ISO timestamp of when message was created */
  timestamp: string;
  /** Source pool that generated the message */
  source: PoolName;
  /** Event type identifier */
  eventType: string;
  /** Message payload */
  payload: T;
  /** Retry attempt count (0 = first attempt) */
  retryCount: number;
  /** Correlation ID for tracing across pools */
  correlationId: string;
}

export type PoolName =
  | 'vendedor'
  | 'logistica'
  | 'bodega'
  | 'esterilizacion'
  | 'pabellon';

/** Event: Reserva confirmada por vendedor → Logística */
export interface ReservaConfirmadaEvent {
  reservaId: string;
  cajaId: string;
  cirugiaId: string;
  hospitalDestino: string;
  vendedorId: string;
  fechaCirugia: string;
}

/** Event: Solicitud de reposición urgente → Logística */
export interface ReposicionUrgenteEvent {
  cajaId: string;
  cirugiaId: string;
  itemsFaltantes: Array<{
    itemId: string;
    nombre: string;
    criticidad: 'critico' | 'no-prioritario';
  }>;
  fechaLimite: string;
}

/** Event: Orden de despacho Logística → Bodega */
export interface OrdenDespachoEvent {
  ordenId: string;
  cajaId: string;
  bodegaOrigen: string;
  hospitalDestino: string;
  prioridad: 'normal' | 'urgente';
}

/** Event: Caja despachada Bodega → Esterilización */
export interface CajaDespachadadEvent {
  cajaId: string;
  cicloId: string;
  registroSalidaId: string;
  operadorId: string;
  itemsConfirmados: number;
  hospitalDestino: string;
}

/** Event: Caja entregada Esterilización → Pabellón */
export interface CajaEntregadaEvent {
  cajaId: string;
  cicloId: string;
  registroEsterilizacionId: string;
  operadorId: string;
  esterilizada: boolean;
}

/** Event: Caja retorno Esterilización → Bodega */
export interface CajaRetornoEvent {
  cajaId: string;
  cicloId: string;
  consumoReportado: Array<{
    itemId: string;
    codigo: string;
    lateralidad: 'DERECHA' | 'IZQUIERDA' | null;
    cantidad: number;
  }>;
  clasificacionFaltantes: Array<{
    itemId: string;
    tipo: 'CONSUMIDO_JUSTIFICADO' | 'PERDIDA';
  }>;
  operadorId: string;
}

/** Handler type for message subscriptions */
export type MessageHandler<T = unknown> = (
  message: MessageEnvelope<T>,
) => Promise<void>;

/** Options for publishing a message */
export interface PublishOptions {
  /** Custom routing key (overrides default) */
  routingKey?: string;
  /** Correlation ID for tracing */
  correlationId?: string;
  /** Message priority (0-9) */
  priority?: number;
  /** Message expiration in ms */
  expiration?: number;
}
