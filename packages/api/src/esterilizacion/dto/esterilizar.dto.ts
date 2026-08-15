import { IsUUID, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/**
 * DTO para registrar el proceso de esterilización de una caja.
 * Body del endpoint POST /esterilizacion/:cajaId/esterilizar
 *
 * Requirements: 5.5
 */
export class EsterilizarDto {
  /** ID del ciclo logístico activo */
  @IsUUID()
  @IsNotEmpty()
  cicloId: string;

  /** ID del operador que realiza la esterilización */
  @IsUUID()
  @IsNotEmpty()
  operadorId: string;

  /** Observaciones opcionales sobre el proceso */
  @IsOptional()
  @IsString()
  observaciones?: string;
}
