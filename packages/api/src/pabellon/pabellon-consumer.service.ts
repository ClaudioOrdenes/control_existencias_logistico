import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { EstadoCaja } from '@control-existencias/shared';
import { MessagingService } from '../messaging/messaging.service';
import { QUEUES } from '../messaging/messaging.constants';
import {
  MessageEnvelope,
  CajaEntregadaEvent,
} from '../messaging/messaging.interfaces';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import {
  RecepcionPabellon,
  EstadoRecepcionPabellon,
} from './entities/recepcion-pabellon.entity';

/**
 * Consumer de la cola esterilizacion-pabellon.caja-entregada.
 *
 * Escucha mensajes de cajas entregadas por Esterilización y registra la recepción
 * en Pabellón, cambiando el estado de la caja a EN_PABELLON y almacenando la
 * referencia al registro de esterilización.
 *
 * Requirements: 6.1 - WHEN Pabellón recibe una caja de Central_Esterilización,
 * THE Sistema SHALL solicitar Registro_Fotográfico y ejecutar comparación automática
 * contra el registro de salida de esterilización.
 */
@Injectable()
export class PabellonConsumerService implements OnModuleInit {
  private readonly logger = new Logger(PabellonConsumerService.name);

  /** In-memory store of recepciones (to be replaced with repository in future tasks) */
  private readonly recepciones: Map<string, RecepcionPabellon> = new Map();

  constructor(
    private readonly messagingService: MessagingService,
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.subscribeToCajasEntregadas();
  }

  /**
   * Subscribe to QUEUES.CAJA_ENTREGADA to receive incoming boxes from esterilización.
   */
  private async subscribeToCajasEntregadas(): Promise<void> {
    await this.messagingService.subscribe<CajaEntregadaEvent>(
      QUEUES.CAJA_ENTREGADA,
      async (message: MessageEnvelope<CajaEntregadaEvent>) => {
        await this.handleCajaEntregada(message);
      },
    );

    this.logger.log(
      `Subscribed to queue: ${QUEUES.CAJA_ENTREGADA.name} for recepciones de esterilización`,
    );
  }

  /**
   * Handles a CajaEntregadaEvent message.
   * - Finds the CajaQuirurgica and transitions state to EN_PABELLON
   * - Stores reference to registroEsterilizacionId
   * - Creates a RecepcionPabellon record with estado RECIBIDA
   */
  async handleCajaEntregada(
    message: MessageEnvelope<CajaEntregadaEvent>,
  ): Promise<RecepcionPabellon> {
    const { payload } = message;

    this.logger.log(
      `Recibida caja ${payload.cajaId} de esterilización ` +
        `(ciclo: ${payload.cicloId}, registroEsterilizacion: ${payload.registroEsterilizacionId}, ` +
        `esterilizada: ${payload.esterilizada})`,
    );

    // Transition caja state to EN_PABELLON
    const caja = await this.cajaRepository.findOne({
      where: { id: payload.cajaId },
    });

    if (caja) {
      caja.transicionarEstado(EstadoCaja.EN_PABELLON);
      await this.cajaRepository.save(caja);
      this.logger.log(
        `Caja ${payload.cajaId} transicionada a estado ${EstadoCaja.EN_PABELLON}`,
      );
    } else {
      this.logger.warn(
        `Caja ${payload.cajaId} no encontrada en base de datos. ` +
          `Registrando recepción sin transición de estado.`,
      );
    }

    // Update ciclo logístico with pabellon reception reference
    if (payload.cicloId) {
      const ciclo = await this.cicloRepository.findOne({
        where: { id: payload.cicloId },
      });
      if (ciclo) {
        ciclo.registroPabellonRecepcionId = payload.registroEsterilizacionId;
        await this.cicloRepository.save(ciclo);
      }
    }

    // Create recepcion record
    const recepcion: RecepcionPabellon = {
      id: randomUUID(),
      cajaId: payload.cajaId,
      cicloId: payload.cicloId,
      registroEsterilizacionId: payload.registroEsterilizacionId,
      operadorEntregaId: payload.operadorId,
      esterilizada: payload.esterilizada,
      estado: EstadoRecepcionPabellon.RECIBIDA,
      fechaRecepcion: new Date(),
      fechaActualizacion: new Date(),
    };

    this.recepciones.set(recepcion.id, recepcion);

    this.logger.log(
      `Recepción ${recepcion.id} registrada con estado ${recepcion.estado} ` +
        `(caja: ${recepcion.cajaId}, registroEsterilizacion: ${recepcion.registroEsterilizacionId})`,
    );

    return recepcion;
  }

  /**
   * Returns all recepciones (for controller/inspection purposes).
   */
  getRecepciones(): RecepcionPabellon[] {
    return Array.from(this.recepciones.values());
  }

  /**
   * Returns a specific recepcion by ID.
   */
  getRecepcionById(id: string): RecepcionPabellon | undefined {
    return this.recepciones.get(id);
  }

  /**
   * Returns recepciones filtered by estado.
   */
  getRecepcionesByEstado(
    estado: EstadoRecepcionPabellon,
  ): RecepcionPabellon[] {
    return Array.from(this.recepciones.values()).filter(
      (r) => r.estado === estado,
    );
  }

  /**
   * Returns recepciones pendientes de verificación (estado RECIBIDA).
   * These are boxes that have arrived but haven't been photographed/verified yet.
   */
  getRecepcionesPendientes(): RecepcionPabellon[] {
    return this.getRecepcionesByEstado(EstadoRecepcionPabellon.RECIBIDA);
  }
}
