import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import {
  MessageEnvelope,
  ReservaConfirmadaEvent,
} from '../messaging/messaging.interfaces';
import { PedidoLogistica, EstadoPedidoLogistica } from './entities/pedido-logistica.entity';

/**
 * Consumer de la cola vendedor-logistica.reserva-confirmada.
 *
 * Escucha mensajes de reservas confirmadas por el vendedor y crea un
 * PedidoLogistica con los datos de cirugía, hospital destino y caja solicitada.
 *
 * Requirements: 3.1 - WHEN el Vendedor confirma una reserva, THE Sistema SHALL
 * crear un pedido en la cola de Logística con los datos de cirugía, hospital destino
 * y caja solicitada.
 */
@Injectable()
export class LogisticaConsumerService implements OnModuleInit {
  private readonly logger = new Logger(LogisticaConsumerService.name);

  /** In-memory store of pedidos (to be replaced with repository in future tasks) */
  private readonly pedidos: Map<string, PedidoLogistica> = new Map();

  constructor(private readonly messagingService: MessagingService) {}

  async onModuleInit(): Promise<void> {
    await this.subscribeToPedidos();
  }

  /**
   * Subscribe to QUEUES.RESERVA_CONFIRMADA to receive incoming pedidos.
   */
  private async subscribeToPedidos(): Promise<void> {
    await this.messagingService.subscribe<ReservaConfirmadaEvent>(
      QUEUES.RESERVA_CONFIRMADA,
      async (message: MessageEnvelope<ReservaConfirmadaEvent>) => {
        await this.handleReservaConfirmada(message);
      },
    );

    this.logger.log(
      `Subscribed to queue: ${QUEUES.RESERVA_CONFIRMADA.name} for pedidos de vendedor`,
    );
  }

  /**
   * Handles a ReservaConfirmadaEvent message.
   * Creates a PedidoLogistica record with estado RECIBIDO.
   */
  async handleReservaConfirmada(
    message: MessageEnvelope<ReservaConfirmadaEvent>,
  ): Promise<PedidoLogistica> {
    const { payload } = message;

    this.logger.log(
      `Recibido pedido de reserva ${payload.reservaId} ` +
        `para caja ${payload.cajaId}, cirugía ${payload.cirugiaId}, ` +
        `hospital ${payload.hospitalDestino}`,
    );

    const pedido: PedidoLogistica = {
      id: randomUUID(),
      reservaId: payload.reservaId,
      cajaId: payload.cajaId,
      cirugiaId: payload.cirugiaId,
      hospitalDestino: payload.hospitalDestino,
      vendedorId: payload.vendedorId,
      fechaCirugia: payload.fechaCirugia,
      estado: EstadoPedidoLogistica.RECIBIDO,
      fechaRecepcion: new Date(),
      fechaActualizacion: new Date(),
    };

    this.pedidos.set(pedido.id, pedido);

    this.logger.log(
      `Pedido ${pedido.id} registrado con estado ${pedido.estado} ` +
        `(reserva: ${pedido.reservaId}, caja: ${pedido.cajaId})`,
    );

    return pedido;
  }

  /**
   * Returns all pedidos (for testing/inspection purposes).
   */
  getPedidos(): PedidoLogistica[] {
    return Array.from(this.pedidos.values());
  }

  /**
   * Returns a specific pedido by ID.
   */
  getPedidoById(id: string): PedidoLogistica | undefined {
    return this.pedidos.get(id);
  }

  /**
   * Returns pedidos filtered by estado.
   */
  getPedidosByEstado(estado: EstadoPedidoLogistica): PedidoLogistica[] {
    return Array.from(this.pedidos.values()).filter((p) => p.estado === estado);
  }
}
