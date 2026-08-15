import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoItem, EstadoCaja, EstadoCiclo } from '@control-existencias/shared';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import {
  ResultadoEvaluacionDto,
  ItemDisponibleDto,
  ItemEnTransitoDto,
} from './dto';

/**
 * Servicio de evaluación de inventario para el pool de Logística.
 *
 * Evalúa si una caja quirúrgica está completa y disponible para despacho,
 * considerando items disponibles, items en tránsito (ciclos activos) e items en uso.
 * Calcula un ETA de completitud basado en las fechas de los ciclos activos.
 *
 * Requirements: 3.2
 */
@Injectable()
export class InventarioService {
  /** Duración promedio estimada de un ciclo logístico en milisegundos (3 días) */
  private static readonly DURACION_CICLO_PROMEDIO_MS = 3 * 24 * 60 * 60 * 1000;

  constructor(
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(ContenidoMaestroItem)
    private readonly contenidoMaestroRepository: Repository<ContenidoMaestroItem>,
    @InjectRepository(ItemQuirurgico)
    private readonly itemRepository: Repository<ItemQuirurgico>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
  ) {}

  /**
   * Evalúa el inventario completo de una caja quirúrgica.
   * Determina si está completa y disponible, identificando items en tránsito
   * y calculando ETA de completitud.
   *
   * @param cajaId - ID de la caja a evaluar
   * @returns Resultado de evaluación con completitud, items disponibles, en tránsito y ETA
   * @throws NotFoundException si la caja no existe
   */
  async evaluarInventario(cajaId: string): Promise<ResultadoEvaluacionDto> {
    const caja = await this.cajaRepository.findOne({ where: { id: cajaId } });
    if (!caja) {
      throw new NotFoundException(`Caja con ID ${cajaId} no encontrada`);
    }

    const contenidoMaestro = await this.contenidoMaestroRepository.find({
      where: { cajaId },
    });

    const itemsDisponibles = await this.calcularItemsDisponibles(cajaId);
    const itemsEnTransito = await this.calcularItemsEnTransito(cajaId);

    const totalEsperado = contenidoMaestro.reduce(
      (sum, item) => sum + item.cantidadEsperada,
      0,
    );

    const completaDisponible = this.determinarCompletitud(
      contenidoMaestro,
      itemsDisponibles,
    );

    const etaCompletitud = completaDisponible
      ? null
      : await this.calcularETA(cajaId);

    return {
      cajaId,
      completaDisponible,
      itemsDisponibles,
      itemsEnTransito,
      etaCompletitud,
      totalEsperado,
      totalDisponibles: itemsDisponibles.length,
      totalEnTransito: itemsEnTransito.length,
    };
  }

  /**
   * Calcula los items actualmente disponibles en la caja (estado EN_CAJA).
   *
   * @param cajaId - ID de la caja
   * @returns Array de items disponibles con su información
   */
  async calcularItemsDisponibles(cajaId: string): Promise<ItemDisponibleDto[]> {
    const items = await this.itemRepository.find({
      where: {
        cajaQuirurgicaId: cajaId,
        estado: EstadoItem.EN_CAJA,
      },
    });

    return items.map((item) => ({
      itemId: item.id,
      codigo: item.codigo,
      nombre: item.nombre,
      tipo: item.tipo,
      medida: item.medida,
      lateralidad: item.lateralidad,
    }));
  }

