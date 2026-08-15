import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { Usuario } from '../entities/usuario.entity';
import { RolUsuario } from '@control-existencias/shared';

describe('AuthService', () => {
  let service: AuthService;
  let usuarioRepository: Record<string, jest.Mock>;
  let jwtService: { signAsync: jest.Mock; verify: jest.Mock };

  beforeEach(async () => {
    usuarioRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
    };

    jwtService = {
      signAsync: jest.fn(),
      verify: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(Usuario),
          useValue: usuarioRepository,
        },
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: string) => {
              const config: Record<string, string> = {
                JWT_SECRET: 'test-secret',
                JWT_EXPIRATION: '15m',
                JWT_REFRESH_SECRET: 'test-refresh-secret',
                JWT_REFRESH_EXPIRATION: '7d',
              };
              return config[key] ?? defaultValue;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    const registerDto = {
      email: 'operador@hospital.cl',
      password: 'SecurePass123!',
      nombre: 'Carlos',
      apellido: 'Ramírez',
      rol: RolUsuario.BODEGA,
      poolAsignado: 'BODEGA',
    };

    it('should register a new user and return tokens', async () => {
      usuarioRepository.findOne.mockResolvedValue(null);
      usuarioRepository.create.mockReturnValue({
        id: 'uuid-123',
        email: registerDto.email,
        nombre: registerDto.nombre,
        apellido: registerDto.apellido,
        rol: registerDto.rol,
        poolAsignado: registerDto.poolAsignado,
        activo: true,
      });
      usuarioRepository.save.mockResolvedValue({
        id: 'uuid-123',
        email: registerDto.email,
        nombre: registerDto.nombre,
        apellido: registerDto.apellido,
        rol: registerDto.rol,
        poolAsignado: registerDto.poolAsignado,
        activo: true,
      });
      usuarioRepository.update.mockResolvedValue({ affected: 1 });
      jwtService.signAsync
        .mockResolvedValueOnce('access-token-mock')
        .mockResolvedValueOnce('refresh-token-mock');

      const result = await service.register(registerDto);

      expect(result).toEqual({
        accessToken: 'access-token-mock',
        refreshToken: 'refresh-token-mock',
      });
      expect(usuarioRepository.findOne).toHaveBeenCalledWith({
        where: { email: registerDto.email },
      });
      expect(usuarioRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: registerDto.email,
          nombre: registerDto.nombre,
          apellido: registerDto.apellido,
          rol: registerDto.rol,
          poolAsignado: registerDto.poolAsignado,
          activo: true,
        }),
      );
    });

    it('should throw ConflictException if email already exists', async () => {
      usuarioRepository.findOne.mockResolvedValue({ id: 'existing-user' });

      await expect(service.register(registerDto)).rejects.toThrow(ConflictException);
    });

    it('should hash the password before saving', async () => {
      usuarioRepository.findOne.mockResolvedValue(null);
      usuarioRepository.create.mockImplementation((data) => data);
      usuarioRepository.save.mockImplementation((data) => ({
        ...data,
        id: 'uuid-123',
      }));
      usuarioRepository.update.mockResolvedValue({ affected: 1 });
      jwtService.signAsync.mockResolvedValue('token');

      await service.register(registerDto);

      const createCall = usuarioRepository.create.mock.calls[0][0];
      expect(createCall.passwordHash).toBeDefined();
      expect(createCall.passwordHash).not.toBe(registerDto.password);
      const isHashed = await bcrypt.compare(registerDto.password, createCall.passwordHash);
      expect(isHashed).toBe(true);
    });
  });

  describe('login', () => {
    const loginDto = { email: 'operador@hospital.cl', password: 'SecurePass123!' };

    it('should return tokens for valid credentials', async () => {
      const passwordHash = await bcrypt.hash(loginDto.password, 10);
      usuarioRepository.findOne.mockResolvedValue({
        id: 'uuid-123',
        email: loginDto.email,
        passwordHash,
        nombre: 'Carlos',
        apellido: 'Ramírez',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        activo: true,
      });
      usuarioRepository.update.mockResolvedValue({ affected: 1 });
      jwtService.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      const result = await service.login(loginDto);

      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });

    it('should throw UnauthorizedException for non-existent email', async () => {
      usuarioRepository.findOne.mockResolvedValue(null);

      await expect(service.login(loginDto)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for wrong password', async () => {
      const passwordHash = await bcrypt.hash('different-password', 10);
      usuarioRepository.findOne.mockResolvedValue({
        id: 'uuid-123',
        email: loginDto.email,
        passwordHash,
        activo: true,
      });

      await expect(service.login(loginDto)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException for inactive user', async () => {
      const passwordHash = await bcrypt.hash(loginDto.password, 10);
      usuarioRepository.findOne.mockResolvedValue({
        id: 'uuid-123',
        email: loginDto.email,
        passwordHash,
        activo: false,
      });

      await expect(service.login(loginDto)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('refreshToken', () => {
    it('should return new tokens for valid refresh token', async () => {
      const refreshToken = 'valid-refresh-token';
      const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

      jwtService.verify.mockReturnValue({
        sub: 'uuid-123',
        email: 'operador@hospital.cl',
        rol: RolUsuario.BODEGA,
      });
      usuarioRepository.findOne.mockResolvedValue({
        id: 'uuid-123',
        email: 'operador@hospital.cl',
        nombre: 'Carlos',
        apellido: 'Ramírez',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        activo: true,
        refreshTokenHash,
      });
      usuarioRepository.update.mockResolvedValue({ affected: 1 });
      jwtService.signAsync
        .mockResolvedValueOnce('new-access-token')
        .mockResolvedValueOnce('new-refresh-token');

      const result = await service.refreshToken(refreshToken);

      expect(result).toEqual({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
      });
    });

    it('should throw UnauthorizedException for invalid refresh token', async () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('invalid token');
      });

      await expect(service.refreshToken('bad-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for inactive user', async () => {
      jwtService.verify.mockReturnValue({ sub: 'uuid-123' });
      usuarioRepository.findOne.mockResolvedValue(null);

      await expect(service.refreshToken('some-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if no active session exists', async () => {
      jwtService.verify.mockReturnValue({ sub: 'uuid-123' });
      usuarioRepository.findOne.mockResolvedValue({
        id: 'uuid-123',
        activo: true,
        refreshTokenHash: null,
      });

      await expect(service.refreshToken('some-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('validateUser', () => {
    it('should return user if active', async () => {
      const user = { id: 'uuid-123', email: 'test@test.cl', activo: true };
      usuarioRepository.findOne.mockResolvedValue(user);

      const result = await service.validateUser('uuid-123');

      expect(result).toEqual(user);
      expect(usuarioRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'uuid-123', activo: true },
      });
    });

    it('should return null if user not found or inactive', async () => {
      usuarioRepository.findOne.mockResolvedValue(null);

      const result = await service.validateUser('non-existent');

      expect(result).toBeNull();
    });
  });
});
