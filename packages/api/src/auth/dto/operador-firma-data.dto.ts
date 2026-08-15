import { RolUsuario } from '@control-existencias/shared';

/**
 * DTO con los datos del operador necesarios para firma digital.
 * Se vincula criptográficamente a la identidad del operador en cada punto de transferencia BPMN.
 */
export class OperadorFirmaDataDto {
  /** ID único del operador (UUID) */
  operadorId!: string;

  /** Nombre del operador */
  nombre!: string;

  /** Apellido del operador */
  apellido!: string;

  /** Rol del operador en el sistema (corresponde al pool BPMN) */
  rol!: RolUsuario;

  /** Pool asignado al operador */
  poolAsignado!: string;

  /** Email corporativo del operador */
  email!: string;
}
