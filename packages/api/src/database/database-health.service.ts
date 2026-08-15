import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class DatabaseHealthService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async isHealthy(): Promise<{ status: string; message: string }> {
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'healthy', message: 'Database connection is active' };
    } catch (error) {
      return {
        status: 'unhealthy',
        message: `Database connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  async getConnectionInfo(): Promise<{
    isConnected: boolean;
    database: string;
    host: string;
  }> {
    const options = this.dataSource.options as {
      database?: string;
      host?: string;
    };
    return {
      isConnected: this.dataSource.isInitialized,
      database: options.database || 'unknown',
      host: options.host || 'unknown',
    };
  }
}
