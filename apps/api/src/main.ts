import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';
import type { EnvConfig } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService<EnvConfig, true>);

  const port = configService.get('PORT', { infer: true });
  const frontendOrigin = configService.get('FRONTEND_ORIGIN', { infer: true });
  const emailProvider = configService.get('EMAIL_PROVIDER', { infer: true });
  const smtpHost = configService.get('SMTP_HOST', { infer: true }) ?? 'unset';
  const smtpPort = configService.get('SMTP_PORT', { infer: true });
  const smtpSecure = configService.get('SMTP_SECURE', { infer: true });
  const hasSmtpUser = Boolean(configService.get('SMTP_USER', { infer: true }));
  const hasSmtpPass = Boolean(configService.get('SMTP_PASS', { infer: true }));
  const hasEmailFrom = Boolean(configService.get('EMAIL_FROM', { infer: true }));
  const nodeEnv = configService.get('NODE_ENV', { infer: true });

  app.enableShutdownHooks();
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: frontendOrigin,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  await app.listen(port);
  Logger.log(`Talent Hunt API listening on http://localhost:${port}/api`, 'Bootstrap');
  Logger.log(
    `Email config: EMAIL_PROVIDER=${emailProvider}, SMTP_HOST=${smtpHost}, SMTP_PORT=${smtpPort}, SMTP_SECURE=${smtpSecure}, SMTP_USER_PRESENT=${hasSmtpUser}, SMTP_PASS_PRESENT=${hasSmtpPass}, EMAIL_FROM_PRESENT=${hasEmailFrom}, NODE_ENV=${nodeEnv}`,
    'Bootstrap',
  );
}

void bootstrap();
