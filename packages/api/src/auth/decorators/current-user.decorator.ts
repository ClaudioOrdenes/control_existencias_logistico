import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { JwtPayload } from '../interfaces';

/**
 * Decorador de parámetro que extrae el usuario autenticado del request.
 * Passport inyecta el payload JWT validado en request.user.
 *
 * @example
 * @Get('/perfil')
 * getPerfil(@CurrentUser() user: JwtPayload) {
 *   return user;
 * }
 *
 * @example
 * @Get('/mi-email')
 * getEmail(@CurrentUser('email') email: string) {
 *   return email;
 * }
 */
export const CurrentUser = createParamDecorator(
  (data: keyof JwtPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as JwtPayload;

    if (data) {
      return user?.[data];
    }

    return user;
  },
);
