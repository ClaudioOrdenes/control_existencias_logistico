import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Not, In } from 'typeorm';
import { EstadoItem, EstadoCaja, EstadoCiclo } from '@control-existencias/shared';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { InventarioService } from './inventario.service';
import {
  OpcionesDisponibilidadDto,
  OpcionEsperarRetornoDto,
  OpcionCompletarConOtraDto,
  OpcionDespacharIncompletaDto,
  CajaAlternativaDto,
  AlertaEscalamientoDto,
} from './dto';

/**
 * Servicio de evaluación de opciones de disponibilidad.
 *
 * Implementa el loop del gateway BPMN de Logística donde se evalúan opciones
 * hasta que la caja está completa o se toma una decisión:
 * - Esperar retorno de caja en uso
 * - Completar con items de otra caja
 * - Despachar incompleta con aceptación médica previa
 *
 * Genera alerta de escalamiento si el loop supera 24 horas sin resolución.
 *
 * Requirements: 3.4, 3.6
 */
@Injectable()
export class OpcionesDisponibilidadService {
  private readonly logger = new Logger(OpcionesDisponibilidadService.name);

  /** Umbral de escalamiento: 24 horas en milisegundos */
  static readonly UMBRAL_ESCALAMIENTO_MS = 24 * 60 * 60 * 1000;

  /** Duración promedio estimada de un ciclo logístico en ms (3 días) */
  private static readonly DURACION_CICLO_PROMEDIO_MS = 3 * 24 * 60 * 60 * 1000;

  /**
   * Track del inicio del loop de evaluación por pedido.
   * Key: pedidoId, Value: timestamp de inicio.
   * En producción se persistiría en BD; aquí se usa in-memory.
   */
  private readonly loopStartTimes: Map<string, Date> = new Map();

  /**
   * Track de alertas de escalamiento generadas por pedido.
   * Evita generar múltiples alertas para el mismo pedido.
   */
  private readonly alertasGeneradas: Map<string, AlertaEscalamientoDto> = new Map();

  constructor(
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(ContenidoMaestroItem)
    private readonly contenidoMaestroRepository: Repository<ContenidoMaestroItem>,
    @InjectRepository(ItemQuirurgico)
    private readonly itemRepository: Repository<ItemQuirurgico>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
    private readonly inventarioService: InventarioService,
  ) {}

  /**
   * Evalúa las opciones disponibles para un pedido cuando la caja no está completa.
   *
   * Implementa la lógica del gateway BPMN:
   * 1. Verifica si la caja está completa → condición de salida del loop
   * 2. Si no está completa, calcula las tres opciones
   * 3. Verifica si el loop supera 24h → genera alerta de escalamiento
   *
   * @param cajaId - ID de la caja quirúrgica
   * @param pedidoId - ID del pedido de logística
   * @returns Opciones disponibles con estado del loop
   * @throws NotFoundException si la caja no existe
   */
  async evaluarOpciones(
    cajaId: string,
    pedidoId: string,
  ): Promise<OpcionesDisponibilidadDto> {
    // Verificar existencia de la caja
    const caja = await this.cajaRepository.findOne({ where: { id: cajaId } });
    if (!caja) {
      throw new NotFoundException(`Caja con ID ${cajaId} no encontrada`);
    }

    // Registrar inicio del loop si es la primera vez
    const loopIniciadoEn = this.registrarInicioLoop(pedidoId);

    // Evaluar inventario actual (reutilizando InventarioService)
    const evaluacion = await this.inventarioService.evaluarInventario(cajaId);

    // Condición de salida: caja completa
    if (evaluacion.completaDisponible) {
      return this.crearResultadoCajaCompleta(
        cajaId,
        pedidoId,
        loopIniciadoEn,
      );
    }

    // Calcular las tres opciones
    const esperarRetorno = await this.calcularOpcionEsperarRetorno(cajaId);
    const completarConOtra = await this.calcularOpcionCompletarConOtra(cajaId);
    const despacharIncompleta = await this.calcularOpcionDespacharIncompleta(cajaId);

    // Verificar escalamiento (24h)
    const tiempoTranscurridoMs = Date.now() - loopIniciadoEn.getTime();
    const escalamientoGenerado = this.verificarEscalamiento(
      pedidoId,
      cajaId,
      tiempoTranscurridoMs,
    );

    return {
      pedidoId,
      cajaId,
      cajaCompleta: false,
      esperarRetorno,
      completarConOtra,
      despacharIncompleta,
      tiempoTranscurridoMs,
      escalamientoGenerado,
      loopIniciadoEn,
    };
  }

