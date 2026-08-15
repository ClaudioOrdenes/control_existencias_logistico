import { RolUsuario } from '@control-existencias/shared';

export interface JwtPayload {
  sub: string; // userId
  email: string;
  rol: RolUsuario;
  poolAsignado: string;
  nombre: string;
  apellido: string;
}
