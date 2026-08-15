import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { RolUsuario } from '@control-existencias/shared';
import { AlertaIncompletitudService, AlertaIncompletitud } from './alerta-incompletitud.service';
import { NotificacionMedicoService, ResultadoNotificacion } from './notificacion-medico.service';
import { ReservasService } from './reservas.service';
import { RespuestaMedicoDto } from './dto';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { Roles, CurrentUser } from '../auth/decorators';
import { JwtPayload } from '../auth/interfaces';

/**
 * Controller del módulo de reservas.
 * Expone endpoints para consulta de disponibilidad, alertas de incompletitud,
 * notificación al médico y confirmación de reserva.
 *
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 3.1
 */
@Controller('reservas')
export class ReservasController {
  constructor(
    private readonly alertaService: AlertaIncompletitudService,
    private readonly notificacionMedicoService: NotificacionMedicoService,
    private readonly reservasService: ReservasService,
  ) {}

  /**
   * GET /reservas/disponibilidad/:cajaId/alerta
   *
   * Retorna la alerta de incompletitud para una caja específica,
   * incluyendo la clasificación de items faltantes por predicción IA.
   *
   * Query params:
   * - cirugiaId: ID de la cirugía programada
   * - medicoId: ID del médico responsable
   * - tipoCirugia: Tipo de procedimiento quirúrgico
   * - items: IDs de items faltantes separados por coma
   *
   * Requirements: 1.2, 1.3, 10.3, 10.4
   */
  @Get('disponibilidad/:cajaId/alerta')
  async obtenerAlertaIncompletitud(
    @Param('cajaId') cajaId: string,
    @Query('cirugiaId') cirugiaId: string,
    @Query('medicoId') medicoId: string,
    @Query('tipoCirugia') tipoCirugia: string,
    @Query('items') items: string,
  ): Promise<AlertaIncompletitud> {
    const itemsFaltantesIds = items ? items.split(',').map((id) => id.trim()) : [];

    const contexto = {
      cirugiaId,
      medicoId,
      tipoCirugia,
    };

    return this.alertaService.generarAlerta(cajaId, itemsFaltantesIds, contexto);
  }

  /**
   * POST /reservas/:id/notificar-medico
   *
   * Envía una notificación push al médico responsable sobre la caja asignada,
   * estado de completitud e items faltantes. Establece el estado de la reserva
   * a PENDIENTE_MEDICO.
   *
   * Protegido con JWT y requiere rol VENDEDOR o ADMIN.
   *
   * @param id - ID de la reserva
   * @returns Resultado de la notificación enviada
   *
   * Requirements: 2.1
   */
  @Post(':id/notificar-medico')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.VENDEDOR, RolUsuario.ADMIN)
  async notificarMedico(
    @Param('id') id: string,
  ): Promise<ResultadoNotificacion> {
    return this.notificacionMedicoService.notificarMedico(id);
  }

  /**
   * POST /reservas/:id/respuesta-medico
   *
   * Registra la respuesta del médico (acepta o rechaza) sobre una caja incompleta.
   * - Si acepta → permite la posterior confirmación de la reserva
   * - Si rechaza → genera solicitud de reposición urgente a Logística
   *
   * Protegido con JWT y requiere rol VENDEDOR o ADMIN.
   *
   * @param id - ID de la reserva
   * @param body - {acepta: boolean}
   * @returns La reserva actualizada con la respuesta del médico
   *
   * Requirements: 2.2, 2.3, 2.5
   */
  @Post(':id/respuesta-medico')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.VENDEDOR, RolUsuario.ADMIN)
  @HttpCode(HttpStatus.OK)
  async respuestaMedico(
    @Param('id') id: string,
    @Body() body: RespuestaMedicoDto,
  ) {
    return this.reservasService.registrarRespuestaMedico(id, body.acepta);
  }

  /**
   * POST /reservas/:id/confirmar
   *
   * Confirma una reserva y genera un pedido hacia Logística.
   * - Si la caja está completa, permite confirmación directa sin validación médica.
   * - Si la caja está incompleta, requiere que el médico haya aceptado previamente.
   * - Transiciona la caja al estado RESERVADA.
   * - Publica un evento ReservaConfirmadaEvent en el exchange vendedor-logistica.
   *
   * Requirements: 1.4, 1.5, 3.1
   */
  @Post(':id/confirmar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.VENDEDOR, RolUsuario.ADMIN)
  @HttpCode(HttpStatus.OK)
  async confirmarReserva(
    @Param('id') reservaId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.reservasService.confirmarReserva(reservaId, user.sub);
  }
}
