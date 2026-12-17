import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { EnvConfig } from '../config/env';
import { buildEmailVerificationTemplate, buildPasswordResetTemplate } from './email.templates';

export type EmailTemplateKind = 'email_verification' | 'password_reset';
export type ActiveEmailProvider = 'disabled' | 'brevo_smtp' | 'smtp';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: EmailTemplateKind;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: ActiveEmailProvider;
  messageId?: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export type SmtpTransporterLike = Pick<Transporter, 'sendMail' | 'verify'>;
export type SmtpTransporterFactory = (options: nodemailer.TransportOptions) => SmtpTransporterLike;

export interface EmailProviderDiagnostics {
  emailProvider: ActiveEmailProvider;
  smtpHost: string | null;
  smtpPort: number;
  smtpSecure: boolean;
  hasSmtpUser: boolean;
  hasSmtpPass: boolean;
  hasEmailFrom: boolean;
  nodeEnv: 'development' | 'test' | 'production';
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private customTransport: EmailTransport | null = null;
  private smtpTransporterFactory: SmtpTransporterFactory | null = null;
  private cachedTransporter: SmtpTransporterLike | null = null;
  private cachedTransporterKey: string | null = null;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  setTransportForTesting(transport: EmailTransport | null): void {
    this.customTransport = transport;
  }

  setSmtpTransporterFactoryForTesting(factory: SmtpTransporterFactory | null): void {
    this.smtpTransporterFactory = factory;
    this.cachedTransporter = null;
    this.cachedTransporterKey = null;
  }

  getProviderDiagnostics(): EmailProviderDiagnostics {
    return {
      emailProvider: this.configService.get('EMAIL_PROVIDER', { infer: true }),
      smtpHost: this.configService.get('SMTP_HOST', { infer: true }) ?? null,
      smtpPort: this.configService.get('SMTP_PORT', { infer: true }),
      smtpSecure: this.configService.get('SMTP_SECURE', { infer: true }),
      hasSmtpUser: Boolean(this.configService.get('SMTP_USER', { infer: true })),
      hasSmtpPass: Boolean(this.configService.get('SMTP_PASS', { infer: true })),
      hasEmailFrom: Boolean(this.configService.get('EMAIL_FROM', { infer: true })),
      nodeEnv: this.configService.get('NODE_ENV', { infer: true }),
    };
  }

  async sendEmailVerification(params: {
    to: string;
    fullName: string;
    verificationUrl: string;
    expiresInHours: number;
    isResend?: boolean;
  }): Promise<EmailSendResult> {
    const rendered = buildEmailVerificationTemplate({
      fullName: params.fullName,
      verificationUrl: params.verificationUrl,
      expiresInHours: params.expiresInHours,
      isResend: params.isResend,
    });

    return this.send({
      to: params.to,
      template: 'email_verification',
      ...rendered,
    });
  }

  async sendPasswordReset(params: {
    to: string;
    fullName: string;
    resetUrl: string;
    expiresInMinutes: number;
  }): Promise<EmailSendResult> {
    const rendered = buildPasswordResetTemplate({
      fullName: params.fullName,
      resetUrl: params.resetUrl,
      expiresInMinutes: params.expiresInMinutes,
    });

    return this.send({
      to: params.to,
      template: 'password_reset',
      ...rendered,
    });
  }

  async verifySmtpConnection(): Promise<{ verified: boolean; provider: ActiveEmailProvider }> {
    const provider = this.configService.get('EMAIL_PROVIDER', { infer: true });
    if (provider === 'disabled') {
      return { verified: false, provider: 'disabled' };
    }

    const transporter = this.getOrCreateSmtpTransporter(provider);
    try {
      await transporter.verify();
      return { verified: true, provider };
    } catch (error) {
      const safeError = this.extractSafeSmtpError(error);
      this.logger.error(`SMTP verification failed (provider=${provider}${safeError}).`);
      throw new ServiceUnavailableException(
        'Unable to verify SMTP email connection right now. Please try again later.',
      );
    }
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.customTransport) {
      return this.customTransport.send(message);
    }

    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    const provider = this.configService.get('EMAIL_PROVIDER', { infer: true });

