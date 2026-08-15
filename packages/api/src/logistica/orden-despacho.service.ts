import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrdenDespacho, EstadoOrdenDespacho } from '../entities/orden-despacho.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES, QUEUES } from '../messaging/messaging.constants';
import { OrdenDespachoEvent } from '../messaging/messaging.interfaces';
import { CrearOrdenDespachoDto } from './dto';

/**
 * Servicio para la generación de órdenes de despacho en el pool de Logística.
 *
 * Crea una orden de despacho, la persiste en base de datos, publica un evento
 * al exchange logistica-bodega para que Bodega la reciba, y notifica al vendedor
 * con la caja asignada y ETA.
 *
 * Requirements: 3.3, 3.5
 */
@Injectable()
export class OrdenDespachoService {
  private readonly logger = new Logger(OrdenDespachoService.name);

  constructor(
    @InjectRepository(OrdenDespacho)
    private readonly ordenDespachoRepository: Repository<OrdenDespacho>,
    private readonly messagingService: MessagingService,
  ) {}

  /**
   * Crea una nueva orden de despacho.
   *
   * 1. Persiste la OrdenDespacho en la base de datos con estado GENERADA
   * 2. Publica un OrdenDespachoEvent al exchange logistica-bodega
   * 3. Notifica al vendedor con caja asignada y ETA (message flow bidireccional)
   *
   * @param dto - Datos para crear la orden de despacho
   * @returns La orden de despacho creada
   *
   * Requirements: 3.3, 3.5
   */
  async crearOrdenDespacho(dto: CrearOrdenDespachoDto): Promise<OrdenDespacho> {
    // 1. Crear y persistir la entidad OrdenDespacho
    const orden = this.ordenDespachoRepository.create({
      reservaId: dto.reservaId,
      cajaId: dto.cajaId,
      bodegaOrigenId: dto.bodegaOrigenId,
      hospitalDestinoId: dto.hospitalDestinoId,
      prioridad: dto.prioridad,
      eta: new Date(dto.eta),
      estado: EstadoOrdenDespacho.GENERADA,
    });

    const ordenGuardada = await this.ordenDespachoRepository.save(orden);

    this.logger.log(
      `Orden de despacho ${ordenGuardada.id} creada (reserva: ${dto.reservaId}, ` +
        `caja: ${dto.cajaId}, bodega: ${dto.bodegaOrigenId} → hospital: ${dto.hospitalDestinoId})`,
    );

    // 2. Publicar evento al exchange logistica-bodega
    const evento: OrdenDespachoEvent = {
      ordenId: ordenGuardada.id,
      cajaId: dto.cajaId,
      bodegaOrigen: dto.bodegaOrigenId,
      hospitalDestino: dto.hospitalDestinoId,
      prioridad: dto.prioridad === 'URGENTE' ? 'urgente' : 'normal',
    };

    const messageId = await this.messagingService.publish(
      EXCHANGES.LOGISTICA_BODEGA,
      QUEUES.ORDEN_DESPACHO.routingKey,
      evento,
      'logistica',
      'orden.despacho.creada',
    );

    this.logger.log(
      `Evento OrdenDespacho publicado en exchange ${EXCHANGES.LOGISTICA_BODEGA} ` +
        `(messageId: ${messageId})`,
    );

    // 3. Notificar vendedor con caja asignada y ETA (logged for now)
    this.logger.log(
      `[NOTIFICACIÓN VENDEDOR] Orden de despacho generada: ` +
        `caja ${dto.cajaId} asignada, ETA: ${dto.eta}, ` +
        `hospital destino: ${dto.hospitalDestinoId}, prioridad: ${dto.prioridad}`,
    );

    return ordenGuardada;
  }

  /**
   * Obtiene una orden de despacho por su ID.
   *
   * @param ordenId - UUID de la orden
   * @returns La orden de despacho encontrada
   * @throws NotFoundException si no existe
   */
  async obtenerOrdenDespacho(ordenId: string): Promise<OrdenDespacho> {
    const orden = await this.ordenDespachoRepository.findOne({
      where: { id: ordenId },
    });

    if (!orden) {
      throw new NotFoundException(
        `Orden de despacho con ID ${ordenId} no encontrada`,
      );
    }

    return orden;
  }
}
