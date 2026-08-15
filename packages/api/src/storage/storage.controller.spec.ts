import { Test, TestingModule } from '@nestjs/testing';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';
import { PuntoControl } from './storage.constants';

describe('StorageController', () => {
  let controller: StorageController;
  let storageService: StorageService;

  const mockStorageService = {
    generatePresignedUploadUrl: jest.fn().mockResolvedValue({
      url: 'https://s3.example.com/upload-url',
      key: 'BODEGA_SALIDA/caja-123/ciclo-456/1234567890.jpg',
      expiresIn: 900,
    }),
    generatePresignedDownloadUrl: jest.fn().mockResolvedValue({
      url: 'https://s3.example.com/download-url',
      key: 'BODEGA_SALIDA/caja-123/ciclo-456/1234567890.jpg',
      expiresIn: 3600,
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StorageController],
      providers: [
        {
          provide: StorageService,
          useValue: mockStorageService,
        },
      ],
    }).compile();

    controller = module.get<StorageController>(StorageController);
    storageService = module.get<StorageService>(StorageService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('POST /storage/presigned-url', () => {
    it('should return upload URL with key and expiration', async () => {
      const dto = {
        puntoControl: PuntoControl.BODEGA_SALIDA,
        cajaId: 'caja-123',
        cicloId: 'ciclo-456',
      };

      const result = await controller.getPresignedUploadUrl(dto);

      expect(result).toEqual({
        uploadUrl: 'https://s3.example.com/upload-url',
        key: 'BODEGA_SALIDA/caja-123/ciclo-456/1234567890.jpg',
        expiresIn: 900,
      });
      expect(mockStorageService.generatePresignedUploadUrl).toHaveBeenCalledWith(
        PuntoControl.BODEGA_SALIDA,
        'caja-123',
        'ciclo-456',
        'image/jpeg',
      );
    });

    it('should pass custom contentType when provided', async () => {
      const dto = {
        puntoControl: PuntoControl.PABELLON_POST_CIRUGIA,
        cajaId: 'caja-789',
        cicloId: 'ciclo-101',
        contentType: 'image/png',
      };

      await controller.getPresignedUploadUrl(dto);

      expect(mockStorageService.generatePresignedUploadUrl).toHaveBeenCalledWith(
        PuntoControl.PABELLON_POST_CIRUGIA,
        'caja-789',
        'ciclo-101',
        'image/png',
      );
    });
  });

  describe('GET /storage/download-url', () => {
    it('should return download URL for a given key', async () => {
      const key = 'BODEGA_SALIDA/caja-123/ciclo-456/1234567890.jpg';
      const result = await controller.getPresignedDownloadUrl(key);

      expect(result).toEqual({
        downloadUrl: 'https://s3.example.com/download-url',
        key,
        expiresIn: 3600,
      });
      expect(mockStorageService.generatePresignedDownloadUrl).toHaveBeenCalledWith(key);
    });
  });
});
