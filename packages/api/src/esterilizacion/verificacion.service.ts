import { Injectable, Logger, NotFoundException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { PuntoControl, TipoItem, Lateralidad } from '@control-existencias/shared';
import {
  RegistroFotografico,
  EstadoRegistroFotografico,
  ItemIdentificado,
} from '../entities/registro-fotografico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import { EstadoRecepcionEsterilizacion } from './entities/recepcion-esterilizacion.entity';
import { FotografiarRecepcionDto } from './dto';

/**
 * Item identificado por el servicio IA en el análisis de imagen.
 */
export interface ItemIdentificadoIA {
  itemId: string;
  tipo: string;
  confianza: number;
  boundingBox: { x: number; y: number; width: number; height: number };
  lateralidad: string | null;
  medida: string | null;
}

/**
 * Resultado del análisis de IA (POST /ia/analizar).
 */
export interface ResultadoAnalisisIA {
  confianzaGeneral: number;
  cumpleUmbral: boolean;
  itemsIdentificados: ItemIdentificadoIA[];
}

/**
 * Discrepancia detectada entre registro referencia y contenido actual.
 */
export interface DiscrepanciaDetalle {
  /** ID del item en discrepancia */
  itemId: string;
  /** Tipo de discrepancia */
  tipo: 'FALTANTE' | 'SOBRANTE' | 'LATERALIDAD_INCORRECTA' | 'MEDIDA_INCORRECTA';
  /** Descripción legible de la discrepancia */
  descripcion: string;
  /** Valor esperado (del registro de referencia) */
  esperado: string | null;
  /** Valor encontrado (en el registro actual) */
  encontrado: string | null;
}

/**
 * Resultado de la comparación entre registro de bodega y contenido actual.
 */
export interface ResultadoComparacion {
  /** Si se detectaron discrepancias */
  hayDiscrepancia: boolean;
  /** Lista de discrepancias encontradas */
  discrepancias: DiscrepanciaDetalle[];
  /** Items del registro de referencia (bodega) */
  itemsReferencia: ItemIdentificadoIA[];
  /** Items detectados actualmente */
  itemsActuales: ItemIdentificadoIA[];
}

/**
 * Resultado completo del flujo de fotografía en recepción de esterilización.
 */
export interface ResultadoVerificacionRecepcion {
  /** ID del registro fotográfico creado */
  registroId: string;
  /** Confianza general del análisis IA */
  confianzaGeneral: number;
  /** Si se detectaron discrepancias vs el registro de bodega */
  hayDiscrepancia: boolean;
  /** Lista de discrepancias detectadas */
  discrepancias: DiscrepanciaDetalle[];
  /** Si se requiere revisión manual (hay discrepancias) */
  requiereRevisionManual: boolean;
  /** Si se puede firmar la recepción (sin discrepancias) */
  permiteFirmaRecepcion: boolean;
  /** Items identificados en las imágenes actuales */
  itemsIdentificados: ItemIdentificadoIA[];
}

/**
 * Servicio de Verificación Fotográfica en Recepción de Esterilización.
 *
 * Gestiona el flujo de fotografía y comparación del contenido de una caja
 * recibida en esterilización contra el registro de salida de bodega:
 *
 * 1. Crea RegistroFotografico con puntoControl ESTERILIZACION_RECEPCION
 * 2. Envía imágenes al servicio IA (POST /ia/analizar)
 * 3. Carga el registro de referencia de bodega (registroSalidaId)
 * 4. Llama al servicio IA (POST /ia/comparar) para detectar discrepancias
 * 5. Si hay discrepancias → requiere revisión manual
 * 6. Si no hay discrepancias → permite firmar recepción conforme
 *
 * Requirements: 5.1 - WHEN Central_Esterilización recibe una caja de Bodega,
 * THE Sistema SHALL solicitar Registro_Fotográfico y ejecutar comparación
 * automática contra el registro de salida de Bodega.
 */
@Injectable()
export class VerificacionService {
  private readonly logger = new Logger(VerificacionService.name);
  private readonly iaBaseUrl: string;

  constructor(
    @InjectRepository(RegistroFotografico)
    private readonly registroRepo: Repository<RegistroFotografico>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepo: Repository<CicloLogistico>,
    private readonly consumerService: EsterilizacionConsumerService,
    private readonly configService: ConfigService,
  ) {
    this.iaBaseUrl = this.configService.get<string>(
      'IA_SERVICE_URL',
      'http://localhost:8000',
    );
  }

  /**
   * Ejecuta el flujo de fotografía y comparación para recepción en esterilización.
   *
   * @param cajaId - UUID de la caja a verificar
   * @param dto - Datos de la fotografía (imagenKeys, cicloId, operadorId)
   * @returns Resultado de la verificación con discrepancias si las hay
   */
  async fotografiarRecepcion(
    cajaId: string,
    dto: FotografiarRecepcionDto,
  ): Promise<ResultadoVerificacionRecepcion> {
    // 1. Buscar la recepción asociada a esta caja
    const recepcion = this.consumerService
      .getRecepciones()
      .find((r) => r.cajaId === cajaId && r.cicloId === dto.cicloId);

    if (!recepcion) {
      throw new NotFoundException(
        `No se encontró recepción para caja ${cajaId} en ciclo ${dto.cicloId}`,
      );
    }

    // 2. Verificar que el ciclo logístico existe
    const ciclo = await this.cicloRepo.findOne({
      where: { id: dto.cicloId, cajaId },
    });

    if (!ciclo) {
      throw new NotFoundException(
        `CicloLogistico ${dto.cicloId} no encontrado para caja ${cajaId}`,
      );
    }

    // 3. Enviar imágenes al servicio IA para análisis
    this.logger.log(
      `Analizando imágenes de recepción para caja ${cajaId} en esterilización`,
    );
    const analisis = await this.analizarImagenes(dto.imagenKeys, cajaId);

    // 4. Cargar el registro de referencia de bodega (registroSalidaId)
    const registroReferencia = await this.cargarRegistroReferencia(
      recepcion.registroSalidaId,
    );

    // 5. Comparar contenido actual vs registro de referencia de bodega
    const comparacion = await this.compararConReferencia(
      registroReferencia,
      analisis.itemsIdentificados,
    );

    // 6. Crear RegistroFotografico con resultado
    const itemsIdentificados: ItemIdentificado[] = analisis.itemsIdentificados.map(
      (item) => ({
        itemId: item.itemId,
        tipo: item.tipo as TipoItem,
        confianza: item.confianza,
        boundingBox: item.boundingBox,
        lateralidad: item.lateralidad as Lateralidad | null,
        medida: item.medida,
      }),
    );

    const registro = this.registroRepo.create({
      cajaId,
      cicloId: dto.cicloId,
      puntoControl: PuntoControl.ESTERILIZACION_RECEPCION,
      operadorId: dto.operadorId,
      imagenKeys: dto.imagenKeys,
      resultadoIA: {
        confianzaGeneral: analisis.confianzaGeneral,
        cumpleUmbral: analisis.cumpleUmbral,
        itemsIdentificados,
      },
      intentoNumero: 1,
      confirmacionManual: false,
      estado: EstadoRegistroFotografico.ANALIZADO,
    });

    const registroGuardado = await this.registroRepo.save(registro);

    // 7. Actualizar ciclo logístico con la referencia al registro
    if (!comparacion.hayDiscrepancia) {
      await this.cicloRepo.update(
        { id: dto.cicloId },
        { registroEsterilizacionRecepcionId: registroGuardado.id },
      );
    }

    // 8. Actualizar estado de la recepción
    recepcion.estado = comparacion.hayDiscrepancia
      ? EstadoRecepcionEsterilizacion.EN_VERIFICACION
      : EstadoRecepcionEsterilizacion.EN_VERIFICACION;
    recepcion.fechaActualizacion = new Date();

    this.logger.log(
      `Verificación recepción caja ${cajaId}: ` +
        `confianza ${analisis.confianzaGeneral}, ` +
        `discrepancias: ${comparacion.hayDiscrepancia ? comparacion.discrepancias.length : 0}`,
    );

    return {
      registroId: registroGuardado.id,
      confianzaGeneral: analisis.confianzaGeneral,
      hayDiscrepancia: comparacion.hayDiscrepancia,
      discrepancias: comparacion.discrepancias,
      requiereRevisionManual: comparacion.hayDiscrepancia,
      permiteFirmaRecepcion: !comparacion.hayDiscrepancia,
      itemsIdentificados: analisis.itemsIdentificados,
    };
  }

  /**
   * Envía las imágenes al servicio IA para análisis (POST /ia/analizar).
   */
  async analizarImagenes(
    imagenKeys: string[],
    cajaId: string,
  ): Promise<ResultadoAnalisisIA> {
    const url = `${this.iaBaseUrl}/ia/analizar`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagenKeys, cajaId }),
      });

      if (!response.ok) {
        throw new HttpException(
          `IA service error: ${response.statusText}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      return (await response.json()) as ResultadoAnalisisIA;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(`Error calling IA analizar: ${(error as Error).message}`);
      throw new HttpException(
        'No se pudo conectar con el servicio de IA',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  /**
   * Carga el registro fotográfico de referencia (salida de bodega)
   * para usarlo en la comparación.
   */
  async cargarRegistroReferencia(
    registroSalidaId: string,
  ): Promise<ItemIdentificadoIA[]> {
    const registro = await this.registroRepo.findOne({
      where: { id: registroSalidaId },
    });

    if (!registro || !registro.resultadoIA) {
      throw new NotFoundException(
        `Registro de referencia ${registroSalidaId} no encontrado o sin resultado IA`,
      );
    }

    // Convert ItemIdentificado[] to ItemIdentificadoIA[]
    return registro.resultadoIA.itemsIdentificados.map((item) => ({
      itemId: item.itemId,
      tipo: item.tipo as string,
      confianza: item.confianza,
      boundingBox: item.boundingBox,
      lateralidad: item.lateralidad as string | null,
      medida: item.medida,
    }));
  }

  /**
   * Compara el contenido actual contra el registro de referencia
   * llamando al servicio IA (POST /ia/comparar).
   *
   * Detecta:
   * - Items faltantes (en referencia pero no en actual)
   * - Items sobrantes (en actual pero no en referencia)
   * - Diferencias de lateralidad
   * - Diferencias de medida
   */
  async compararConReferencia(
    itemsReferencia: ItemIdentificadoIA[],
    itemsActuales: ItemIdentificadoIA[],
  ): Promise<ResultadoComparacion> {
    const url = `${this.iaBaseUrl}/ia/comparar`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemsReferencia,
          itemsActuales,
        }),
      });

      if (!response.ok) {
        throw new HttpException(
          `IA comparar service error: ${response.statusText}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      return (await response.json()) as ResultadoComparacion;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(`Error calling IA comparar: ${(error as Error).message}`);
      throw new HttpException(
        'No se pudo conectar con el servicio de IA para comparación',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
