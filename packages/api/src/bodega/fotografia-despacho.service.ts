import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PuntoControl, TipoItem, Lateralidad } from '@control-existencias/shared';
import {
  RegistroFotografico,
  EstadoRegistroFotografico,
  ItemIdentificado,
} from '../entities/registro-fotografico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { FotografiarDespachoDto } from './dto';
import { IAService, ResultadoAnalisisIA, ItemIdentificadoIA, DecisionConfianza } from './ia.service';

/**
 * Máximo de intentos de captura fotográfica permitidos
 * antes de requerir confirmación manual.
 * Requirements: 4.4, 4.5
 */
export const MAX_INTENTOS_FOTO = 3;

/**
 * Resultado del flujo de fotografía en despacho.
 * Contiene la decisión de la IA y los datos del registro creado.
 */
export interface ResultadoFotografiaDespacho {
  /** ID del registro fotográfico creado/actualizado */
  registroId: string;
  /** Número de intento actual (1-3) */
  intento: number;
  /** Decisión de la evaluación de confianza */
  decision: DecisionConfianza;
  /** Confianza general del análisis (0.0 - 1.0) */
  confianzaGeneral: number;
  /** Ángulo recomendado si se necesita nueva foto */
  anguloRecomendado: string | null;
  /** Si requiere confirmación manual (3 intentos fallidos) */
  requiereConfirmacionManual: boolean;
  /** Items identificados por la IA */
  itemsIdentificados: any[];
}

/**
 * Servicio de Fotografía en Despacho de Bodega.
 *
 * Gestiona el flujo completo de captura fotográfica al despachar una caja:
 * 1. Crea RegistroFotografico con puntoControl BODEGA_SALIDA
 * 2. Envía imágenes al servicio IA para análisis
 * 3. Evalúa confianza: si < 85% solicita nueva foto (máx 3 intentos)
 * 4. Si 3 intentos fallan, permite confirmación manual
 * 5. Si confianza >= 85%, marca registro como ANALIZADO
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5
 */
@Injectable()
export class FotografiaDespachoService {
  private readonly logger = new Logger(FotografiaDespachoService.name);

  constructor(
    @InjectRepository(RegistroFotografico)
    private readonly registroRepo: Repository<RegistroFotografico>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepo: Repository<CicloLogistico>,
    private readonly iaService: IAService,
  ) {}

  /**
   * Ejecuta el flujo de fotografía y análisis IA para despacho.
   *
   * - Si es el primer intento para esta caja/ciclo, crea un nuevo RegistroFotografico
   * - Si ya existe un registro previo con intentos < 3, incrementa el intento
   * - Envía al servicio IA para análisis y evalúa confianza
   * - Retorna la decisión: ACEPTAR, NUEVA_FOTO o REVISION_MANUAL
   *
   * @param cajaId - UUID de la caja que se está despachando
   * @param dto - Datos de la fotografía (imagenKeys, cicloId, operadorId)
   * @returns ResultadoFotografiaDespacho con la decisión y datos del registro
   */
  async fotografiarDespacho(
    cajaId: string,
    dto: FotografiarDespachoDto,
  ): Promise<ResultadoFotografiaDespacho> {
    // Verificar que el ciclo logístico existe
    const ciclo = await this.cicloRepo.findOne({
      where: { id: dto.cicloId, cajaId },
    });

    if (!ciclo) {
      throw new NotFoundException(
        `CicloLogistico ${dto.cicloId} no encontrado para caja ${cajaId}`,
      );
    }

    // Buscar registro previo para determinar el intento actual
    const registroPrevio = await this.registroRepo.findOne({
      where: {
        cajaId,
        cicloId: dto.cicloId,
        puntoControl: PuntoControl.BODEGA_SALIDA,
      },
      order: { intentoNumero: 'DESC' },
    });

    const intentoActual = registroPrevio
      ? registroPrevio.intentoNumero + 1
      : 1;

    // Validar que no se excedan los intentos máximos
    if (intentoActual > MAX_INTENTOS_FOTO) {
      throw new BadRequestException(
        `Se han agotado los ${MAX_INTENTOS_FOTO} intentos de captura. Use confirmación manual.`,
      );
    }

    // 1. Enviar imágenes al servicio IA para análisis
    this.logger.log(
      `Analizando imágenes para caja ${cajaId}, intento ${intentoActual}`,
    );
    const analisis = await this.iaService.analizar(dto.imagenKeys, cajaId);

    // 2. Evaluar confianza con el intento actual
    const evaluacion = await this.iaService.evaluarConfianza(
      analisis,
      intentoActual,
    );

    // 3. Crear o actualizar el RegistroFotografico según la decisión
    const estado = this.determinarEstado(evaluacion.decision);
    const confirmacionManual = evaluacion.decision === DecisionConfianza.REVISION_MANUAL;

    // Map IA items to the entity's ItemIdentificado format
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
      puntoControl: PuntoControl.BODEGA_SALIDA,
      operadorId: dto.operadorId,
      imagenKeys: dto.imagenKeys,
      resultadoIA: {
        confianzaGeneral: analisis.confianzaGeneral,
        cumpleUmbral: analisis.cumpleUmbral,
        itemsIdentificados,
      },
      intentoNumero: intentoActual,
      confirmacionManual,
      estado,
    });

    const registroGuardado = await this.registroRepo.save(registro);

    // 4. Si la decisión es ACEPTAR, actualizar el ciclo logístico
    if (evaluacion.decision === DecisionConfianza.ACEPTAR) {
      await this.cicloRepo.update(
        { id: dto.cicloId },
        { registroBodegaSalidaId: registroGuardado.id },
      );
    }

    // 5. Si es REVISION_MANUAL (3 intentos fallidos), también vincular al ciclo
    if (evaluacion.decision === DecisionConfianza.REVISION_MANUAL) {
      await this.cicloRepo.update(
        { id: dto.cicloId },
        { registroBodegaSalidaId: registroGuardado.id },
      );
    }

    this.logger.log(
      `Fotografía despacho caja ${cajaId}: intento ${intentoActual}, ` +
        `confianza ${analisis.confianzaGeneral}, decisión ${evaluacion.decision}`,
    );

    return {
      registroId: registroGuardado.id,
      intento: intentoActual,
      decision: evaluacion.decision,
      confianzaGeneral: analisis.confianzaGeneral,
      anguloRecomendado: evaluacion.anguloRecomendado,
      requiereConfirmacionManual: confirmacionManual,
      itemsIdentificados: analisis.itemsIdentificados,
    };
  }

  /**
   * Determina el estado del registro según la decisión de confianza.
   */
  private determinarEstado(
    decision: DecisionConfianza,
  ): EstadoRegistroFotografico {
    switch (decision) {
      case DecisionConfianza.ACEPTAR:
        return EstadoRegistroFotografico.ANALIZADO;
      case DecisionConfianza.REVISION_MANUAL:
        return EstadoRegistroFotografico.ANALIZADO;
      case DecisionConfianza.NUEVA_FOTO:
      default:
        return EstadoRegistroFotografico.PENDIENTE_ANALISIS;
    }
  }
}