  /**
   * Registra el inicio del loop para un pedido si no existe.
   * Retorna la fecha de inicio (existente o nueva).
   */
  registrarInicioLoop(pedidoId: string): Date {
    if (!this.loopStartTimes.has(pedidoId)) {
      const ahora = new Date();
      this.loopStartTimes.set(pedidoId, ahora);
      this.logger.log(`Loop de opciones iniciado para pedido ${pedidoId}`);
      return ahora;
    }
    return this.loopStartTimes.get(pedidoId)!;
  }

  /**
   * Obtiene la hora de inicio del loop para un pedido.
   */
  getLoopStartTime(pedidoId: string): Date | undefined {
    return this.loopStartTimes.get(pedidoId);
  }

  /**
   * Elimina el tracking del loop para un pedido (cuando se resuelve).
   */
  finalizarLoop(pedidoId: string): void {
    this.loopStartTimes.delete(pedidoId);
    this.logger.log(`Loop de opciones finalizado para pedido ${pedidoId}`);
  }

  /**
   * Verifica si el loop ha superado el umbral de 24h y genera alerta si corresponde.
   * Solo genera una alerta por pedido.
   *
   * @returns true si se generó (o ya existía) alerta de escalamiento
   */
  verificarEscalamiento(
    pedidoId: string,
    cajaId: string,
    tiempoTranscurridoMs: number,
  ): boolean {
    if (tiempoTranscurridoMs < OpcionesDisponibilidadService.UMBRAL_ESCALAMIENTO_MS) {
      return false;
    }

    // Solo generar alerta una vez por pedido
    if (this.alertasGeneradas.has(pedidoId)) {
      return true;
    }

    const alerta: AlertaEscalamientoDto = {
      pedidoId,
      cajaId,
      horasTranscurridas: tiempoTranscurridoMs / (60 * 60 * 1000),
      motivo:
        `Loop de evaluación de opciones para pedido ${pedidoId} ` +
        `ha superado las 24 horas sin resolución`,
      generadaEn: new Date(),
    };

    this.alertasGeneradas.set(pedidoId, alerta);

    this.logger.warn(
      `ESCALAMIENTO: Pedido ${pedidoId} (caja ${cajaId}) supera 24h sin resolución. ` +
        `Horas transcurridas: ${alerta.horasTranscurridas.toFixed(1)}`,
    );

    return true;
  }

  /**
   * Obtiene la alerta de escalamiento generada para un pedido (si existe).
   */
  getAlertaEscalamiento(pedidoId: string): AlertaEscalamientoDto | undefined {
    return this.alertasGeneradas.get(pedidoId);
  }

  /**
   * Calcula la opción de esperar retorno de items en tránsito.
   */
  async calcularOpcionEsperarRetorno(
    cajaId: string,
  ): Promise<OpcionEsperarRetornoDto> {
    const ciclosActivos = await this.cicloRepository.find({
      where: {
        cajaId,
        estado: EstadoCiclo.ACTIVO,
      },
    });

    if (ciclosActivos.length === 0) {
      return {
        eta: null,
        probabilidad: 0,
        cicloLogisticoId: null,
      };
    }

    // Tomar el ciclo más reciente
    const cicloMasReciente = ciclosActivos.reduce((prev, current) =>
      prev.fechaInicio > current.fechaInicio ? prev : current,
    );

    const eta = cicloMasReciente.fechaInicio
      ? new Date(
          cicloMasReciente.fechaInicio.getTime() +
            OpcionesDisponibilidadService.DURACION_CICLO_PROMEDIO_MS,
        )
      : null;

    // Probabilidad basada en cuánto tiempo lleva el ciclo
    // Más tiempo = mayor probabilidad de retorno pronto
    const probabilidad = this.calcularProbabilidadRetorno(cicloMasReciente);

    return {
      eta,
      probabilidad,
      cicloLogisticoId: cicloMasReciente.id,
    };
  }

