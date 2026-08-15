import { Injectable } from '@nestjs/common';
import { MessagingService } from './messaging.service';

export interface HealthCheckResult {
  status: 'up' | 'down';
  details: {
    connected: boolean;
    channelCount: number;
  };
}

/**
 * Health check indicator for RabbitMQ connection.
 * Can be integrated with @nestjs/terminus or used standalone.
 */
@Injectable()
export class MessagingHealthIndicator {
  constructor(private readonly messagingService: MessagingService) {}

  /**
   * Check RabbitMQ connection health.
   */
  check(): HealthCheckResult {
    const status = this.messagingService.getConnectionStatus();

    return {
      status: status.connected ? 'up' : 'down',
      details: status,
    };
  }

  /**
   * Returns true if RabbitMQ is connected and healthy.
   */
  isHealthy(): boolean {
    return this.messagingService.isConnected();
  }
}
