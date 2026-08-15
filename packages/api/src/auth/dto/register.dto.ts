import { RolUsuario } from '@control-existencias/shared';

export class RegisterDto {
  email!: string;
  password!: string;
  nombre!: string;
  apellido!: string;
  rol!: RolUsuario;
  poolAsignado!: string;
}
