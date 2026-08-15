import { IsUUID, IsNotEmpty, IsArray, IsString } from 'class-validator';

/**
 * DTO para la fotografía post-esterilización (OPCIONAL).
 * Body del endpoint POST /esterilizacion/:cajaId/foto-post-esterilizacion
 *
 * Requirements: 5.5
 */
export class FotoPostEsterilizacionDto {
  /** ID del ciclo logístico activo */
  @IsUUID()
  @IsNotEmpty()
  cicloId: string;

  /** ID del operador que realiza la captura */
  @IsUUID()
  @IsNotEmpty()
  operadorId: string;

  /** Claves S3 de las imágenes capturadas post-esterilización */
  @IsArray()
  @IsString({ each: true })
  imagenKeys: string[];
}
