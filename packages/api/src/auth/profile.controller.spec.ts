import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { RolUsuario } from '@control-existencias/shared';
import { JwtPayload } from './interfaces';
import { OperadorFirmaDataDto } from './dto';

describe('ProfileController', () => {
  let controller: ProfileController;
  let profileService: {
    getProfile: jest.Mock;
    getFirmaData: jest.Mock;
  };

  const mockPayload: JwtPayload = {
    sub: 'uuid-123',
    email: 'operador@hospital.cl',
    rol: RolUsuario.BODEGA,
    poolAsignado: 'BODEGA',
    nombre: 'Carlos',
    apellido: 'Ramírez',
  };

  beforeEach(async () => {
    profileService = {
      getProfile: jest.fn(),
      getFirmaData: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProfileController],
      providers: [
        {
          provide: ProfileService,
          useValue: profileService,
        },
      ],
    }).compile();

    controller = module.get<ProfileController>(ProfileController);
  });

  describe('GET /auth/profile', () => {
    it('should return user profile from service', async () => {
      const expectedProfile = {
        id: 'uuid-123',
        email: 'operador@hospital.cl',
        nombre: 'Carlos',
        apellido: 'Ramírez',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        activo: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      profileService.getProfile.mockResolvedValue(expectedProfile);

      const result = await controller.getProfile(mockPayload);

      expect(result).toEqual(expectedProfile);
      expect(profileService.getProfile).toHaveBeenCalledWith('uuid-123');
    });

    it('should pass user.sub as userId to service', async () => {
      profileService.getProfile.mockResolvedValue({});

      await controller.getProfile(mockPayload);

      expect(profileService.getProfile).toHaveBeenCalledWith(mockPayload.sub);
    });

    it('should propagate NotFoundException from service', async () => {
      profileService.getProfile.mockRejectedValue(
        new NotFoundException('Usuario no encontrado'),
      );

      await expect(controller.getProfile(mockPayload)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('GET /auth/profile/firma-data', () => {
    it('should return firma data from service', () => {
      const expectedFirmaData: OperadorFirmaDataDto = {
        operadorId: 'uuid-123',
        nombre: 'Carlos',
        apellido: 'Ramírez',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        email: 'operador@hospital.cl',
      };
      profileService.getFirmaData.mockReturnValue(expectedFirmaData);

      const result = controller.getFirmaData(mockPayload);

      expect(result).toEqual(expectedFirmaData);
    });

    it('should pass the full JWT payload to service', () => {
      profileService.getFirmaData.mockReturnValue({});

      controller.getFirmaData(mockPayload);

      expect(profileService.getFirmaData).toHaveBeenCalledWith(mockPayload);
    });

    it('should return data suitable for digital signature binding', () => {
      const firmaData: OperadorFirmaDataDto = {
        operadorId: 'uuid-123',
        nombre: 'Carlos',
        apellido: 'Ramírez',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        email: 'operador@hospital.cl',
      };
      profileService.getFirmaData.mockReturnValue(firmaData);

      const result = controller.getFirmaData(mockPayload);

      // Verify all fields necessary for cryptographic identity binding exist
      expect(result.operadorId).toBe('uuid-123');
      expect(result.nombre).toBe('Carlos');
      expect(result.apellido).toBe('Ramírez');
      expect(result.rol).toBe(RolUsuario.BODEGA);
      expect(result.poolAsignado).toBe('BODEGA');
      expect(result.email).toBe('operador@hospital.cl');
    });
  });
});
