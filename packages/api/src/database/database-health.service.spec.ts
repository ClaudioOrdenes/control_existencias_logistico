import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DatabaseHealthService } from './database-health.service';

describe('DatabaseHealthService', () => {
  let service: DatabaseHealthService;
  let mockDataSource: {
    query: jest.Mock;
    isInitialized: boolean;
    options: { database: string; host: string };
  };

  beforeEach(async () => {
    mockDataSource = {
      query: jest.fn(),
      isInitialized: true,
      options: { database: 'control_existencias', host: 'localhost' },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DatabaseHealthService,
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<DatabaseHealthService>(DatabaseHealthService);
  });

  describe('isHealthy', () => {
    it('should return healthy when database connection is active', async () => {
      mockDataSource.query.mockResolvedValue([{ '?column?': 1 }]);

      const result = await service.isHealthy();

      expect(result.status).toBe('healthy');
      expect(result.message).toBe('Database connection is active');
      expect(mockDataSource.query).toHaveBeenCalledWith('SELECT 1');
    });

    it('should return unhealthy when database connection fails', async () => {
      mockDataSource.query.mockRejectedValue(
        new Error('Connection refused'),
      );

      const result = await service.isHealthy();

      expect(result.status).toBe('unhealthy');
      expect(result.message).toContain('Connection refused');
    });
  });

  describe('getConnectionInfo', () => {
    it('should return connection info', async () => {
      const result = await service.getConnectionInfo();

      expect(result).toEqual({
        isConnected: true,
        database: 'control_existencias',
        host: 'localhost',
      });
    });

    it('should reflect disconnected state', async () => {
      mockDataSource.isInitialized = false;

      const result = await service.getConnectionInfo();

      expect(result.isConnected).toBe(false);
    });
  });
});
