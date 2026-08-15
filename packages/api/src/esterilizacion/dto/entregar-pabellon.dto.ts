import { IsUUID, IsNotEmpty, IsArray, IsString, IsOptional } from 'class-validator';

/**
 * DTO para entregar la caja esterilizada a pabellón.
 * Requiere firma digital de salida.
 * Body del endpoint POST /esterilizacion/:cajaId/entregar-pabellon
 *
 * Requirements: 5.6
 */
export class EntregarPabellonDto {
  /** ID del ciclo logístico activo */
  @IsUUID()
  @IsNotEmpty()
  cicloId: string;

  /** ID del operador que firma la salida hacia pabellón */
  @IsUUID()
  @IsNotEmpty()
  operadorId: string;

  /** IDs de los items confirmados en la caja al momento de entregar */
  @IsArray()
  @IsString({ each: true })
  itemsConfirmados: string[];

  /** ID del registro fotográfico de referencia (si se tomó foto post-esterilización) */
  @IsOptional()
  @IsUUID()
  registroFotograficoId?: string;
}
