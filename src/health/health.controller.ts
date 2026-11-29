import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('live')
  getLiveness() {
    return {
      status: 'ok',
      service: 'ojtflow-backend',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async getReadiness() {
    const dbReady = await this.prisma.isHealthy();
    if (!dbReady) {
      throw new ServiceUnavailableException({
        message: 'Database connection is not ready.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }

    return {
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString(),
    };
  }
}