  /**
   * Calcula la opción de completar con items de otra caja compatible.
   */
  async calcularOpcionCompletarConOtra(
    cajaId: string,
  ): Promise<OpcionCompletarConOtraDto> {
    // Obtener items faltantes
    const contenidoMaestro = await this.contenidoMaestroRepository.find({
      where: { cajaId },
    });

    const itemsDisponibles = await this.itemRepository.find({
      where: {
        cajaQuirurgicaId: cajaId,
        estado: EstadoItem.EN_CAJA,
      },
    });

    // Determinar códigos faltantes
    const disponiblesPorCodigo = new Map<string, number>();
    for (const item of itemsDisponibles) {
      const count = disponiblesPorCodigo.get(item.codigo) || 0;
      disponiblesPorCodigo.set(item.codigo, count + 1);
    }

    const codigosFaltantes: string[] = [];
    for (const maestro of contenidoMaestro) {
      const cantidadDisponible =
        disponiblesPorCodigo.get(maestro.codigoFabricante) || 0;
      if (cantidadDisponible < maestro.cantidadEsperada) {
        codigosFaltantes.push(maestro.codigoFabricante);
      }
    }

    if (codigosFaltantes.length === 0) {
      return { cajasAlternativas: [] };
    }

    // Buscar cajas alternativas que tengan items con los códigos faltantes
    // (cajas en bodega que no sean la misma)
    const cajasEnBodega = await this.cajaRepository.find({
      where: {
        estado: EstadoCaja.EN_BODEGA,
      },
    });

    const cajasAlternativas: CajaAlternativaDto[] = [];

    for (const otraCaja of cajasEnBodega) {
      if (otraCaja.id === cajaId) continue;

      const itemsOtraCaja = await this.itemRepository.find({
        where: {
          cajaQuirurgicaId: otraCaja.id,
          estado: EstadoItem.EN_CAJA,
        },
      });

      const itemsCompatibles = itemsOtraCaja
        .filter((item) => codigosFaltantes.includes(item.codigo))
        .map((item) => item.codigo);

      if (itemsCompatibles.length > 0) {
        const codigosUnicos = [...new Set(itemsCompatibles)];
        const cobertura = codigosUnicos.length / codigosFaltantes.length;
        cajasAlternativas.push({
          cajaId: otraCaja.id,
          codigo: otraCaja.codigo,
          nombre: otraCaja.nombre,
          itemsDisponibles: codigosUnicos,
          cobertura,
        });
      }
    }

    // Ordenar por cobertura descendente
    cajasAlternativas.sort((a, b) => b.cobertura - a.cobertura);

    return { cajasAlternativas };
  }

  /**
   * Calcula la opción de despachar la caja incompleta.
   */
  async calcularOpcionDespacharIncompleta(
    cajaId: string,
  ): Promise<OpcionDespacharIncompletaDto> {
    const contenidoMaestro = await this.contenidoMaestroRepository.find({
      where: { cajaId },
    });

    const itemsDisponibles = await this.itemRepository.find({
      where: {
        cajaQuirurgicaId: cajaId,
        estado: EstadoItem.EN_CAJA,
      },
    });

    // Determinar items faltantes
    const disponiblesPorCodigo = new Map<string, number>();
    for (const item of itemsDisponibles) {
      const count = disponiblesPorCodigo.get(item.codigo) || 0;
      disponiblesPorCodigo.set(item.codigo, count + 1);
    }

    const itemsFaltantes: string[] = [];
    for (const maestro of contenidoMaestro) {
      const cantidadDisponible =
        disponiblesPorCodigo.get(maestro.codigoFabricante) || 0;
      if (cantidadDisponible < maestro.cantidadEsperada) {
        itemsFaltantes.push(maestro.codigoFabricante);
      }
    }

    return {
      // Siempre requiere aceptación médica para despacho incompleto (Req 3.4)
      requiereAceptacionMedica: true,
      itemsFaltantes,
    };
  }

  /**
   * Calcula la probabilidad de retorno basada en el tiempo transcurrido del ciclo.
   * A medida que el ciclo se acerca al promedio de 3 días, la probabilidad aumenta.
   */
  private calcularProbabilidadRetorno(ciclo: CicloLogistico): number {
    if (!ciclo.fechaInicio) {
      return 0;
    }

    const tiempoTranscurrido = Date.now() - ciclo.fechaInicio.getTime();
    const ratio =
      tiempoTranscurrido /
      OpcionesDisponibilidadService.DURACION_CICLO_PROMEDIO_MS;

    // Probabilidad basada en ratio: más cercano al promedio = mayor probabilidad
    // Clamped entre 0 y 0.95 (nunca 100% seguro)
    return Math.min(0.95, Math.max(0, ratio * 0.8));
  }

  /**
   * Crea el resultado cuando la caja está completa (condición de salida del loop).
   */
  private crearResultadoCajaCompleta(
    cajaId: string,
    pedidoId: string,
    loopIniciadoEn: Date,
  ): OpcionesDisponibilidadDto {
    const tiempoTranscurridoMs = Date.now() - loopIniciadoEn.getTime();

    // Limpiar tracking del loop
    this.finalizarLoop(pedidoId);

    return {
      pedidoId,
      cajaId,
      cajaCompleta: true,
      esperarRetorno: { eta: null, probabilidad: 0, cicloLogisticoId: null },
      completarConOtra: { cajasAlternativas: [] },
      despacharIncompleta: { requiereAceptacionMedica: false, itemsFaltantes: [] },
      tiempoTranscurridoMs,
      escalamientoGenerado: false,
      loopIniciadoEn,
    };
  }
}
