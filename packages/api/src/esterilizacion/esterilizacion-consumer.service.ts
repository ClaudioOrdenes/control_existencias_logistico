import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { EstadoCaja } from '@control-existencias/shared';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import {
  MessageEnvelope,
  CajaDespachadadEvent,
} from '../messaging/messaging.interfaces';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import {
  RecepcionEsterilizacion,
  EstadoRecepcionEsterilizacion,
} from './entities/recepcion-esterilizacion.entity';

/**
 * Consumer de la cola bodega-esterilizacion.caja-despachada.
 *
 * Escucha mensajes de cajas despachadas por Bodega y registra la recepción
 * en la Central de Esterilización, cambiando el estado de la caja a EN_ESTERILIZACION
 * y almacenando la referencia al registro de salida de bodega.
 *
 * Requirements: 5.1 - WHEN Central_Esterilización recibe una caja de Bodega,
 * THE Sistema SHALL solicitar Registro_Fotográfico y ejecutar comparación automática
 * contra el registro de salida de Bodega.
 */
@Injectable()
export class EsterilizacionConsumerService implements OnModuleInit {
  private readonly logger = new Logger(EsterilizacionConsumerService.name);

  /** In-memory store of recepciones (to be replaced with repository in future tasks) */
  private readonly recepciones: Map<string, RecepcionEsterilizacion> = new Map();

  constructor(
    private readonly messagingService: MessagingService,
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.subscribeToCajasDespachadas();
  }

  /**
   * Subscribe to QUEUES.CAJA_DESPACHADA to receive incoming boxes from bodega.
   */
  private async subscribeToCajasDespachadas(): Promise<void> {
    await this.messagingService.subscribe<CajaDespachadadEvent>(
      QUEUES.CAJA_DESPACHADA,
      async (message: MessageEnvelope<CajaDespachadadEvent>) => {
        await this.handleCajaDespachada(message);
      },
    );

    this.logger.log(
      `Subscribed to queue: ${QUEUES.CAJA_DESPACHADA.name} for recepciones de bodega`,
    );
  }

  /**
   * Handles a CajaDespachadadEvent message.
   * - Finds the CajaQuirurgica and transitions state to EN_ESTERILIZACION
   * - Stores reference to registroSalidaId from bodega
   * - Creates a RecepcionEsterilizacion record with estado RECIBIDA
   */
  async handleCajaDespachada(
    message: MessageEnvelope<CajaDespachadadEvent>,
  ): Promise<RecepcionEsterilizacion> {
    const { payload } = message;

    this.logger.log(
      `Recibida caja ${payload.cajaId} de bodega ` +
        `(ciclo: ${payload.cicloId}, registroSalida: ${payload.registroSalidaId}, ` +
        `items: ${payload.itemsConfirmados})`,
    );

    // Transition caja state to EN_ESTERILIZACION
    const caja = await this.cajaRepository.findOne({
      where: { id: payload.cajaId },
    });

    if (caja) {
      caja.transicionarEstado(EstadoCaja.EN_ESTERILIZACION);
      await this.cajaRepository.save(caja);
      this.logger.log(
        `Caja ${payload.cajaId} transicionada a estado ${EstadoCaja.EN_ESTERILIZACION}`,
      );
    } else {
      this.logger.warn(
        `Caja ${payload.cajaId} no encontrada en base de datos. ` +
          `Registrando recepción sin transición de estado.`,
      );
    }

    // Update ciclo logístico with esterilizacion reception reference
    if (payload.cicloId) {
      const ciclo = await this.cicloRepository.findOne({
        where: { id: payload.cicloId },
      });
      if (ciclo) {
        ciclo.registroEsterilizacionRecepcionId = payload.registroSalidaId;
        await this.cicloRepository.save(ciclo);
      }
    }

    // Create recepcion record
    const recepcion: RecepcionEsterilizacion = {
      id: randomUUID(),
      cajaId: payload.cajaId,
      cicloId: payload.cicloId,
      registroSalidaId: payload.registroSalidaId,
      operadorDespachoId: payload.operadorId,
      itemsConfirmados: payload.itemsConfirmados,
      hospitalDestino: payload.hospitalDestino,
      estado: EstadoRecepcionEsterilizacion.RECIBIDA,
      fechaRecepcion: new Date(),
      fechaActualizacion: new Date(),
    };

    this.recepciones.set(recepcion.id, recepcion);

    this.logger.log(
      `Recepción ${recepcion.id} registrada con estado ${recepcion.estado} ` +
        `(caja: ${recepcion.cajaId}, registroSalida: ${recepcion.registroSalidaId})`,
    );

    return recepcion;
  }

  /**
   * Returns all recepciones (for controller/inspection purposes).
   */
  getRecepciones(): RecepcionEsterilizacion[] {
    return Array.from(this.recepciones.values());
  }

  /**
   * Returns a specific recepcion by ID.
   */
  getRecepcionById(id: string): RecepcionEsterilizacion | undefined {
    return this.recepciones.get(id);
  }

  /**
   * Returns recepciones filtered by estado.
   */
  getRecepcionesByEstado(
    estado: EstadoRecepcionEsterilizacion,
  ): RecepcionEsterilizacion[] {
    return Array.from(this.recepciones.values()).filter(
      (r) => r.estado === estado,
    );
  }

  /**
   * Returns recepciones pendientes de verificación (estado RECIBIDA).
   * These are boxes that have arrived but haven't been photographed/verified yet.
   */
  getRecepcionesPendientes(): RecepcionEsterilizacion[] {
    return this.getRecepcionesByEstado(EstadoRecepcionEsterilizacion.RECIBIDA);
  }
}
