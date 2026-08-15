import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolUsuario } from '@control-existencias/shared';
import { ROLES_KEY } from '../decorators';
import { JwtPayload } from '../interfaces';

/**
 * Guard de autorización que verifica que el usuario autenticado
 * posea uno de los roles requeridos por el endpoint.
 *
 * El rol ADMIN siempre tiene acceso a cualquier endpoint protegido con @Roles().
 *
 * Si no se define @Roles() en el handler o el controlador, el guard permite el acceso
 * (no hay restricción de roles, solo de autenticación).
 *
 * @example
 * @UseGuards(JwtAuthGuard, RolesGuard)
 * @Roles(RolUsuario.BODEGA)
 * @Get('/despachos')
 * getDespachos() { ... }
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RolUsuario[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Si no hay roles definidos, permitir acceso (solo necesita autenticación)
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as JwtPayload;

    if (!user || !user.rol) {
      return false;
    }

    // ADMIN siempre tiene acceso
    if (user.rol === RolUsuario.ADMIN) {
      return true;
    }

    return requiredRoles.includes(user.rol);
  }
}
