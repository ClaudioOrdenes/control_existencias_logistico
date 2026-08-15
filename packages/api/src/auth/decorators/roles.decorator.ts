import { SetMetadata } from '@nestjs/common';
import { RolUsuario } from '@control-existencias/shared';

export const ROLES_KEY = 'roles';

/**
 * Decorador que asigna roles requeridos a un endpoint.
 * Usado en conjunto con RolesGuard para restringir acceso por pool.
 *
 * @example
 * @Roles(RolUsuario.BODEGA, RolUsuario.ADMIN)
 * @Get('/despachos')
 * getDespachos() { ... }
 */
export const Roles = (...roles: RolUsuario[]) => SetMetadata(ROLES_KEY, roles);
