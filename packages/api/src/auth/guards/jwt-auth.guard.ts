import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Guard de autenticación JWT.
 * Protege endpoints requiriendo un Bearer token válido.
 * El payload decodificado se inyecta en request.user.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
