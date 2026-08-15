import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  PuntoControl,
  PRESIGNED_UPLOAD_EXPIRATION_SECONDS,
  PRESIGNED_DOWNLOAD_EXPIRATION_SECONDS,
} from './storage.constants';

export interface PresignedUrlResult {
  url: string;
  key: string;
  expiresIn: number;
}

@Injectable()
export class StorageService {
  private readonly s3Client: S3Client;
  private readonly bucketName: string;

  constructor(private readonly configService: ConfigService) {
    this.s3Client = new S3Client({
      region: this.configService.get<string>('AWS_REGION', 'us-east-1'),
      credentials: {
        accessKeyId: this.configService.get<string>('AWS_ACCESS_KEY_ID', ''),
        secretAccessKey: this.configService.get<string>(
          'AWS_SECRET_ACCESS_KEY',
          '',
        ),
      },
    });

    this.bucketName = this.configService.get<string>(
      'S3_BUCKET_NAME',
      'surgical-box-images',
    );
  }

  /**
   * Genera la key S3 organizada por punto de control:
   * {puntoControl}/{cajaId}/{cicloId}/{timestamp}.jpg
   */
  generateS3Key(
    puntoControl: PuntoControl,
    cajaId: string,
    cicloId: string,
    extension = 'jpg',
  ): string {
    const timestamp = Date.now();
    return `${puntoControl}/${cajaId}/${cicloId}/${timestamp}.${extension}`;
  }

  /**
   * Genera una presigned URL para subir una imagen desde la app móvil.
   * Expira por defecto en 15 minutos.
   */
  async generatePresignedUploadUrl(
    puntoControl: PuntoControl,
    cajaId: string,
    cicloId: string,
    contentType = 'image/jpeg',
    expiresIn = PRESIGNED_UPLOAD_EXPIRATION_SECONDS,
  ): Promise<PresignedUrlResult> {
    const key = this.generateS3Key(
      puntoControl,
      cajaId,
      cicloId,
      this.getExtensionFromContentType(contentType),
    );

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    const url = await getSignedUrl(this.s3Client, command, { expiresIn });

    return { url, key, expiresIn };
  }

  /**
   * Genera una presigned URL para descargar una imagen.
   * Expira por defecto en 60 minutos.
   */
  async generatePresignedDownloadUrl(
    key: string,
    expiresIn = PRESIGNED_DOWNLOAD_EXPIRATION_SECONDS,
  ): Promise<PresignedUrlResult> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    const url = await getSignedUrl(this.s3Client, command, { expiresIn });

    return { url, key, expiresIn };
  }

  /**
   * Elimina un objeto del bucket S3.
   */
  async deleteObject(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    await this.s3Client.send(command);
  }

  private getExtensionFromContentType(contentType: string): string {
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    return map[contentType] || 'jpg';
  }
}
