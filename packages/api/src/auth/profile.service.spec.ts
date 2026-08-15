import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { Usuario } from '../entities/usuario.entity';
import { RolUsuario } from '@control-existencias/shared';
import { JwtPayload } from './interfaces';

describe('ProfileService', () => {
  let service: ProfileService;
  let usuarioRepository: Record<string, jest.Mock>;

  const mockUsuario: Usuario = {
    id: 'uuid-123',
    email: 'operador@hospital.cl',
    passwordHash: '$2b$10$hashedpassword',
    nombre: 'Carlos',
    apellido: 'Ramírez',
    rol: RolUsuario.BODEGA,
    poolAsignado: 'BODEGA',
    activo: true,
    refreshTokenHash: '$2b$10$hashedrefreshtoken',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };

  beforeEach(async () => {
    usuarioRepository = {
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfileService,
        {
          provide: getRepositoryToken(Usuario),
          useValue: usuarioRepository,
        },
      ],
    }).compile();

    service = module.get<ProfileService>(ProfileService);
  });

  describe('getProfile', () => {
    it('should return user profile without sensitive fields', async () => {
      usuarioRepository.findOne.mockResolvedValue(mockUsuario);

      const result = await service.getProfile('uuid-123');

      expect(result).toEqual({
        id: 'uuid-123',
        email: 'operador@hospital.cl',
        nombre: 'Carlos',
        apellido: 'Ramírez',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        activo: true,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
      });
      expect(result).not.toHaveProperty('passwordHash');
      expect(result).not.toHaveProperty('refreshTokenHash');
    });

    it('should query for active user by id', async () => {
      usuarioRepository.findOne.mockResolvedValue(mockUsuario);

      await service.getProfile('uuid-123');

      expect(usuarioRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'uuid-123', activo: true },
      });
    });

    it('should throw NotFoundException if user not found', async () => {
      usuarioRepository.findOne.mockResolvedValue(null);

      await expect(service.getProfile('non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException for inactive user', async () => {
      usuarioRepository.findOne.mockResolvedValue(null); // query includes activo: true

      await expect(service.getProfile('inactive-user')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getFirmaData', () => {
    const mockPayload: JwtPayload = {
      sub: 'uuid-456',
      email: 'enfermera@hospital.cl',
      rol: RolUsuario.PABELLON,
      poolAsignado: 'PABELLON',
      nombre: 'María',
      apellido: 'González',
    };

    it('should return OperadorFirmaDataDto with correct fields', () => {
      const result = service.getFirmaData(mockPayload);

      expect(result).toEqual({
        operadorId: 'uuid-456',
        nombre: 'María',
        apellido: 'González',
        rol: RolUsuario.PABELLON,
        poolAsignado: 'PABELLON',
        email: 'enfermera@hospital.cl',
      });
    });

    it('should map sub to operadorId', () => {
      const result = service.getFirmaData(mockPayload);

      expect(result.operadorId).toBe(mockPayload.sub);
    });

    it('should preserve all identity fields for digital signature binding', () => {
      const result = service.getFirmaData(mockPayload);

      // All fields required for cryptographic binding of operator identity
      expect(result.operadorId).toBeDefined();
      expect(result.nombre).toBeDefined();
      expect(result.apellido).toBeDefined();
      expect(result.rol).toBeDefined();
      expect(result.poolAsignado).toBeDefined();
      expect(result.email).toBeDefined();
    });
  });
});
