import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';

@Controller('health')
export class HealthController {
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
    // Database readiness probe will be wired in Phase 3 when PrismaService is added
    const dbReady = true;
    if (!dbReady) {
      throw new ServiceUnavailableException({
        message: 'Database connection is not ready.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }

    return {
      status: 'ready',
      database: 'pending_prisma_phase_3',
      timestamp: new Date().toISOString(),
    };
  }
}
