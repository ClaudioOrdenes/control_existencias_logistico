/**
 * RabbitMQ exchange and queue configuration for BPMN message flows between pools.
 *
 * Exchanges (topic type):
 * - vendedor-logistica: Reserva confirmada → pedido
 * - logistica-bodega: Orden de despacho
 * - bodega-esterilizacion: Caja despachada
 * - esterilizacion-pabellon: Caja entregada
 * - esterilizacion-bodega: Retorno de caja
 */

export const MESSAGING_CONFIG = {
  /** Environment variable key for RabbitMQ connection URL */
  ENV_URL: 'RABBITMQ_URL',
  ENV_HOST: 'RABBITMQ_HOST',
  ENV_PORT: 'RABBITMQ_PORT',
  ENV_USER: 'RABBITMQ_USER',
  ENV_PASSWORD: 'RABBITMQ_PASSWORD',
  ENV_VHOST: 'RABBITMQ_VHOST',
} as const;

export const EXCHANGES = {
  VENDEDOR_LOGISTICA: 'vendedor-logistica',
  LOGISTICA_BODEGA: 'logistica-bodega',
  BODEGA_ESTERILIZACION: 'bodega-esterilizacion',
  ESTERILIZACION_PABELLON: 'esterilizacion-pabellon',
  ESTERILIZACION_BODEGA: 'esterilizacion-bodega',
} as const;

/** Dead letter exchange for failed messages */
export const DLX_EXCHANGE = 'dlx.main';

/** Dead letter queue suffix */
export const DLQ_SUFFIX = '.dlq';

/** Retry delay in ms (exponential backoff base) */
export const RETRY_DELAY_MS = 5000;

/** Maximum retry attempts before moving to DLQ permanently */
export const MAX_RETRIES = 3;

/**
 * Queue definitions bound to each exchange.
 * Each queue uses a routing key pattern for topic-based routing.
 */
export const QUEUES = {
  // vendedor-logistica exchange
  RESERVA_CONFIRMADA: {
    name: 'vendedor-logistica.reserva-confirmada',
    exchange: EXCHANGES.VENDEDOR_LOGISTICA,
    routingKey: 'reserva.confirmada',
  },
  REPOSICION_URGENTE: {
    name: 'vendedor-logistica.reposicion-urgente',
    exchange: EXCHANGES.VENDEDOR_LOGISTICA,
    routingKey: 'reposicion.urgente',
  },

  // logistica-bodega exchange
  ORDEN_DESPACHO: {
    name: 'logistica-bodega.orden-despacho',
    exchange: EXCHANGES.LOGISTICA_BODEGA,
    routingKey: 'orden.despacho',
  },

  // bodega-esterilizacion exchange
  CAJA_DESPACHADA: {
    name: 'bodega-esterilizacion.caja-despachada',
    exchange: EXCHANGES.BODEGA_ESTERILIZACION,
    routingKey: 'caja.despachada',
  },

  // esterilizacion-pabellon exchange
  CAJA_ENTREGADA: {
    name: 'esterilizacion-pabellon.caja-entregada',
    exchange: EXCHANGES.ESTERILIZACION_PABELLON,
    routingKey: 'caja.entregada',
  },

  // esterilizacion-bodega exchange (retorno)
  CAJA_RETORNO: {
    name: 'esterilizacion-bodega.caja-retorno',
    exchange: EXCHANGES.ESTERILIZACION_BODEGA,
    routingKey: 'caja.retorno',
  },
} as const;

export type ExchangeName = (typeof EXCHANGES)[keyof typeof EXCHANGES];
export type QueueConfig = (typeof QUEUES)[keyof typeof QUEUES];
