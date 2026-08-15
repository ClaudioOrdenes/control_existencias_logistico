import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { RolUsuario } from '@control-existencias/shared';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { Roles } from '../auth/decorators';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import {
  EsterilizacionService,
  ResultadoEsterilizacion,
  ResultadoFotoPostEsterilizacion,
  ResultadoEntregaPabellon,
} from './esterilizacion.service';
import { RecepcionEsterilizacion } from './entities/recepcion-esterilizacion.entity';
import { EsterilizarDto, FotoPostEsterilizacionDto, EntregarPabellonDto } from './dto';

/**
 * Controller del módulo de Esterilización (Pool 4 del proceso BPMN - Ida).
 *
 * Expone endpoints para:
 * - Consultar recepciones pendientes
 * - Registrar proceso de esterilización
 * - Fotografía post-esterilización (OPCIONAL)
 * - Entrega a pabellón con firma digital
 *
 * Requirements: 5.1, 5.5, 5.6
 */
@Controller('esterilizacion')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EsterilizacionController {
  constructor(
    private readonly consumerService: EsterilizacionConsumerService,
    private readonly esterilizacionService: EsterilizacionService,
  ) {}

  /**
   * GET /esterilizacion/recepciones-pendientes
   *
   * Lista las cajas recibidas de bodega que aún están pendientes de
   * verificación fotográfica. Estas son recepciones en estado RECIBIDA
   * que esperan la comparación contra el registro de salida de bodega.
   *
   * Protegido con JWT y requiere rol ESTERILIZACION o ADMIN.
   *
   * @returns Array de RecepcionEsterilizacion con estado RECIBIDA
   *
   * Requirements: 5.1
   */
  @Get('recepciones-pendientes')
  @Roles(RolUsuario.ESTERILIZACION, RolUsuario.ADMIN)
  async getRecepcionesPendientes(): Promise<RecepcionEsterilizacion[]> {
    return this.consumerService.getRecepcionesPendientes();
  }

  /**
   * POST /esterilizacion/:cajaId/esterilizar
   *
   * Registra el proceso de esterilización de una caja.
   * La recepción debe estar en estado VERIFICADA (recepción conforme firmada).
   *
   * Protegido con JWT y requiere rol ESTERILIZACION o ADMIN.
   *
   * @param cajaId - UUID de la caja a esterilizar
   * @param dto - Datos del proceso de esterilización
   * @returns Resultado con estado actualizado y fecha de esterilización
   *
   * Requirements: 5.5
   */
  @Post(':cajaId/esterilizar')
  @Roles(RolUsuario.ESTERILIZACION, RolUsuario.ADMIN)
  async esterilizar(
    @Param('cajaId') cajaId: string,
    @Body() dto: EsterilizarDto,
  ): Promise<ResultadoEsterilizacion> {
    return this.esterilizacionService.esterilizar(cajaId, dto);
  }

  /**
   * POST /esterilizacion/:cajaId/foto-post-esterilizacion
   *
   * Captura fotográfica post-esterilización (OPCIONAL).
   * Este endpoint está disponible pero su uso no es obligatorio en el flujo.
   * Permite registrar evidencia visual posterior al proceso de esterilización.
   *
   * La caja debe estar en estado LISTA_ENTREGA (ya esterilizada).
   *
   * Protegido con JWT y requiere rol ESTERILIZACION o ADMIN.
   *
   * @param cajaId - UUID de la caja
   * @param dto - Datos de la foto (imagenKeys, cicloId, operadorId)
   * @returns Resultado con detalles de la captura registrada
   *
   * Requirements: 5.5
   */
  @Post(':cajaId/foto-post-esterilizacion')
  @Roles(RolUsuario.ESTERILIZACION, RolUsuario.ADMIN)
  async fotoPostEsterilizacion(
    @Param('cajaId') cajaId: string,
    @Body() dto: FotoPostEsterilizacionDto,
  ): Promise<ResultadoFotoPostEsterilizacion> {
    return this.esterilizacionService.fotoPostEsterilizacion(cajaId, dto);
  }

  /**
   * POST /esterilizacion/:cajaId/entregar-pabellon
   *
   * Entrega la caja esterilizada al pabellón quirúrgico.
   * Requiere firma digital de salida (SALIDA_ESTERILIZACION).
   *
   * Flujo:
   * 1. Valida que la caja esté esterilizada (LISTA_ENTREGA)
   * 2. Crea FirmaDigital con tipo SALIDA_ESTERILIZACION
   * 3. Actualiza CicloLogistico.registroEsterilizacionSalidaId
   * 4. Transiciona estado caja: EN_ESTERILIZACION → EN_PABELLON
   * 5. Publica CajaEntregadaEvent al exchange esterilizacion-pabellon
   *
   * Protegido con JWT y requiere rol ESTERILIZACION o ADMIN.
   *
   * @param cajaId - UUID de la caja a entregar
   * @param dto - Datos de la entrega (operadorId, itemsConfirmados, cicloId)
   * @returns Resultado con firmaDigitalId, nuevo estado y messageId
   *
   * Requirements: 5.6
   */
  @Post(':cajaId/entregar-pabellon')
  @Roles(RolUsuario.ESTERILIZACION, RolUsuario.ADMIN)
  async entregarPabellon(
    @Param('cajaId') cajaId: string,
    @Body() dto: EntregarPabellonDto,
  ): Promise<ResultadoEntregaPabellon> {
    return this.esterilizacionService.entregarPabellon(cajaId, dto);
  }
}
