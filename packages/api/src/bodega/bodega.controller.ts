import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { RolUsuario } from '@control-existencias/shared';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { Roles } from '../auth/decorators';
import { DespachoService, ResultadoDespacho } from './despacho.service';
import { FotografiaDespachoService, ResultadoFotografiaDespacho } from './fotografia-despacho.service';
import { BodegaDespachoService } from './bodega-despacho.service';
import { BodegaConsumerService } from './bodega-consumer.service';
import { DespacharCajaDto, FotografiarDespachoDto, ConfirmarDespachoDto } from './dto';
import { OrdenRecibida } from './entities/orden-recibida.entity';
import { FirmaDigital } from '../entities/firma-digital.entity';

/**
 * Controller del módulo de Bodega.
 *
 * Expone endpoints para el flujo de despacho de cajas quirúrgicas
 * desde bodega hacia el hospital (pool Bodega Ida).
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1
 */
@Controller('bodega')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BodegaController {
  constructor(
    private readonly despachoService: DespachoService,
    private readonly bodegaDespachoService: BodegaDespachoService,
    private readonly bodegaConsumerService: BodegaConsumerService,
    private readonly fotografiaDespachoService: FotografiaDespachoService,
  ) {}

  /**
   * GET /bodega/ordenes-pendientes
   *
   * Obtiene las órdenes de despacho pendientes de preparación.
   *
   * @returns Lista de órdenes recibidas en estado EN_PREPARACION
   */
  @Get('ordenes-pendientes')
  @Roles(RolUsuario.BODEGA, RolUsuario.ADMIN)
  async getOrdenesPendientes(): Promise<OrdenRecibida[]> {
    return this.bodegaConsumerService.getOrdenesPendientes();
  }

  /**
   * POST /bodega/despacho/:cajaId/fotografiar
   *
   * Captura fotográfica del contenido de una caja en despacho.
   * Envía imágenes al servicio IA para análisis e identificación de items.
   *
   * Flujo:
   * 1. Crea RegistroFotografico con puntoControl BODEGA_SALIDA
   * 2. Envía al servicio IA (POST /ia/analizar)
   * 3. Evalúa confianza (POST /ia/evaluar-confianza)
   * 4. Si confianza >= 85%: retorna ACEPTAR con items identificados
   * 5. Si confianza < 85% e intentos < 3: retorna NUEVA_FOTO con ángulo recomendado
   * 6. Si 3 intentos sin umbral: retorna REVISION_MANUAL para confirmación manual
   *
   * Protegido con JWT y requiere rol BODEGA o ADMIN.
   *
   * @param cajaId - UUID de la caja a fotografiar
   * @param dto - Datos de la fotografía (imagenKeys, cicloId, operadorId)
   * @returns ResultadoFotografiaDespacho con decisión y datos del análisis
   *
   * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5
   */
  @Post('despacho/:cajaId/fotografiar')
  @Roles(RolUsuario.BODEGA, RolUsuario.ADMIN)
  async fotografiarDespacho(
    @Param('cajaId') cajaId: string,
    @Body() dto: FotografiarDespachoDto,
  ): Promise<ResultadoFotografiaDespacho> {
    return this.fotografiaDespachoService.fotografiarDespacho(cajaId, dto);
  }

  /**
   * POST /bodega/despacho/:cajaId/confirmar
   *
   * Confirma el contenido de una caja y registra firma digital de salida.
   *
   * @param cajaId - UUID de la caja a confirmar
   * @param dto - Datos de confirmación (registroFotograficoId, operadorId, ajustesManuales)
   * @returns La firma digital generada
   *
   * Requirements: 4.5, 4.6
   */
  @Post('despacho/:cajaId/confirmar')
  @Roles(RolUsuario.BODEGA, RolUsuario.ADMIN)
  async confirmarDespacho(
    @Param('cajaId') cajaId: string,
    @Body() dto: ConfirmarDespachoDto,
  ): Promise<FirmaDigital> {
    return this.bodegaDespachoService.confirmarDespacho(cajaId, dto);
  }

  /**
   * POST /bodega/despacho/:cajaId/despachar
   *
   * Despacha una caja quirúrgica desde bodega al hospital:
   * - Transiciona el estado EN_PREPARACION → EN_TRANSITO_HOSPITAL
   * - Publica CajaDespachadadEvent al exchange bodega-esterilizacion
   * - Registra punto de control BODEGA_SALIDA en CicloLogistico
   *
   * Validaciones:
   * - La caja debe estar en estado EN_PREPARACION
   * - El registro de salida debe tener firma digital (firmaDigitalId not null)
   *
   * Protegido con JWT y requiere rol BODEGA o ADMIN.
   *
   * @param cajaId - UUID de la caja a despachar
   * @param dto - Datos del despacho: cicloId, registroSalidaId, operadorId
   * @returns Resultado del despacho con nuevo estado y messageId
   *
   * Requirements: 4.7, 5.1
   */
  @Post('despacho/:cajaId/despachar')
  @Roles(RolUsuario.BODEGA, RolUsuario.ADMIN)
  async despacharCaja(
    @Param('cajaId') cajaId: string,
    @Body() dto: DespacharCajaDto,
  ): Promise<ResultadoDespacho> {
    return this.despachoService.despacharCaja(cajaId, dto);
  }
}
