import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { EstadoCaja, EstadoCiclo } from '@control-existencias/shared';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import {
  MessageEnvelope,
  OrdenDespachoEvent,
} from '../messaging/messaging.interfaces';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { OrdenDespacho, EstadoOrdenDespacho } from '../entities/orden-despacho.entity';
import { OrdenRecibida, EstadoOrdenRecibida } from './entities/orden-recibida.entity';

/**
 * Consumer de la cola logistica-bodega.orden-despacho.
 *
 * Escucha mensajes de órdenes de despacho generadas por Logística y:
 * 1. Registra la recepción de la orden
 * 2. Transiciona el estado de la caja a EN_PREPARACION
 * 3. Crea un nuevo CicloLogistico con estado ACTIVO
 *
 * Requirements: 4.1 - WHEN Bodega recibe una Orden_Despacho, THE Sistema SHALL
 * guiar al operador a fotografiar el contenido completo de la caja.
 */
@Injectable()
export class BodegaConsumerService implements OnModuleInit {
  private readonly logger = new Logger(BodegaConsumerService.name);

  /** In-memory store of ordenes recibidas (complementary to DB persistence) */
  private readonly ordenesRecibidas: Map<string, OrdenRecibida> = new Map();

  constructor(
    private readonly messagingService: MessagingService,
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
    @InjectRepository(OrdenDespacho)
    private readonly ordenDespachoRepository: Repository<OrdenDespacho>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.subscribeToOrdenesDespacho();
  }

  /**
   * Subscribe to QUEUES.ORDEN_DESPACHO to receive incoming dispatch orders.
   */
  private async subscribeToOrdenesDespacho(): Promise<void> {
    await this.messagingService.subscribe<OrdenDespachoEvent>(
      QUEUES.ORDEN_DESPACHO,
      async (message: MessageEnvelope<OrdenDespachoEvent>) => {
        await this.handleOrdenDespacho(message);
      },
    );

    this.logger.log(
      `Subscribed to queue: ${QUEUES.ORDEN_DESPACHO.name} for órdenes de despacho`,
    );
  }

  /**
   * Handles an OrdenDespachoEvent message.
   *
   * 1. Finds the CajaQuirurgica and transitions state to EN_PREPARACION
   * 2. Creates a new CicloLogistico record with estado ACTIVO
   * 3. Updates the OrdenDespacho state to EN_PREPARACION
   * 4. Registers the order reception in local store
   *
   * @param message - The message envelope containing the OrdenDespachoEvent
   * @returns The OrdenRecibida record created
   */
  async handleOrdenDespacho(
    message: MessageEnvelope<OrdenDespachoEvent>,
  ): Promise<OrdenRecibida> {
    const { payload } = message;

    this.logger.log(
      `Recibida orden de despacho ${payload.ordenId} ` +
        `para caja ${payload.cajaId}, hospital destino ${payload.hospitalDestino}, ` +
        `prioridad: ${payload.prioridad}`,
    );

    // 1. Find the CajaQuirurgica and transition state to EN_PREPARACION
    const caja = await this.cajaRepository.findOne({
      where: { id: payload.cajaId },
    });

    if (!caja) {
      throw new Error(
        `Caja quirúrgica con ID ${payload.cajaId} no encontrada al procesar orden ${payload.ordenId}`,
      );
    }

    caja.transicionarEstado(EstadoCaja.EN_PREPARACION);
    await this.cajaRepository.save(caja);

    this.logger.log(
      `Caja ${payload.cajaId} transicionada a estado ${EstadoCaja.EN_PREPARACION}`,
    );

    // 2. Create a new CicloLogistico with estado ACTIVO
    const ciclo = this.cicloRepository.create({
      cajaId: payload.cajaId,
      estado: EstadoCiclo.ACTIVO,
      hospitalDestinoId: payload.hospitalDestino,
      operadorDespachadorId: payload.bodegaOrigen, // Will be updated when operator signs
      fechaInicio: new Date(),
      fechaCierre: null,
      reservaId: null,
      consumoReportado: null,
      resultadoConciliacion: null,
      registroBodegaSalidaId: null,
      registroEsterilizacionRecepcionId: null,
      registroEsterilizacionSalidaId: null,
      registroPabellonRecepcionId: null,
      registroPabellonPostCirugiaId: null,
      registroEsterilizacionRetornoId: null,
      registroBodegaRetornoId: null,
    });

    const cicloGuardado = await this.cicloRepository.save(ciclo);

    this.logger.log(
      `CicloLogístico ${cicloGuardado.id} creado con estado ${EstadoCiclo.ACTIVO} ` +
        `para caja ${payload.cajaId}`,
    );

    // 3. Update OrdenDespacho state to EN_PREPARACION
    await this.ordenDespachoRepository.update(
      { id: payload.ordenId },
      { estado: EstadoOrdenDespacho.EN_PREPARACION },
    );

    // 4. Register the order reception in local store
    const ordenRecibida: OrdenRecibida = {
      id: randomUUID(),
      ordenId: payload.ordenId,
      cajaId: payload.cajaId,
      bodegaOrigen: payload.bodegaOrigen,
      hospitalDestino: payload.hospitalDestino,
      prioridad: payload.prioridad,
      estado: EstadoOrdenRecibida.EN_PREPARACION,
      cicloLogisticoId: cicloGuardado.id,
      fechaRecepcion: new Date(),
      fechaActualizacion: new Date(),
    };

    this.ordenesRecibidas.set(ordenRecibida.id, ordenRecibida);

    this.logger.log(
      `Orden ${payload.ordenId} registrada como recibida en bodega ` +
        `(ciclo: ${cicloGuardado.id}, estado: ${EstadoOrdenRecibida.EN_PREPARACION})`,
    );

    return ordenRecibida;
  }

  /**
   * Returns all ordenes recibidas.
   */
  getOrdenesRecibidas(): OrdenRecibida[] {
    return Array.from(this.ordenesRecibidas.values());
  }

  /**
   * Returns ordenes recibidas filtered by estado.
   */
  getOrdenesByEstado(estado: EstadoOrdenRecibida): OrdenRecibida[] {
    return Array.from(this.ordenesRecibidas.values()).filter(
      (o) => o.estado === estado,
    );
  }

  /**
   * Returns pending ordenes (EN_PREPARACION) for the /bodega/ordenes-pendientes endpoint.
   */
  getOrdenesPendientes(): OrdenRecibida[] {
    return this.getOrdenesByEstado(EstadoOrdenRecibida.EN_PREPARACION);
  }

  /**
   * Returns a specific orden by its bodega internal ID.
   */
  getOrdenById(id: string): OrdenRecibida | undefined {
    return this.ordenesRecibidas.get(id);
  }

  /**
   * Returns a specific orden by the original ordenDespacho ID.
   */
  getOrdenByOrdenId(ordenId: string): OrdenRecibida | undefined {
    return Array.from(this.ordenesRecibidas.values()).find(
      (o) => o.ordenId === ordenId,
    );
  }
}
