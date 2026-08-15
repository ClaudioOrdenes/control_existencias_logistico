import { IsUUID } from 'class-validator';

/**
 * DTO para firmar la recepción conforme de una caja en esterilización.
 *
 * Se usa cuando la comparación no detecta discrepancia entre el contenido
 * actual y el registro de salida de bodega.
 *
 * Requirements: 5.2
 */
export class FirmarRecepcionDto {
  /** ID del registro fotográfico analizado (sin discrepancias) */
  @IsUUID()
  registroFotograficoId: string;

  /** ID del operador de esterilización que firma la recepción */
  @IsUUID()
  operadorId: string;

  /** ID del ciclo logístico en curso */
  @IsUUID()
  cicloId: string;
}
