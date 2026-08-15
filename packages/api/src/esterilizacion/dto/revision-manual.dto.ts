import {
  IsArray,
  IsBoolean,
  IsString,
  IsUUID,
  ValidateNested,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Detalle de una discrepancia resuelta durante la revisión manual.
 */
export class DiscrepanciaResueltaDto {
  /** ID de la discrepancia detectada por la comparación automática */
  @IsString()
  discrepanciaId: string;

  /** Acción tomada por el operador (ej: "confirmado_presente", "faltante_real", "error_ia") */
  @IsString()
  accion: string;

  /** Detalle/observación del operador sobre la resolución */
  @IsString()
  @IsOptional()
  detalle?: string;
}

/**
 * DTO para el endpoint POST /esterilizacion/recepcion/:cajaId/revision-manual
 *
 * Permite al operador de esterilización registrar el resultado de una
 * revisión manual ante discrepancias detectadas en la comparación automática.
 *
 * Según el proceso BPMN, la revisión manual tiene prioridad sobre el resultado
 * automático (anotación "prioriza manual").
 *
 * Requirements: 5.3, 5.4
 */
export class RevisionManualDto {
  /** ID del operador que realiza la revisión manual */
  @IsUUID()
  operadorId: string;

  /** Resultado general de la revisión manual */
  @IsString()
  resultadoRevision: string;

  /** Discrepancias resueltas durante la revisión */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DiscrepanciaResueltaDto)
  discrepanciasResueltas: DiscrepanciaResueltaDto[];

  /** Si el operador solicita nueva fotografía para re-comparar */
  @IsBoolean()
  requiereNuevaFoto: boolean;
}
