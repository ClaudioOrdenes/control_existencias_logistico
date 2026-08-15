import { Controller, Post, Body, Get, Query } from '@nestjs/common';
import { StorageService } from './storage.service';
import { PresignedUrlRequestDto } from './dto/presigned-url-request.dto';

@Controller('storage')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  /**
   * POST /storage/presigned-url
   * Genera una presigned URL para subir una imagen desde la app móvil.
   */
  @Post('presigned-url')
  async getPresignedUploadUrl(@Body() dto: PresignedUrlRequestDto) {
    const result = await this.storageService.generatePresignedUploadUrl(
      dto.puntoControl,
      dto.cajaId,
      dto.cicloId,
      dto.contentType || 'image/jpeg',
    );

    return {
      uploadUrl: result.url,
      key: result.key,
      expiresIn: result.expiresIn,
    };
  }

  /**
   * GET /storage/download-url?key=...
   * Genera una presigned URL para descargar una imagen existente.
   */
  @Get('download-url')
  async getPresignedDownloadUrl(@Query('key') key: string) {
    const result = await this.storageService.generatePresignedDownloadUrl(key);

    return {
      downloadUrl: result.url,
      key: result.key,
      expiresIn: result.expiresIn,
    };
  }
}
