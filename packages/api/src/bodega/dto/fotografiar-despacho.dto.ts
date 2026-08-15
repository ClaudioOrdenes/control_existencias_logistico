import { IsArray, IsString, IsUUID, ArrayMinSize } from 'class-validator';

/**
 * DTO para el endpoint POST /bodega/despacho/:cajaId/fotografiar
 *
 * Contiene las claves S3 de las imágenes ya subidas, el ciclo logístico
 * y el operador que realiza la captura.
 *
 * Requirements: 4.1, 4.2
 */
export class FotografiarDespachoDto {
  /** Claves S3 de las imágenes capturadas (ya subidas via presigned URL) */
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  imagenKeys: string[];

  /** ID del ciclo logístico activo para esta caja */
  @IsUUID()
  cicloId: string;

  /** ID del operador de bodega que realiza la captura */
  @IsUUID()
  operadorId: string;
}
