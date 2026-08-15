import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';
import {
  PuntoControl,
  PRESIGNED_UPLOAD_EXPIRATION_SECONDS,
  PRESIGNED_DOWNLOAD_EXPIRATION_SECONDS,
} from './storage.constants';

// Mock the AWS SDK
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockResolvedValue({}),
  })),
  PutObjectCommand: jest.fn().mockImplementation((params) => params),
  GetObjectCommand: jest.fn().mockImplementation((params) => params),
  DeleteObjectCommand: jest.fn().mockImplementation((params) => params),
}));

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockResolvedValue('https://s3.example.com/presigned-url'),
}));

describe('StorageService', () => {
  let service: StorageService;
  let configService: ConfigService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StorageService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: string) => {
              const config: Record<string, string> = {
                AWS_REGION: 'us-east-1',
                AWS_ACCESS_KEY_ID: 'test-key-id',
                AWS_SECRET_ACCESS_KEY: 'test-secret-key',
                S3_BUCKET_NAME: 'test-bucket',
              };
              return config[key] || defaultValue;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<StorageService>(StorageService);
    configService = module.get<ConfigService>(ConfigService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generateS3Key', () => {
    it('should generate key in format {puntoControl}/{cajaId}/{cicloId}/{timestamp}.{ext}', () => {
      const key = service.generateS3Key(
        PuntoControl.BODEGA_SALIDA,
        'caja-123',
        'ciclo-456',
      );

      expect(key).toMatch(
        /^BODEGA_SALIDA\/caja-123\/ciclo-456\/\d+\.jpg$/,
      );
    });

    it('should use custom extension when provided', () => {
      const key = service.generateS3Key(
        PuntoControl.PABELLON_RECEPCION,
        'caja-789',
        'ciclo-101',
        'png',
      );

      expect(key).toMatch(
        /^PABELLON_RECEPCION\/caja-789\/ciclo-101\/\d+\.png$/,
      );
    });

    it('should generate unique keys for each control point', () => {
      const controlPoints = Object.values(PuntoControl);

      const keys = controlPoints.map((cp) =>
        service.generateS3Key(cp, 'caja-1', 'ciclo-1'),
      );

      const prefixes = keys.map((k) => k.split('/')[0]);
      expect(new Set(prefixes).size).toBe(controlPoints.length);
    });
  });

  describe('generatePresignedUploadUrl', () => {
    it('should return a presigned URL with key and expiration', async () => {
      const result = await service.generatePresignedUploadUrl(
        PuntoControl.BODEGA_SALIDA,
        'caja-123',
        'ciclo-456',
      );

      expect(result.url).toBe('https://s3.example.com/presigned-url');
      expect(result.key).toMatch(/^BODEGA_SALIDA\/caja-123\/ciclo-456\/\d+\.jpg$/);
      expect(result.expiresIn).toBe(PRESIGNED_UPLOAD_EXPIRATION_SECONDS);
    });

    it('should use custom content type for extension', async () => {
      const result = await service.generatePresignedUploadUrl(
        PuntoControl.ESTERILIZACION_RECEPCION,
        'caja-123',
        'ciclo-456',
        'image/png',
      );

      expect(result.key).toMatch(/\.png$/);
    });

    it('should use custom expiration when provided', async () => {
      const customExpiry = 300; // 5 minutes
      const result = await service.generatePresignedUploadUrl(
        PuntoControl.BODEGA_SALIDA,
        'caja-123',
        'ciclo-456',
        'image/jpeg',
        customExpiry,
      );

      expect(result.expiresIn).toBe(customExpiry);
    });
  });

  describe('generatePresignedDownloadUrl', () => {
    it('should return a presigned download URL', async () => {
      const key = 'BODEGA_SALIDA/caja-123/ciclo-456/1234567890.jpg';
      const result = await service.generatePresignedDownloadUrl(key);

      expect(result.url).toBe('https://s3.example.com/presigned-url');
      expect(result.key).toBe(key);
      expect(result.expiresIn).toBe(PRESIGNED_DOWNLOAD_EXPIRATION_SECONDS);
    });

    it('should use custom expiration for downloads', async () => {
      const customExpiry = 120;
      const result = await service.generatePresignedDownloadUrl(
        'some/key.jpg',
        customExpiry,
      );

      expect(result.expiresIn).toBe(customExpiry);
    });
  });

  describe('deleteObject', () => {
    it('should call S3 delete without throwing', async () => {
      await expect(
        service.deleteObject('BODEGA_SALIDA/caja-123/ciclo-456/123.jpg'),
      ).resolves.toBeUndefined();
    });
  });
});
