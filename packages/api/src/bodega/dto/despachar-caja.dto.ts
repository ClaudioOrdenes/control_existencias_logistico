import { IsUUID, IsNotEmpty } from 'class-validator';

/**
 * DTO para despachar una caja desde bodega hacia el hospital.
 * Body del endpoint POST /bodega/despacho/:cajaId/despachar
 *
 * Requirements: 4.7, 5.1
 */
export class DespacharCajaDto {
  /** ID del ciclo logístico activo para esta caja */
  @IsUUID()
  @IsNotEmpty()
  cicloId: string;

  /** ID del registro de salida (registro fotográfico firmado) */
  @IsUUID()
  @IsNotEmpty()
  registroSalidaId: string;

  /** ID del operador que realiza el despacho */
  @IsUUID()
  @IsNotEmpty()
  operadorId: string;
}
