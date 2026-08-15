import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotificacionMedico, ContenidoNotificacion } from '../entities/notificacion-medico.entity';
import { Reserva, EstadoReserva } from '../entities/reserva.entity';
import { ReservasService } from './reservas.service';

/**
 * Resultado de la notificación al médico.
 */
export interface ResultadoNotificacion {
  notificacionId: string;
  reservaId: string;
  medicoId: string;
  estado: EstadoReserva;
  contenido: ContenidoNotificacion;
  mensaje: string;
}

/**
 * Servicio de notificación al médico.
 *
 * Gestiona el envío de notificaciones push al médico cuando una caja
 * incompleta es seleccionada para reserva. Registra la notificación
 * con contenido JSONB y establece el estado de la reserva a PENDIENTE_MEDICO.
 *
 * Nota: En esta fase la notificación push es simulada (se registra en BD y se loguea).
 *
 * Requirements: 2.1
 */
@Injectable()
export class NotificacionMedicoService {
  private readonly logger = new Logger(NotificacionMedicoService.name);

  constructor(
    @InjectRepository(NotificacionMedico)
    private readonly notificacionRepository: Repository<NotificacionMedico>,
    @InjectRepository(Reserva)
    private readonly reservaRepository: Repository<Reserva>,
    private readonly reservasService: ReservasService,
  ) {}

  /**
   * Envía una notificación al médico sobre la caja incompleta asignada a la reserva.
   *
   * Pasos:
   * 1. Busca la reserva por ID
   * 2. Calcula la completitud de la caja (items faltantes)
   * 3. Crea el contenido JSONB de la notificación
   * 4. Persiste la NotificacionMedico
   * 5. Establece el estado de la reserva a PENDIENTE_MEDICO
   * 6. Simula envío de push notification (log)
   *
   * @param reservaId - ID de la reserva
   * @returns Resultado de la notificación con datos completos
   * @throws NotFoundException si la reserva no existe
   */
  async notificarMedico(reservaId: string): Promise<ResultadoNotificacion> {
    // 1. Buscar la reserva
    const reserva = await this.reservaRepository.findOne({
      where: { id: reservaId },
    });

    if (!reserva) {
      throw new NotFoundException(`Reserva con ID ${reservaId} no encontrada`);
    }

    // 2. Calcular completitud de la caja para obtener items faltantes
    const disponibilidad = await this.reservasService.calcularCompletitudCaja({
      id: reserva.cajaId,
    } as any);

    // 3. Construir contenido de la notificación
    const contenido: ContenidoNotificacion = this.construirContenido(disponibilidad);

    // 4. Crear y persistir la notificación
    const notificacion = this.notificacionRepository.create({
      reservaId: reserva.id,
      medicoId: reserva.medicoId,
      cajaId: reserva.cajaId,
      contenido,
      respuesta: null,
      fechaRespuesta: null,
    });

    const notificacionGuardada = await this.notificacionRepository.save(notificacion);

    // 5. Actualizar estado de la reserva a PENDIENTE_MEDICO
    reserva.estado = EstadoReserva.PENDIENTE_MEDICO;
    await this.reservaRepository.save(reserva);

    // 6. Simular envío de notificación push (log)
    this.logger.log(
      `[PUSH SIMULADO] Notificación enviada al médico ${reserva.medicoId}: ` +
      `Caja ${reserva.cajaId}, Estado: ${contenido.estadoCompletitud}, ` +
      `Items faltantes: ${contenido.itemsFaltantes.length}`,
    );

    return {
      notificacionId: notificacionGuardada.id,
      reservaId: reserva.id,
      medicoId: reserva.medicoId,
      estado: reserva.estado,
      contenido,
      mensaje: 'Notificación enviada al médico (simulada)',
    };
  }

  /**
   * Construye el contenido JSONB de la notificación a partir del estado de completitud.
   */
  private construirContenido(disponibilidad: {
    completa: boolean;
    totalEsperado: number;
    totalPresente: number;
    itemsFaltantes: Array<{
      codigoFabricante: string;
      descripcion: string;
      cantidadFaltante: number;
    }>;
  }): ContenidoNotificacion {
    const porcentaje = disponibilidad.totalEsperado > 0
      ? Math.round((disponibilidad.totalPresente / disponibilidad.totalEsperado) * 100)
      : 100;

    const estadoCompletitud = disponibilidad.completa
      ? 'COMPLETA'
      : `INCOMPLETA (${porcentaje}% completa)`;

    // Clasificar criticidad según cantidad de faltantes
    let clasificacionCriticidad: 'ALTA' | 'MEDIA' | 'BAJA';
    const cantidadFaltantes = disponibilidad.itemsFaltantes.length;
    if (cantidadFaltantes >= 5) {
      clasificacionCriticidad = 'ALTA';
    } else if (cantidadFaltantes >= 2) {
      clasificacionCriticidad = 'MEDIA';
    } else {
      clasificacionCriticidad = 'BAJA';
    }

    return {
      estadoCompletitud,
      itemsFaltantes: disponibilidad.itemsFaltantes.map((item) => ({
        itemId: item.codigoFabricante,
        codigo: item.codigoFabricante,
        nombre: item.descripcion,
      })),
      clasificacionCriticidad,
    };
  }
}
