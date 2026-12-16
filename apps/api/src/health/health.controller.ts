import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async checkHealth(@Res() response: Response): Promise<void> {
    const dbHealthy = await this.prisma.isDatabaseHealthy();
    const statusCode = dbHealthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;

    response.status(statusCode).json({
      status: dbHealthy ? 'ok' : 'degraded',
      service: 'talent-hunt-api',
      database: dbHealthy ? 'connected' : 'disconnected',
      ...(dbHealthy ? {} : { error: 'Database connection unavailable.' }),
      timestamp: new Date().toISOString(),
    });
  }
}
