import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Usuario } from '../entities/usuario.entity';
import { RegisterDto, LoginDto } from './dto';
import { JwtPayload } from './interfaces';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Registra un nuevo usuario en el sistema.
   * @throws ConflictException si el email ya está registrado
   */
  async register(dto: RegisterDto): Promise<{ accessToken: string; refreshToken: string }> {
    const existingUser = await this.usuarioRepository.findOne({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new ConflictException('El email ya está registrado');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const usuario = this.usuarioRepository.create({
      email: dto.email,
      passwordHash,
      nombre: dto.nombre,
      apellido: dto.apellido,
      rol: dto.rol,
      poolAsignado: dto.poolAsignado,
      activo: true,
    });

    const savedUser = await this.usuarioRepository.save(usuario);
    const tokens = await this.generateTokens(savedUser);
    await this.updateRefreshTokenHash(savedUser.id, tokens.refreshToken);

    return tokens;
  }

  /**
   * Autentica un usuario con email y contraseña.
   * @throws UnauthorizedException si las credenciales son inválidas
   */
  async login(dto: LoginDto): Promise<{ accessToken: string; refreshToken: string }> {
    const usuario = await this.usuarioRepository.findOne({
      where: { email: dto.email },
    });

    if (!usuario) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (!usuario.activo) {
      throw new ForbiddenException('Usuario desactivado');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, usuario.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const tokens = await this.generateTokens(usuario);
    await this.updateRefreshTokenHash(usuario.id, tokens.refreshToken);

    return tokens;
  }

  /**
   * Genera un nuevo par de tokens (access + refresh) a partir de un refresh token válido.
   * @throws UnauthorizedException si el refresh token es inválido o expirado
   */
  async refreshToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET', 'default-refresh-secret'),
      });
    } catch {
      throw new UnauthorizedException('Refresh token inválido o expirado');
    }

    const usuario = await this.usuarioRepository.findOne({
      where: { id: payload.sub },
    });

    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('Usuario no encontrado o desactivado');
    }

    if (!usuario.refreshTokenHash) {
      throw new UnauthorizedException('No hay sesión activa');
    }

    const isRefreshValid = await bcrypt.compare(refreshToken, usuario.refreshTokenHash);
    if (!isRefreshValid) {
      throw new UnauthorizedException('Refresh token no coincide');
    }

    const tokens = await this.generateTokens(usuario);
    await this.updateRefreshTokenHash(usuario.id, tokens.refreshToken);

    return tokens;
  }

  /**
   * Valida un usuario por su ID (usado internamente por JwtStrategy).
   */
  async validateUser(userId: string): Promise<Usuario | null> {
    return this.usuarioRepository.findOne({
      where: { id: userId, activo: true },
    });
  }

  /**
   * Genera access token y refresh token para un usuario.
   */
  private async generateTokens(usuario: Usuario): Promise<{ accessToken: string; refreshToken: string }> {
    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      poolAsignado: usuario.poolAsignado,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync({ ...payload }, {
        secret: this.configService.get<string>('JWT_SECRET', 'default-secret-change-me'),
        expiresIn: this.configService.get('JWT_EXPIRATION', '15m'),
      }),
      this.jwtService.signAsync({ ...payload }, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET', 'default-refresh-secret'),
        expiresIn: this.configService.get('JWT_REFRESH_EXPIRATION', '7d'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  /**
   * Almacena el hash del refresh token para validación posterior.
   */
  private async updateRefreshTokenHash(userId: string, refreshToken: string): Promise<void> {
    const hash = await bcrypt.hash(refreshToken, 10);
    await this.usuarioRepository.update(userId, { refreshTokenHash: hash });
  }
}