  /**
   * Calcula los items que están en ciclos logísticos activos y que eventualmente
   * retornarán a la caja. Estos son items pertenecientes a la caja que están en
   * tránsito como parte de un ciclo activo.
   *
   * @param cajaId - ID de la caja
   * @returns Array de items en tránsito con información del ciclo
   */
  async calcularItemsEnTransito(cajaId: string): Promise<ItemEnTransitoDto[]> {
    // Buscar ciclos activos para esta caja
    const ciclosActivos = await this.cicloRepository.find({
      where: {
        cajaId,
        estado: EstadoCiclo.ACTIVO,
      },
    });

    if (ciclosActivos.length === 0) {
      return [];
    }

    // Items que pertenecen a esta caja pero no están EN_CAJA ni DISPONIBLE
    // (están siendo usados en un ciclo activo)
    const itemsEnUso = await this.itemRepository.find({
      where: {
        cajaQuirurgicaId: cajaId,
        estado: EstadoItem.DISPONIBLE,
      },
    });

    // Los items EN_CAJA son los disponibles; los items con estado DISPONIBLE
    // que no están EN_CAJA pueden estar en tránsito dentro de un ciclo.
    // Para items realmente en tránsito, buscamos los que no están EN_CAJA
    // y están vinculados a ciclos activos.
    // La lógica aquí es: items que NO están EN_CAJA y pertenecen a la caja
    // mientras hay ciclos activos, se consideran en tránsito.

    const itemsNoEnCaja = await this.itemRepository
      .createQueryBuilder('item')
      .where('item.cajaQuirurgicaId = :cajaId', { cajaId })
      .andWhere('item.estado != :estadoEnCaja', { estadoEnCaja: EstadoItem.EN_CAJA })
      .andWhere('item.estado != :estadoConsumido', { estadoConsumido: EstadoItem.CONSUMIDO })
      .andWhere('item.estado != :estadoPerdido', { estadoPerdido: EstadoItem.PERDIDO })
      .getMany();

    return itemsNoEnCaja.map((item) => {
      // Associate with the most recent active cycle
      const ciclo = ciclosActivos[0];
      const etaRetorno = this.estimarRetornoCiclo(ciclo);

      return {
        itemId: item.id,
        codigo: item.codigo,
        nombre: item.nombre,
        tipo: item.tipo,
        cicloLogisticoId: ciclo.id,
        fechaInicioCiclo: ciclo.fechaInicio,
        etaRetorno,
      };
    });
  }

  /**
   * Calcula el ETA (tiempo estimado) hasta que la caja esté completa.
   * Se basa en las fechas de los ciclos logísticos activos que contienen
   * items de esta caja.
   *
   * @param cajaId - ID de la caja
   * @returns Fecha estimada de completitud, o null si no hay items en tránsito
   */
  async calcularETA(cajaId: string): Promise<Date | null> {
    const ciclosActivos = await this.cicloRepository.find({
      where: {
        cajaId,
        estado: EstadoCiclo.ACTIVO,
      },
    });

    if (ciclosActivos.length === 0) {
      return null;
    }

    // El ETA es el máximo de las fechas estimadas de retorno de todos los ciclos activos
    const etasRetorno = ciclosActivos
      .map((ciclo) => this.estimarRetornoCiclo(ciclo))
      .filter((eta): eta is Date => eta !== null);

    if (etasRetorno.length === 0) {
      return null;
    }

    // Retornar la fecha más tardía (último ciclo en completarse)
    return new Date(Math.max(...etasRetorno.map((d) => d.getTime())));
  }

  /**
   * Determina si la caja está completa comparando contenido maestro vs items disponibles.
   * La caja está completa si para cada item del contenido maestro, existe la cantidad
   * requerida disponible en la caja.
   *
   * @param contenidoMaestro - Items esperados según catálogo
   * @param itemsDisponibles - Items actualmente en la caja
   * @returns true si todos los items requeridos están disponibles
   */
  determinarCompletitud(
    contenidoMaestro: ContenidoMaestroItem[],
    itemsDisponibles: ItemDisponibleDto[],
  ): boolean {
    // Agrupar items disponibles por código
    const disponiblesPorCodigo = new Map<string, number>();
    for (const item of itemsDisponibles) {
      const count = disponiblesPorCodigo.get(item.codigo) || 0;
      disponiblesPorCodigo.set(item.codigo, count + 1);
    }

    // Verificar que cada item maestro tenga la cantidad requerida
    for (const maestro of contenidoMaestro) {
      const cantidadDisponible = disponiblesPorCodigo.get(maestro.codigoFabricante) || 0;
      if (cantidadDisponible < maestro.cantidadEsperada) {
        return false;
      }
    }

    return true;
  }

  /**
   * Estima la fecha de retorno de un ciclo logístico basándose en su fecha de inicio
   * y la duración promedio de un ciclo (3 días).
   *
   * @param ciclo - Ciclo logístico activo
   * @returns Fecha estimada de retorno
   */
  private estimarRetornoCiclo(ciclo: CicloLogistico): Date | null {
    if (!ciclo.fechaInicio) {
      return null;
    }

    return new Date(
      ciclo.fechaInicio.getTime() + InventarioService.DURACION_CICLO_PROMEDIO_MS,
    );
  }
}
