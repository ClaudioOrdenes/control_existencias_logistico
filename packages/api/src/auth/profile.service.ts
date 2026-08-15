import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from '../entities/usuario.entity';
import { OperadorFirmaDataDto } from './dto';
import { JwtPayload } from './interfaces';

/**
 * Servicio de perfil de operador.
 * Proporciona acceso a datos del usuario autenticado y genera
 * la estructura de identidad necesaria para firmas digitales.
 */
@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
  ) {}

  /**
   * Obtiene el perfil completo del operador desde la base de datos.
   * @throws NotFoundException si el usuario no existe o está desactivado
   */
  async getProfile(userId: string): Promise<Omit<Usuario, 'passwordHash' | 'refreshTokenHash'>> {
    const usuario = await this.usuarioRepository.findOne({
      where: { id: userId, activo: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Excluir campos sensibles
    const { passwordHash, refreshTokenHash, ...profile } = usuario;
    return profile;
  }

  /**
   * Genera los datos de identidad del operador necesarios para firma digital.
   * Estos datos se vinculan criptográficamente en cada punto de transferencia BPMN.
   */
  getFirmaData(payload: JwtPayload): OperadorFirmaDataDto {
    const firmaData = new OperadorFirmaDataDto();
    firmaData.operadorId = payload.sub;
    firmaData.nombre = payload.nombre;
    firmaData.apellido = payload.apellido;
    firmaData.rol = payload.rol;
    firmaData.poolAsignado = payload.poolAsignado;
    firmaData.email = payload.email;
    return firmaData;
  }
}
