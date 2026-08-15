import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { JwtPayload } from '../interfaces';

/**
 * Middleware de auditoría que registra cada acción con la identidad del operador.
 * Captura: operador (sub + nombre), método HTTP, ruta, timestamp y pool asignado.
 *
 * Se aplica globalmente o por ruta para mantener un log de auditoría
 * de todas las operaciones realizadas en el sistema.
 */
@Injectable()
export class AuditMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Audit');

  use(req: Request, _res: Response, next: NextFunction): void {
    const user = (req as Request & { user?: JwtPayload }).user;
    const timestamp = new Date().toISOString();
    const method = req.method;
    const path = req.originalUrl || req.url;

    if (user) {
      this.logger.log(
        `[${timestamp}] Operador: ${user.nombre} ${user.apellido} (${user.sub}) | Rol: ${user.rol} | Pool: ${user.poolAsignado} | ${method} ${path}`,
      );
    } else {
      this.logger.log(
        `[${timestamp}] Operador: anónimo | ${method} ${path}`,
      );
    }

    next();
  }
}
