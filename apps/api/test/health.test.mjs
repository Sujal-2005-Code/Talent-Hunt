import assert from 'node:assert/strict';
import test from 'node:test';
import { validateEnv } from '../dist/config/env.js';
import { HealthController } from '../dist/health/health.controller.js';

function createMockResponse() {
  let capturedStatus = 0;
  let capturedBody = null;

  const response = {
    status(code) {
      capturedStatus = code;
      return this;
    },
    json(body) {
      capturedBody = body;
      return this;
    },
  };

  return {
    response,
    getResult: () => ({ status: capturedStatus, body: capturedBody }),
  };
}

test('HealthController returns 200 and database: connected when PostgreSQL is reachable', async () => {
  const mockPrisma = {
    isDatabaseHealthy: async () => true,
  };

  const controller = new HealthController(mockPrisma);
  const { response, getResult } = createMockResponse();

  await controller.checkHealth(response);
  const result = getResult();

  assert.equal(result.status, 200);
  assert.equal(result.body?.status, 'ok');
  assert.equal(result.body?.service, 'talent-hunt-api');
  assert.equal(result.body?.database, 'connected');
  assert.equal('error' in (result.body ?? {}), false);
});

test('HealthController returns 503 and safe error when PostgreSQL is unavailable', async () => {
  const mockPrisma = {
    isDatabaseHealthy: async () => false,
  };

  const controller = new HealthController(mockPrisma);
  const { response, getResult } = createMockResponse();

  await controller.checkHealth(response);
  const result = getResult();

  assert.equal(result.status, 503);
  assert.equal(result.body?.status, 'degraded');
  assert.equal(result.body?.database, 'disconnected');
  assert.equal(result.body?.error, 'Database connection unavailable.');
  assert.equal(JSON.stringify(result.body).includes('postgresql://'), false);
});

test('validateEnv enforces DATABASE_URL without leaking secrets', () => {
  assert.throws(() => validateEnv({ NODE_ENV: 'development', PORT: 4000 }), /DATABASE_URL/);

  const valid = validateEnv({
    NODE_ENV: 'development',
    PORT: '4000',
    FRONTEND_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev?schema=public',
  });
  assert.equal(valid.PORT, 4000);
  assert.equal(valid.EMAIL_PROVIDER, 'disabled');

  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'production',
        PORT: '4000',
        FRONTEND_ORIGIN: 'https://talenthunt.example',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_prod',
        EMAIL_PROVIDER: 'brevo_smtp',
      }),
    /SMTP_HOST/,
  );

  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'production',
        PORT: '4000',
        FRONTEND_ORIGIN: 'https://talenthunt.example',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_prod',
        EMAIL_PROVIDER: 'smtp',
      }),
    /SMTP_HOST/,
  );
});