    if (nodeEnv === 'test' || provider === 'disabled') {
      const domain = message.to.split('@')[1] ?? 'unknown';
      this.logger.log(
        `Email delivery skipped (provider=${provider}, env=${nodeEnv}, template=${message.template}, domain=${domain}).`,
      );
      return {
        delivered: false,
        provider: 'disabled',
      };
    }

    return this.sendViaSmtp(message, provider);
  }

  private getOrCreateSmtpTransporter(provider: 'brevo_smtp' | 'smtp'): SmtpTransporterLike {
    const host = this.configService.get('SMTP_HOST', { infer: true });
    const port = this.configService.get('SMTP_PORT', { infer: true });
    const secure = this.configService.get('SMTP_SECURE', { infer: true });
    const user = this.configService.get('SMTP_USER', { infer: true });
    const pass = this.configService.get('SMTP_PASS', { infer: true });

    if (!host) {
      throw new ServiceUnavailableException('SMTP email provider is not configured.');
    }

    if (provider === 'brevo_smtp' && (!user || !pass)) {
      throw new ServiceUnavailableException('Brevo SMTP credentials are not configured.');
    }

    const cacheKey = `${provider}:${host}:${port}:${secure}:${Boolean(user)}:${Boolean(pass)}`;
    if (this.cachedTransporter && this.cachedTransporterKey === cacheKey) {
      return this.cachedTransporter;
    }

    const transportOptions = {
      host,
      port,
      secure,
      requireTLS: provider === 'brevo_smtp' && !secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(user && pass ? { auth: { user, pass } } : {}),
    };

    const factory: SmtpTransporterFactory =
      this.smtpTransporterFactory ?? ((options) => nodemailer.createTransport(options));

    this.cachedTransporter = factory(transportOptions as nodemailer.TransportOptions);
    this.cachedTransporterKey = cacheKey;
    return this.cachedTransporter;
  }

  private async sendViaSmtp(
    message: EmailMessage,
    provider: 'brevo_smtp' | 'smtp',
  ): Promise<EmailSendResult> {
    const from = this.configService.get('EMAIL_FROM', { infer: true });
    if (!from) {
      throw new ServiceUnavailableException('Email sender address is not configured.');
    }

    const transporter = this.getOrCreateSmtpTransporter(provider);

    try {
      const info = await transporter.sendMail({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });

      return {
        delivered: true,
        provider,
        messageId: info.messageId,
      };
    } catch (error) {
      const safeError = this.extractSafeSmtpError(error);
      this.logger.error(
        `SMTP email delivery failed (provider=${provider}, template=${message.template}${safeError}).`,
      );
      throw new ServiceUnavailableException(
        'Unable to deliver email right now. Please try again later.',
      );
    }
  }

  private extractSafeSmtpError(error: unknown): string {
    if (!error || typeof error !== 'object') {
      return '';
    }

    const err = error as {
      code?: unknown;
      responseCode?: unknown;
      command?: unknown;
      message?: unknown;
    };

    const smtpPass = this.configService.get('SMTP_PASS', { infer: true });
    const smtpUser = this.configService.get('SMTP_USER', { infer: true });

    const sanitize = (value: unknown): string | undefined => {
      if (typeof value !== 'string') return undefined;
      let cleaned = value;
      if (smtpPass) cleaned = cleaned.split(smtpPass).join('[redacted-pass]');
      if (smtpUser) cleaned = cleaned.split(smtpUser).join('[redacted-user]');
      cleaned = cleaned
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
        .replace(/token=[^\s&"']+/gi, 'token=[redacted]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);
      return cleaned || undefined;
    };

    const parts: string[] = [];
    if (typeof err.code === 'string' && err.code) {
      parts.push(`code=${err.code}`);
    }
    if (typeof err.responseCode === 'number') {
      parts.push(`responseCode=${err.responseCode}`);
    }
    if (typeof err.command === 'string' && err.command) {
      parts.push(`command=${err.command}`);
    }
    const safeMsg = sanitize(err.message);
    if (safeMsg) {
      parts.push(`message=${JSON.stringify(safeMsg)}`);
    }

    return parts.length > 0 ? `, ${parts.join(', ')}` : '';
  }
}
