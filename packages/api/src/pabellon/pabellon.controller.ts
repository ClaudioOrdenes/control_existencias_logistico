import { Controller, Get, UseGuards } from '@nestjs/common';
import { RolUsuario } from '@control-existencias/shared';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { Roles } from '../auth/decorators';
import { PabellonConsumerService } from './pabellon-consumer.service';
import { RecepcionPabellon } from './entities/recepcion-pabellon.entity';

/**
 * Controller del módulo de Pabellón (Pool 5 del proceso BPMN).
 *
 * Expone endpoints para consultar el estado de recepciones de cajas
 * en el Pabellón quirúrgico.
 *
 * Requirements: 6.1
 */
@Controller('pabellon')
export class PabellonController {
  constructor(
    private readonly consumerService: PabellonConsumerService,
  ) {}

  /**
   * GET /pabellon/recepciones-pendientes
   *
   * Lista las cajas recibidas de esterilización que aún están pendientes de
   * verificación fotográfica. Estas son recepciones en estado RECIBIDA
   * que esperan la comparación contra el registro de salida de esterilización.
   *
   * Protegido con JWT y requiere rol PABELLON o ADMIN.
   *
   * @returns Array de RecepcionPabellon con estado RECIBIDA
   *
   * Requirements: 6.1
   */
  @Get('recepciones-pendientes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.PABELLON, RolUsuario.ADMIN)
  async getRecepcionesPendientes(): Promise<RecepcionPabellon[]> {
    return this.consumerService.getRecepcionesPendientes();
  }
}
