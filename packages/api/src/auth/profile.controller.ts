import { Controller, Get, UseGuards } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { JwtAuthGuard } from './guards';
import { CurrentUser } from './decorators';
import { JwtPayload } from './interfaces';
import { OperadorFirmaDataDto } from './dto';

/**
 * Controller de perfil de operador.
 * Expone endpoints protegidos por JWT para acceder a datos del usuario
 * autenticado y obtener la estructura de identidad para firmas digitales.
 */
@Controller('auth/profile')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  /**
   * GET /auth/profile
   * Retorna el perfil completo del operador autenticado (sin campos sensibles).
   */
  @Get()
  async getProfile(@CurrentUser() user: JwtPayload) {
    return this.profileService.getProfile(user.sub);
  }

  /**
   * GET /auth/profile/firma-data
   * Retorna los datos del operador necesarios para firma digital:
   * {operadorId, nombre, apellido, rol, poolAsignado, email}
   */
  @Get('firma-data')
  getFirmaData(@CurrentUser() user: JwtPayload): OperadorFirmaDataDto {
    return this.profileService.getFirmaData(user);
  }
}
