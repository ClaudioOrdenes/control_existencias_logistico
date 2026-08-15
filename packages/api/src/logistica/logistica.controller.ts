import { Controller, Get, Post, Param, Query, Body, UseGuards } from '@nestjs/common';
import { RolUsuario } from '@control-existencias/shared';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { Roles } from '../auth/decorators';
import { InventarioService } from './inventario.service';
import { OrdenDespachoService } from './orden-despacho.service';
import { OpcionesDisponibilidadService } from './opciones-disponibilidad.service';
import { ResultadoEvaluacionDto, CrearOrdenDespachoDto, OpcionesDisponibilidadDto } from './dto';
import { OrdenDespacho } from '../entities/orden-despacho.entity';

/**
 * Controller del módulo de Logística.
 * Expone endpoints para evaluación de inventario, gestión de pedidos,
 * opciones de disponibilidad y generación de órdenes de despacho.
 *
 * Requirements: 3.2, 3.3, 3.4, 3.5, 3.6
 */
@Controller('logistica')
export class LogisticaController {
  constructor(
    private readonly inventarioService: InventarioService,
    private readonly ordenDespachoService: OrdenDespachoService,
    private readonly opcionesService: OpcionesDisponibilidadService,
  ) {}

  /**
   * GET /logistica/inventario/:cajaId/evaluacion
   *
   * Evalúa el inventario de una caja quirúrgica, determinando:
   * - Si está completa y disponible para despacho
   * - Items actualmente disponibles en la caja
   * - Items en tránsito (ciclos logísticos activos)
   * - ETA de completitud si hay items pendientes
   *
   * Protegido con JWT y requiere rol LOGISTICA o ADMIN.
   *
   * @param cajaId - UUID de la caja a evaluar
   * @returns ResultadoEvaluacionDto con el estado completo de inventario
   *
   * Requirements: 3.2
   */
  @Get('inventario/:cajaId/evaluacion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.LOGISTICA, RolUsuario.ADMIN)
  async evaluarInventario(
    @Param('cajaId') cajaId: string,
  ): Promise<ResultadoEvaluacionDto> {
    return this.inventarioService.evaluarInventario(cajaId);
  }

  /**
   * POST /logistica/ordenes-despacho
   *
   * Genera una nueva orden de despacho hacia Bodega.
   * - Crea la entidad OrdenDespacho en la base de datos
   * - Publica un OrdenDespachoEvent al exchange logistica-bodega (routing key 'orden.despacho')
   * - Notifica al vendedor con caja asignada y ETA (message flow bidireccional)
   *
   * Protegido con JWT y requiere rol LOGISTICA o ADMIN.
   *
   * @param dto - Datos de la orden: reservaId, cajaId, bodegaOrigenId, hospitalDestinoId, prioridad, eta
   * @returns La orden de despacho creada
   *
   * Requirements: 3.3, 3.5
   */
  @Post('ordenes-despacho')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.LOGISTICA, RolUsuario.ADMIN)
  async crearOrdenDespacho(
    @Body() dto: CrearOrdenDespachoDto,
  ): Promise<OrdenDespacho> {
    return this.ordenDespachoService.crearOrdenDespacho(dto);
  }

  /**
   * GET /logistica/pedidos/:id/opciones?cajaId=<uuid>
   *
   * Evalúa las opciones disponibles para un pedido cuando la caja no está completa.
   * Implementa el loop del gateway BPMN donde Logística evalúa alternativas:
   * - Esperar retorno de caja en uso (con ETA y probabilidad)
   * - Completar con items de otra caja (cajas alternativas)
   * - Despachar incompleta (requiere aceptación médica)
   *
   * Si el loop supera 24 horas sin resolución, genera alerta de escalamiento
   * a supervisores de Logística.
   *
   * Protegido con JWT y requiere rol LOGISTICA o ADMIN.
   *
   * @param id - UUID del pedido de logística
   * @param cajaId - UUID de la caja a evaluar (query param)
   * @returns OpcionesDisponibilidadDto con las alternativas y estado del loop
   *
   * Requirements: 3.4, 3.6
   */
  @Get('pedidos/:id/opciones')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolUsuario.LOGISTICA, RolUsuario.ADMIN)
  async evaluarOpcionesPedido(
    @Param('id') pedidoId: string,
    @Query('cajaId') cajaId: string,
  ): Promise<OpcionesDisponibilidadDto> {
    return this.opcionesService.evaluarOpciones(cajaId, pedidoId);
  }
}
