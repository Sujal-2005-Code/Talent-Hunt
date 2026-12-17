import assert from 'node:assert/strict';
import test from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { validateEnv } from '../dist/config/env.js';
import { EmailService } from '../dist/email/email.service.js';
import {
  buildEmailVerificationTemplate,
  buildPasswordResetTemplate,
} from '../dist/email/email.templates.js';

function createConfig(overrides = {}) {
  const values = {
    NODE_ENV: 'development',
    EMAIL_PROVIDER: 'brevo_smtp',
    EMAIL_FROM: 'Talent Hunt <verified@talenthunt.example>',
    SMTP_HOST: 'smtp-relay.brevo.com',
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_USER: 'brevo_smtp_user',
    SMTP_PASS: 'brevo_smtp_secret_pass',
    ...overrides,
  };
  return {
    get(key) {
      return values[key];
    },
  };
}

test('Email templates render monochrome HTML & plain text for registration, resend verification, and password reset', () => {
  const welcome = buildEmailVerificationTemplate({
    fullName: 'Aria <Creator>',
    verificationUrl: 'http://localhost:3000/verify-email?token=tok_welcome_123',
    expiresInHours: 24,
  });

  assert.match(welcome.subject, /Welcome to Talent Hunt/);
  assert.match(welcome.html, /Talent Hunt/);
  assert.match(welcome.html, /Discover\. Showcase\. Get Recognized\./);
  assert.match(welcome.html, /#FFFFFF/);
  assert.match(welcome.html, /#FAFAFA/);
  assert.match(welcome.html, /#000000/);
  assert.match(welcome.html, /Aria &lt;Creator&gt;/);
  assert.equal(welcome.html.includes('Aria <Creator>'), false);
  assert.match(welcome.text, /Talent Hunt — Discover\. Showcase\. Get Recognized\./);
  assert.match(welcome.text, /tok_welcome_123/);

  const resend = buildEmailVerificationTemplate({
    fullName: 'Aria',
    verificationUrl: 'http://localhost:3000/verify-email?token=tok_resend_456',
    expiresInHours: 24,
    isResend: true,
  });
  assert.match(resend.subject, /new Talent Hunt verification link/i);
  assert.match(resend.html, /fresh verification link/i);
  assert.match(resend.text, /tok_resend_456/);

  const reset = buildPasswordResetTemplate({
    fullName: 'Aria',
    resetUrl: 'http://localhost:3000/reset-password?token=tok_reset_789',
    expiresInMinutes: 30,
  });
  assert.match(reset.subject, /Reset your Talent Hunt password/);
  assert.match(reset.html, /Discover\. Showcase\. Get Recognized\./);
  assert.match(reset.text, /tok_reset_789/);
});

test('EmailService sends verification, resend, and reset emails via Brevo SMTP and never calls Resend', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('Resend HTTP endpoint must not be called when Brevo SMTP is active');
  };

  const sentMessages = [];
  let createdCount = 0;
  let capturedOptions = null;

  try {
    const service = new EmailService(createConfig());
    service.setSmtpTransporterFactoryForTesting((options) => {
      createdCount += 1;
      capturedOptions = options;
      return {
        async verify() {
          return true;
        },
        async sendMail(mail) {
          sentMessages.push(mail);
          return { messageId: `<brevo_${sentMessages.length}@smtp-relay.brevo.com>` };
        },
      };
    });

    const verifyConn = await service.verifySmtpConnection();
    assert.deepEqual(verifyConn, { verified: true, provider: 'brevo_smtp' });

    const r1 = await service.sendEmailVerification({
      to: 'creator@example.com',
      fullName: 'Aria Kapoor',
      verificationUrl: 'http://localhost:3000/verify-email?token=raw_verify_tok',
      expiresInHours: 24,
    });
    const r2 = await service.sendEmailVerification({
      to: 'creator@example.com',
      fullName: 'Aria Kapoor',
      verificationUrl: 'http://localhost:3000/verify-email?token=raw_resend_tok',
      expiresInHours: 24,
      isResend: true,
    });
    const r3 = await service.sendPasswordReset({
      to: 'creator@example.com',
      fullName: 'Aria Kapoor',
      resetUrl: 'http://localhost:3000/reset-password?token=raw_reset_tok',
      expiresInMinutes: 30,
    });

    assert.equal(fetchCalled, false);
    assert.equal(createdCount, 1);
    assert.equal(capturedOptions.host, 'smtp-relay.brevo.com');
    assert.equal(capturedOptions.port, 587);
    assert.equal(capturedOptions.secure, false);
    assert.equal(capturedOptions.requireTLS, true);
    assert.deepEqual(capturedOptions.auth, {
      user: 'brevo_smtp_user',
      pass: 'brevo_smtp_secret_pass',
    });
    assert.equal(capturedOptions.connectionTimeout, 10_000);
    assert.equal(capturedOptions.greetingTimeout, 10_000);
    assert.equal(capturedOptions.socketTimeout, 15_000);

    assert.deepEqual(r1, {
      delivered: true,
      provider: 'brevo_smtp',
      messageId: '<brevo_1@smtp-relay.brevo.com>',
    });
    assert.equal(r2.provider, 'brevo_smtp');
    assert.equal(r3.provider, 'brevo_smtp');
    assert.equal(sentMessages.length, 3);
    assert.equal(sentMessages[0].from, 'Talent Hunt <verified@talenthunt.example>');
    assert.equal(sentMessages[0].to, 'creator@example.com');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('EmailService handles Brevo SMTP auth failure, timeouts, network errors, and rejected recipients safely without leaking secrets', async () => {
  const secretPass = 'brevo_super_secret_smtp_pass';
  const service = new EmailService(createConfig({ SMTP_PASS: secretPass }));

  // 1. Auth failure (EAUTH / 535)
  service.setSmtpTransporterFactoryForTesting(() => ({
    async verify() {
      const err = new Error(`Invalid login ${secretPass}`);
      err.code = 'EAUTH';
      err.responseCode = 535;
      err.command = 'AUTH PLAIN';
      throw err;
    },
    async sendMail() {
      const err = new Error(`535 5.7.8 Authentication failed for ${secretPass}`);
      err.code = 'EAUTH';
      err.responseCode = 535;
      err.command = 'AUTH PLAIN';
      throw err;
    },
  }));

  await assert.rejects(
    () => service.verifySmtpConnection(),
    (err) => err instanceof ServiceUnavailableException && !err.message.includes(secretPass),
  );

  await assert.rejects(
    () =>
      service.sendEmailVerification({
        to: 'creator@example.com',
        fullName: 'Aria',
        verificationUrl: 'http://localhost:3000/verify-email?token=secret_tok',
        expiresInHours: 24,
      }),
    (err) =>
      err instanceof ServiceUnavailableException &&
      !err.message.includes(secretPass) &&
      !err.message.includes('secret_tok'),
  );

  // 2. Connection timeout (ETIMEDOUT)
  service.setSmtpTransporterFactoryForTesting(() => ({
    async verify() {
      return true;
    },
    async sendMail() {
      const err = new Error('Connection timeout');
      err.code = 'ETIMEDOUT';
      throw err;
    },
  }));
  await assert.rejects(
    () =>
      service.sendPasswordReset({
        to: 'creator@example.com',
        fullName: 'Aria',
        resetUrl: 'http://localhost:3000/reset-password?token=secret_reset',
        expiresInMinutes: 30,
      }),
    ServiceUnavailableException,
  );

  // 3. Network failure (ECONNREFUSED)
  service.setSmtpTransporterFactoryForTesting(() => ({
    async verify() {
      return true;
    },
    async sendMail() {
      const err = new Error('connect ECONNREFUSED');
      err.code = 'ECONNREFUSED';
      throw err;
    },
  }));
  await assert.rejects(
    () =>
      service.sendEmailVerification({
        to: 'creator@example.com',
        fullName: 'Aria',
        verificationUrl: 'http://localhost:3000/verify-email?token=secret_tok',
        expiresInHours: 24,
      }),
    ServiceUnavailableException,
  );

  // 4. Rejected sender or recipient (550 / EENVELOPE)
  service.setSmtpTransporterFactoryForTesting(() => ({
    async verify() {
      return true;
    },
    async sendMail() {
      const err = new Error('550 5.7.1 Sender not verified');
      err.code = 'EENVELOPE';
      err.responseCode = 550;
      err.command = 'MAIL FROM';
      throw err;
    },
  }));
  await assert.rejects(
    () =>
      service.sendEmailVerification({
        to: 'creator@example.com',
        fullName: 'Aria',
        verificationUrl: 'http://localhost:3000/verify-email?token=secret_tok',
        expiresInHours: 24,
      }),
    ServiceUnavailableException,
  );

  // 5. Missing SMTP credentials in service
  const missingCreds = new EmailService(createConfig({ SMTP_PASS: undefined }));
  await assert.rejects(
    () =>
      missingCreds.sendEmailVerification({
        to: 'creator@example.com',
        fullName: 'Aria',
        verificationUrl: 'http://localhost:3000/verify-email?token=secret_tok',
        expiresInHours: 24,
      }),
    ServiceUnavailableException,
  );

  // 6. Diagnostics expose booleans only and never leak SMTP credentials
  const diagnostics = service.getProviderDiagnostics();
  assert.deepEqual(diagnostics, {
    emailProvider: 'brevo_smtp',
    smtpHost: 'smtp-relay.brevo.com',
    smtpPort: 587,
    smtpSecure: false,
    hasSmtpUser: true,
    hasSmtpPass: true,
    hasEmailFrom: true,
    nodeEnv: 'development',
  });
  assert.equal(JSON.stringify(diagnostics).includes(secretPass), false);

  // 7. Disabled/test mode skips cleanly
  const testModeService = new EmailService(
    createConfig({ NODE_ENV: 'test', EMAIL_PROVIDER: 'brevo_smtp' }),
  );
  const skipped = await testModeService.sendEmailVerification({
    to: 'creator@example.com',
    fullName: 'Aria',
    verificationUrl: 'http://localhost:3000/verify-email?token=secret_tok',
    expiresInHours: 24,
  });
  assert.deepEqual(skipped, { delivered: false, provider: 'disabled' });
});

test('validateEnv enforces Brevo SMTP configuration and rejects invalid EMAIL_FROM', () => {
  const valid = validateEnv({
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev',
    EMAIL_PROVIDER: 'brevo_smtp',
    EMAIL_FROM: 'Talent Hunt <verified@talenthunt.example>',
    SMTP_HOST: 'smtp-relay.brevo.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'smtp_login',
    SMTP_PASS: 'smtp_key',
  });
  assert.equal(valid.EMAIL_PROVIDER, 'brevo_smtp');
  assert.equal(valid.SMTP_PORT, 587);
  assert.equal(valid.SMTP_SECURE, false);

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev',
        EMAIL_PROVIDER: 'brevo_smtp',
        EMAIL_FROM: 'Talent Hunt <verified@talenthunt.example>',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_USER: 'smtp_login',
      }),
    /SMTP_PASS/,
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev',
        EMAIL_PROVIDER: 'brevo_smtp',
        EMAIL_FROM: 'Talent Hunt <verified@talenthunt.example>"',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_USER: 'smtp_login',
        SMTP_PASS: 'smtp_key',
      }),
    /EMAIL_FROM/,
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev',
        EMAIL_PROVIDER: 'resend',
      }),
    /EMAIL_PROVIDER/,
  );
});
