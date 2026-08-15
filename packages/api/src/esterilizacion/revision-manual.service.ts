import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import {
  RecepcionEsterilizacion,
  EstadoRecepcionEsterilizacion,
} from './entities/recepcion-esterilizacion.entity';
import { RevisionManualDto } from './dto';

/**
 * Resultado de una revisión manual en esterilización.
 */
export interface ResultadoRevisionManual {
  /** ID de la recepción revisada */
  recepcionId: string;
  /** ID de la caja */
  cajaId: string;
  /** Estado actualizado de la recepción */
  estado: EstadoRecepcionEsterilizacion;
  /** ID del operador que realizó la revisión */
  operadorId: string;
  /** Resultado general registrado */
  resultadoRevision: string;
  /** Número de discrepancias resueltas */
  discrepanciasResueltas: number;
  /** Si se requiere nueva fotografía para re-comparar */
  requiereNuevaFoto: boolean;
  /** Mensaje con instrucción para el operador */
  instruccion: string;
  /** Indica que el criterio manual prevalece sobre el automático */
  prioridadManual: boolean;
  /** Timestamp del registro de la revisión */
  timestamp: Date;
}

/**
 * Servicio que gestiona la revisión manual prioritaria ante discrepancias
 * detectadas en la verificación de cajas en esterilización.
 *
 * Según el proceso BPMN (anotación "prioriza manual"):
 * - Si hay discrepancia → derivar obligatoriamente a revisión manual
 * - Después de revisión manual → solicitar nueva fotografía para re-comparar
 * - El criterio manual prevalece sobre el resultado automático
 *
 * Requirements: 5.3, 5.4
 */
@Injectable()
export class RevisionManualService {
  private readonly logger = new Logger(RevisionManualService.name);

  constructor(
    private readonly consumerService: EsterilizacionConsumerService,
  ) {}

  /**
   * Registra una revisión manual del operador de esterilización.
   *
   * Flujo:
   * 1. Busca la recepción por cajaId
   * 2. Valida que la recepción esté en estado EN_VERIFICACION (discrepancia detectada)
   * 3. Registra la decisión manual (prioriza sobre resultado automático)
   * 4. Si requiereNuevaFoto → mantiene EN_VERIFICACION e instruye nueva fotografía
   * 5. Si no requiere foto y discrepancias resueltas → transiciona a VERIFICADA
   *
   * @param cajaId - ID de la caja en revisión
   * @param dto - Datos de la revisión manual
   * @returns ResultadoRevisionManual con instrucciones
   */
  async registrarRevisionManual(
    cajaId: string,
    dto: RevisionManualDto,
  ): Promise<ResultadoRevisionManual> {
    // 1. Find recepcion by cajaId
    const recepcion = this.findRecepcionByCajaId(cajaId);

    if (!recepcion) {
      throw new NotFoundException(
        `No se encontró recepción para la caja ${cajaId}`,
      );
    }

    // 2. Validate state is EN_VERIFICACION (discrepancy was detected)
    if (recepcion.estado !== EstadoRecepcionEsterilizacion.EN_VERIFICACION) {
      throw new BadRequestException(
        `La recepción debe estar en estado EN_VERIFICACION para revisión manual. ` +
          `Estado actual: ${recepcion.estado}`,
      );
    }

    this.logger.log(
      `Revisión manual para caja ${cajaId} por operador ${dto.operadorId}. ` +
        `Resultado: ${dto.resultadoRevision}. ` +
        `Discrepancias resueltas: ${dto.discrepanciasResueltas.length}. ` +
        `Requiere nueva foto: ${dto.requiereNuevaFoto}`,
    );

    // 3. Record manual review decision (prioritized over automatic result)
    // Store review notes in the recepcion
    (recepcion as any).revisionManual = {
      operadorId: dto.operadorId,
      resultadoRevision: dto.resultadoRevision,
      discrepanciasResueltas: dto.discrepanciasResueltas,
      requiereNuevaFoto: dto.requiereNuevaFoto,
      timestamp: new Date(),
      prioridadManual: true,
    };

    recepcion.fechaActualizacion = new Date();

    // 4. Determine next state based on operator's decision
    let instruccion: string;

    if (dto.requiereNuevaFoto) {
      // Keep EN_VERIFICACION - operator must take new photo for re-comparison
      recepcion.estado = EstadoRecepcionEsterilizacion.EN_VERIFICACION;
      instruccion =
        'Revisión manual registrada. Se requiere nueva fotografía para re-comparar. ' +
        'Utilice POST /esterilizacion/recepcion/:cajaId/fotografiar para la nueva captura.';
    } else {
      // Operator resolved all discrepancies without needing new photo
      // Manual decision overrides automatic result → mark as VERIFICADA
      recepcion.estado = EstadoRecepcionEsterilizacion.VERIFICADA;
      instruccion =
        'Revisión manual registrada. Discrepancias resueltas por criterio manual. ' +
        'La recepción ha sido marcada como VERIFICADA. Puede proceder a firmar recepción conforme.';
    }

    this.logger.log(
      `Recepción ${recepcion.id} actualizada a estado ${recepcion.estado}. ` +
        `Prioridad: criterio manual sobre resultado automático.`,
    );

    return {
      recepcionId: recepcion.id,
      cajaId: recepcion.cajaId,
      estado: recepcion.estado,
      operadorId: dto.operadorId,
      resultadoRevision: dto.resultadoRevision,
      discrepanciasResueltas: dto.discrepanciasResueltas.length,
      requiereNuevaFoto: dto.requiereNuevaFoto,
      instruccion,
      prioridadManual: true,
      timestamp: recepcion.fechaActualizacion,
    };
  }

  /**
   * Marks a recepcion as EN_VERIFICACION (called when discrepancy is detected).
   * This is used to derive to manual review obligatorily.
   *
   * @param cajaId - ID of the caja with discrepancy
   * @returns The updated recepcion
   */
  derivarARevisionManual(cajaId: string): RecepcionEsterilizacion {
    const recepcion = this.findRecepcionByCajaId(cajaId);

    if (!recepcion) {
      throw new NotFoundException(
        `No se encontró recepción para la caja ${cajaId}`,
      );
    }

    if (
      recepcion.estado !== EstadoRecepcionEsterilizacion.RECIBIDA &&
      recepcion.estado !== EstadoRecepcionEsterilizacion.EN_VERIFICACION
    ) {
      throw new BadRequestException(
        `La recepción debe estar en estado RECIBIDA o EN_VERIFICACION para derivar a revisión manual. ` +
          `Estado actual: ${recepcion.estado}`,
      );
    }

    recepcion.estado = EstadoRecepcionEsterilizacion.EN_VERIFICACION;
    recepcion.fechaActualizacion = new Date();

    this.logger.log(
      `Caja ${cajaId} derivada a revisión manual obligatoria por discrepancia detectada.`,
    );

    return recepcion;
  }

  /**
   * Find recepcion by cajaId from the consumer service.
   */
  private findRecepcionByCajaId(
    cajaId: string,
  ): RecepcionEsterilizacion | undefined {
    const recepciones = this.consumerService.getRecepciones();
    return recepciones.find((r) => r.cajaId === cajaId);
  }
}
