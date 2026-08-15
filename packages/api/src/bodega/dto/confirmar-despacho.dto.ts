import { IsString, IsUUID, IsOptional, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO para un ajuste manual realizado por el operador sobre los items identificados.
 */
export class AjusteManualDto {
  /** ID del item sobre el que se aplica el ajuste */
  @IsUUID()
  itemId: string;

  /** Acción del ajuste (agregar, remover, corregir_lateralidad, corregir_medida) */
  @IsString()
  accion: string;

  /** Detalle o justificación del ajuste */
  @IsString()
  detalle: string;
}

/**
 * DTO para confirmar el despacho de una caja quirúrgica.
 * Incluye el registro fotográfico analizado, la identidad del operador
 * y ajustes manuales opcionales.
 *
 * Requirements: 4.5, 4.6
 */
export class ConfirmarDespachoDto {
  /** ID del registro fotográfico que fue analizado por IA */
  @IsUUID()
  registroFotograficoId: string;

  /** ID del operador que firma la salida */
  @IsUUID()
  operadorId: string;

  /** Ajustes manuales opcionales sobre los items identificados */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AjusteManualDto)
  ajustesManuales?: AjusteManualDto[];
}
