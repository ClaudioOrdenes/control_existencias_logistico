import { IsBoolean, IsNotEmpty } from 'class-validator';

/**
 * DTO para la respuesta del médico sobre una caja incompleta.
 *
 * Requirements: 2.2, 2.3
 */
export class RespuestaMedicoDto {
  /**
   * true = el médico acepta la caja incompleta
   * false = el médico rechaza la caja incompleta
   */
  @IsBoolean()
  @IsNotEmpty()
  acepta!: boolean;
}
