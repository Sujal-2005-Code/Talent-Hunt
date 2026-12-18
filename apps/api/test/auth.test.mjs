import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthRateLimitService } from '../dist/auth/auth-rate-limit.service.js';
import { AuthTokenService } from '../dist/auth/auth-token.service.js';
import { AuthController } from '../dist/auth/auth.controller.js';
import { AuthService } from '../dist/auth/auth.service.js';
import {
  buildClearCookieOptions,
  buildSessionCookieOptions,
  extractCookieValue,
} from '../dist/auth/cookie.utils.js';
import { LoginDto } from '../dist/auth/dto/login.dto.js';
import { PasswordResetConfirmDto } from '../dist/auth/dto/password-reset-confirm.dto.js';
import { PasswordResetRequestDto } from '../dist/auth/dto/password-reset-request.dto.js';
import { RegisterDto } from '../dist/auth/dto/register.dto.js';
import { VerifyEmailConfirmDto } from '../dist/auth/dto/verify-email-confirm.dto.js';
import { VerifyEmailRequestDto } from '../dist/auth/dto/verify-email-request.dto.js';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { PasswordService } from '../dist/auth/password.service.js';
import { SessionService } from '../dist/auth/session.service.js';
import { hashTokenSha256 } from '../dist/auth/token-crypto.utils.js';
import { EmailService } from '../dist/email/email.service.js';
import { ROLE_PERMISSION_MAP } from '../dist/rbac/rbac.catalog.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createMockConfigService(overrides = {}) {
  const values = {
    NODE_ENV: 'test',
    PORT: 4000,
    FRONTEND_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev?schema=public',
    COOKIE_NAME: 'th_session',
    COOKIE_DOMAIN: undefined,
    COOKIE_SAMESITE: 'lax',
    SESSION_TTL_SECONDS: 604800,
    EMAIL_PROVIDER: 'disabled',
    EMAIL_FROM: 'Talent Hunt <no-reply@talenthunt.local>',
    SMTP_HOST: undefined,
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_USER: undefined,
    SMTP_PASS: undefined,
    EMAIL_VERIFICATION_TTL_SECONDS: 86400,
    PASSWORD_RESET_TTL_SECONDS: 1800,
    AUTH_RATE_LIMIT_MAX_REQUESTS: 5,
    AUTH_RATE_LIMIT_WINDOW_SECONDS: 900,
    ...overrides,
  };
  return {
    get: (key) => values[key],
  };
}

function createMockExpressRes() {
  const cookiesSet = [];
  const cookiesCleared = [];
  return {
    cookiesSet,
    cookiesCleared,
    cookie(name, value, options) {
      cookiesSet.push({ name, value, options });
      return this;
    },
    clearCookie(name, options) {
      cookiesCleared.push({ name, options });
      return this;
    },
  };
}

function createInMemoryStorePrisma(initialUsers = []) {
  const usersByEmail = new Map(initialUsers.map((user) => [user.email, { ...user }]));
  const pendingRegistrations = new Map();
  const sessions = new Map();
  const authTokens = new Map();
  const rolesByName = new Map();
  const permissionsByKey = new Map();
  const rolePermissions = [];
  const userRoles = [];
  const roleAuditLogs = [];
  let seq = 1;
  let txQueue = Promise.resolve();

  for (const user of usersByEmail.values()) {
    const initialRoleList = Array.isArray(user.roles) ? user.roles : [user.role ?? 'TALENT'];
    for (const roleName of initialRoleList) {
      if (!rolesByName.has(roleName)) {
        rolesByName.set(roleName, { id: `role_${roleName}`, name: roleName, isSystem: true });
      }
      const roleRec = rolesByName.get(roleName);
      userRoles.push({ id: `ur_${seq++}`, userId: user.id, roleId: roleRec.id });
    }
  }

  function hydrateUserRoles(userId) {
    return userRoles
      .filter((ur) => ur.userId === userId)
      .map((ur) => {
        const roleRec = [...rolesByName.values()].find((r) => r.id === ur.roleId);
        if (!roleRec) return null;
        const mappedKeys = ROLE_PERMISSION_MAP[roleRec.name] ?? [];
        return {
          role: {
            name: roleRec.name,
            rolePermissions: mappedKeys.map((key) => ({ permission: { key } })),
          },
        };
      })
      .filter(Boolean);
  }

  const client = {
    usersByEmail,
    pendingRegistrations,
    sessions,
    authTokens,
    userRoles,
    roleAuditLogs,
    async $transaction(callback) {
      const run = async () => {
        const userSnapshot = new Map(
          [...usersByEmail.entries()].map(([key, value]) => [key, { ...value }]),
        );
        const pendingSnapshot = new Map(
          [...pendingRegistrations.entries()].map(([key, value]) => [key, { ...value }]),
        );
        const sessionSnapshot = new Map(
          [...sessions.entries()].map(([key, value]) => [key, { ...value }]),
        );
        const tokenSnapshot = new Map(
          [...authTokens.entries()].map(([key, value]) => [key, { ...value }]),
        );
        const userRolesSnapshot = userRoles.map((item) => ({ ...item }));

        try {
          return await callback(client);
        } catch (error) {
          usersByEmail.clear();
          for (const [k, v] of userSnapshot.entries()) usersByEmail.set(k, v);
          pendingRegistrations.clear();
          for (const [k, v] of pendingSnapshot.entries()) pendingRegistrations.set(k, v);
          sessions.clear();
          for (const [k, v] of sessionSnapshot.entries()) sessions.set(k, v);
          authTokens.clear();
          for (const [k, v] of tokenSnapshot.entries()) authTokens.set(k, v);
          userRoles.splice(0, userRoles.length, ...userRolesSnapshot);
          throw error;
        }
      };

      const next = txQueue.then(run, run);
      txQueue = next.catch(() => {});
      return next;
    },
    role: {
      upsert: async ({ where, create }) => {
        let rec = rolesByName.get(where.name);
        if (!rec) {
          rec = { id: `role_${where.name}`, name: create.name, isSystem: true };
          rolesByName.set(where.name, rec);
        }
        return rec;
      },
      findUnique: async ({ where }) => rolesByName.get(where.name) ?? null,
    },
    permission: {
      upsert: async ({ where, create }) => {
        let rec = permissionsByKey.get(where.key);
        if (!rec) {
          rec = { id: `perm_${where.key}`, key: create.key };
          permissionsByKey.set(where.key, rec);
        }
        return rec;
      },
    },
    rolePermission: {
      upsert: async ({ where }) => {
        const existing = rolePermissions.find(
          (rp) =>
            rp.roleId === where.roleId_permissionId.roleId &&
            rp.permissionId === where.roleId_permissionId.permissionId,
        );
        if (existing) return existing;
        const rec = { id: `rp_${seq++}`, ...where.roleId_permissionId };
        rolePermissions.push(rec);
        return rec;
      },
    },
    userRoleAssignment: {
      createMany: async ({ data }) => {
        let count = 0;
        for (const item of data) {
          const dup = userRoles.some(
            (ur) => ur.userId === item.userId && ur.roleId === item.roleId,
          );
          if (!dup) {
            userRoles.push({ id: `ur_${seq++}`, ...item });
            count += 1;
          }
        }
        return { count };
      },
      findMany: async ({ where }) => hydrateUserRoles(where.userId),
    },
    user: {
      findUnique: async ({ where }) => {
        let user = null;
        if (where.email) {
          user = usersByEmail.get(where.email) ?? null;
        } else if (where.id) {
          user = [...usersByEmail.values()].find((u) => u.id === where.id) ?? null;
        }
        return user ? { ...user, userRoles: hydrateUserRoles(user.id) } : null;
      },
      create: async ({ data }) => {
        const created = {
          id: `usr_${seq++}`,
          fullName: data.fullName,
          email: data.email,
          passwordHash: data.passwordHash,
          role: data.role,
          status: data.status,
          emailVerified: data.emailVerified ?? false,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          createdAt: new Date('2026-12-16T12:00:00.000Z'),
        };
        usersByEmail.set(created.email, created);
        return {
          id: created.id,
          fullName: created.fullName,
          email: created.email,
          role: created.role,
          status: created.status,
          createdAt: created.createdAt,
        };
      },
      update: async ({ where, data }) => {
        const user = [...usersByEmail.values()].find((u) => u.id === where.id);
        if (!user) throw new Error('User not found');
        Object.assign(user, data);
        return { ...user };
      },
    },
    session: {
      create: async ({ data }) => {
        const record = {
          id: `ses_${seq++}`,
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          lastActiveAt: new Date(),
          revokedAt: null,
          createdAt: new Date(),
        };
        sessions.set(record.tokenHash, record);
        return { id: record.id, expiresAt: record.expiresAt };
      },
      findUnique: async ({ where }) => {
        const record = sessions.get(where.tokenHash);
        if (!record) return null;
        const user = [...usersByEmail.values()].find((u) => u.id === record.userId) ?? null;
        return user ? { ...record, user: { ...user, userRoles: hydrateUserRoles(user.id) } } : null;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const record of sessions.values()) {
          const matchesHash = !where.tokenHash || record.tokenHash === where.tokenHash;
          const matchesId = !where.id || record.id === where.id;
          const matchesUserId = !where.userId || record.userId === where.userId;
          const matchesRevoked =
            where.revokedAt === undefined || record.revokedAt === where.revokedAt;
          if (matchesHash && matchesId && matchesUserId && matchesRevoked) {
            Object.assign(record, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    authToken: {
      create: async ({ data }) => {
        const record = {
          id: `tok_${seq++}`,
          userId: data.userId,
          type: data.type,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          usedAt: null,
          revokedAt: null,
          createdAt: new Date(),
        };
        authTokens.set(record.tokenHash, record);
        return record;
      },
      findUnique: async ({ where }) => {
        const record = authTokens.get(where.tokenHash);
        if (!record) return null;
        const user = [...usersByEmail.values()].find((u) => u.id === record.userId) ?? null;
        return user ? { ...record, user } : null;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const record of authTokens.values()) {
          const matchesHash = !where.tokenHash || record.tokenHash === where.tokenHash;
          const matchesUser = !where.userId || record.userId === where.userId;
          const matchesType = !where.type || record.type === where.type;
          const matchesUsed = where.usedAt === undefined || record.usedAt === where.usedAt;
          const matchesRevoked =
            where.revokedAt === undefined || record.revokedAt === where.revokedAt;
          const matchesExpiry =
            !where.expiresAt?.gt || record.expiresAt.getTime() > where.expiresAt.gt.getTime();
          if (
            matchesHash &&
            matchesUser &&
            matchesType &&
            matchesUsed &&
            matchesRevoked &&
            matchesExpiry
          ) {
            Object.assign(record, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    pendingRegistration: {
      findUnique: async ({ where }) => {
        if (where.email) {
          const found = pendingRegistrations.get(where.email);
          return found ? { ...found } : null;
        }
        if (where.verificationTokenHash) {
          const found = [...pendingRegistrations.values()].find(
            (p) => p.verificationTokenHash === where.verificationTokenHash,
          );
          return found ? { ...found } : null;
        }
        return null;
      },
      upsert: async ({ where, create, update }) => {
        const existing = pendingRegistrations.get(where.email);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const record = {
          id: `preg_${seq++}`,
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        pendingRegistrations.set(where.email, record);
        return record;
      },
      update: async ({ where, data }) => {
        const existing = [...pendingRegistrations.values()].find((p) => p.id === where.id);
        if (!existing) throw new Error('Not found');
        Object.assign(existing, data, { updatedAt: new Date() });
        return existing;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const rec of pendingRegistrations.values()) {
          const matchId = !where.id || rec.id === where.id;
          const matchHash =
            !where.verificationTokenHash ||
            rec.verificationTokenHash === where.verificationTokenHash;
          const matchGt =
            !where.expiresAt?.gt || rec.expiresAt.getTime() > where.expiresAt.gt.getTime();
          if (matchId && matchHash && matchGt) {
            Object.assign(rec, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        let count = 0;
        for (const [emailKey, rec] of pendingRegistrations.entries()) {
          const matchId = !where?.id || rec.id === where.id;
          const matchHash =
            !where?.verificationTokenHash ||
            rec.verificationTokenHash === where.verificationTokenHash;
          const matchGt =
            !where?.expiresAt?.gt || rec.expiresAt.getTime() > where.expiresAt.gt.getTime();
          const matchLte =
            !where?.expiresAt?.lte || rec.expiresAt.getTime() <= where.expiresAt.lte.getTime();
          if (matchId && matchHash && matchGt && matchLte) {
            pendingRegistrations.delete(emailKey);
            count += 1;
          }
        }
        return { count };
      },
    },
  };

  return client;
}

function createAuthStack(prisma, configOverrides = {}) {
  const config = createMockConfigService(configOverrides);
  const rbacService = new RbacService(prisma);
  const passwordService = new PasswordService();
  const sessionService = new SessionService(prisma, config, rbacService);
  const authTokenService = new AuthTokenService(prisma, config);
  const emailService = new EmailService(config);
  const sentEmails = [];
  emailService.setTransportForTesting({
    async send(message) {
      sentEmails.push(message);
      return { delivered: true, provider: 'disabled', messageId: `msg_${sentEmails.length}` };
    },
  });
  const authRateLimitService = new AuthRateLimitService(config);
  const authService = new AuthService(
    prisma,
    passwordService,
    sessionService,
    authTokenService,
    emailService,
    authRateLimitService,
    config,
    rbacService,
  );
  const controller = new AuthController(authService, sessionService);

  return {
    config,
    rbacService,
    passwordService,
    sessionService,
    authTokenService,
    emailService,
    authRateLimitService,
    authService,
    controller,
    sentEmails,
  };
}

function extractQueryTokenFromText(text) {
  const match = text.match(/[?&]token=([^\s&]+)/);
  assert.ok(match && match[1], 'Expected URL token in rendered email');
  return decodeURIComponent(match[1]);
}

test('PasswordService hashes with Argon2id, uses unique salts, and verifies correctly', async () => {
  const passwordService = new PasswordService();
  const plain = 'StrongPass!2026';

  const hash1 = await passwordService.hashPassword(plain);
  const hash2 = await passwordService.hashPassword(plain);

  assert.match(hash1, /^\$argon2id\$/);
  assert.notEqual(hash1, plain);
  assert.notEqual(hash1, hash2);
  assert.equal(await passwordService.verifyPassword(hash1, plain), true);
  assert.equal(await passwordService.verifyPassword(hash1, 'WrongPass!2026'), false);
});

test('RegisterDto ValidationPipe normalizes valid input and rejects invalid/missing/weak payloads', async () => {
  const valid = await validationPipe.transform(
    {
      fullName: '  Aria   Kapoor  ',
      email: '  ARIA.Kapoor@Example.COM  ',
      password: 'TalentPass!2026',
    },
    { type: 'body', metatype: RegisterDto },
  );

  assert.equal(valid.fullName, 'Aria Kapoor');
  assert.equal(valid.email, 'aria.kapoor@example.com');

  await assert.rejects(() =>
    validationPipe.transform(
      { fullName: 'Aria Kapoor', email: 'not-an-email', password: 'TalentPass!2026' },
      { type: 'body', metatype: RegisterDto },
    ),
  );

  await assert.rejects(() =>
    validationPipe.transform(
      { fullName: '', email: 'aria@example.com', password: 'TalentPass!2026' },
      { type: 'body', metatype: RegisterDto },
    ),
  );

  await assert.rejects(() =>
    validationPipe.transform(
      { fullName: 'Aria Kapoor', email: 'aria@example.com', password: 'weak' },
      { type: 'body', metatype: RegisterDto },
    ),
  );
});

test('AuthController + AuthService create PendingRegistration (not User), hash password with Argon2id, and dispatch verification email', async () => {
  const mockPrisma = createInMemoryStorePrisma();
  const { controller, sentEmails } = createAuthStack(mockPrisma);

  const response = await controller.register({
    fullName: 'Aria Kapoor',
    email: 'Aria@Example.com',
    password: 'TalentPass!2026',
  });

  assert.equal(response.success, true);
  assert.equal(response.data.email, 'aria@example.com');
  assert.equal(response.data.pendingVerification, true);
  assert.equal(response.data.status, 'PENDING_VERIFICATION');
  assert.equal('passwordHash' in response.data, false);
  assert.equal('password' in response.data, false);
  assert.equal('token' in response.data, false);
  assert.equal(mockPrisma.usersByEmail.size, 0);
  assert.equal(mockPrisma.pendingRegistrations.size, 1);

  const pending = mockPrisma.pendingRegistrations.get('aria@example.com');
  assert.match(pending.passwordHash, /^\$argon2id\$/);
  const rawToken = extractQueryTokenFromText(sentEmails[0].text);
  assert.notEqual(pending.verificationTokenHash, rawToken);
  assert.equal(pending.verificationTokenHash, hashTokenSha256(rawToken));
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].template, 'email_verification');

  // Unverified PendingRegistration cannot log in
  await assert.rejects(
    () =>
      controller.login(
        { email: 'aria@example.com', password: 'TalentPass!2026' },
        createMockExpressRes(),
      ),
    UnauthorizedException,
  );
});

test('AuthService rejects duplicate email pre-check, concurrent P2002, DB errors, and cleans up PendingRegistration on SMTP failure', async () => {
  const precheckPrisma = createInMemoryStorePrisma([
    {
      id: 'existing_1',
      fullName: 'Existing User',
      email: 'aria@example.com',
      passwordHash: 'hash',
      role: 'TALENT',
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: new Date(),
    },
  ]);
  const { authService: servicePrecheck } = createAuthStack(precheckPrisma);
  await assert.rejects(
    () =>
      servicePrecheck.register({
        fullName: 'Aria Kapoor',
        email: 'aria@example.com',
        password: 'TalentPass!2026',
      }),
    ConflictException,
  );

  const p2002Error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.19.3',
  });
  const racePrisma = createInMemoryStorePrisma();
  racePrisma.pendingRegistration.upsert = async () => {
    throw p2002Error;
  };
  const { authService: serviceRace } = createAuthStack(racePrisma);
  await assert.rejects(
    () =>
      serviceRace.register({
        fullName: 'Aria Kapoor',
        email: 'aria@example.com',
        password: 'TalentPass!2026',
      }),
    ConflictException,
  );

  const failingPrisma = createInMemoryStorePrisma();
  failingPrisma.pendingRegistration.upsert = async () => {
    throw new Error('postgresql://secret-user:secret-pass@db:5432/prod crashed');
  };
  const { authService: authServiceFail } = createAuthStack(failingPrisma);
  await assert.rejects(
    () =>
      authServiceFail.register({
        fullName: 'Aria Kapoor',
        email: 'aria@example.com',
        password: 'TalentPass!2026',
      }),
    (err) => {
      assert.ok(err instanceof InternalServerErrorException);
      assert.equal(err.message, 'Unable to complete registration right now.');
      assert.equal(err.message.includes('secret-pass'), false);
      return true;
    },
  );

  // SMTP delivery failure removes PendingRegistration and creates no User
  const smtpFailPrisma = createInMemoryStorePrisma();
  const { authService: smtpFailService, emailService } = createAuthStack(smtpFailPrisma);
  emailService.setTransportForTesting({
    async send() {
      throw new ServiceUnavailableException('Unable to deliver email right now.');
    },
  });
  await assert.rejects(
    () =>
      smtpFailService.register({
        fullName: 'Aria Kapoor',
        email: 'aria@example.com',
        password: 'TalentPass!2026',
      }),
    ServiceUnavailableException,
  );
  assert.equal(smtpFailPrisma.usersByEmail.size, 0);
  assert.equal(smtpFailPrisma.pendingRegistrations.size, 0);
});

test('Cookie utilities and OriginCsrfGuard enforce secure attributes and CSRF checks', () => {
  assert.equal(extractCookieValue('foo=bar; th_session=abc%2B123; x=1', 'th_session'), 'abc+123');
  assert.equal(extractCookieValue('foo=bar', 'th_session'), null);
  assert.equal(extractCookieValue(undefined, 'th_session'), null);

  const expires = new Date('2026-12-23T12:00:00.000Z');
  const prodCookie = buildSessionCookieOptions(
    {
      cookieName: 'th_session',
      sameSite: 'lax',
      ttlSeconds: 604800,
      isProduction: true,
    },
    expires,
  );
  assert.equal(prodCookie.httpOnly, true);
  assert.equal(prodCookie.secure, true);
  assert.equal(prodCookie.sameSite, 'lax');
  assert.equal(prodCookie.path, '/');
  assert.equal(prodCookie.maxAge, 604800000);

  const devCookie = buildSessionCookieOptions(
    {
      cookieName: 'th_session',
      sameSite: 'lax',
      ttlSeconds: 604800,
      isProduction: false,
    },
    expires,
  );
  assert.equal(devCookie.httpOnly, true);
  assert.equal(devCookie.secure, false);

  const clearCookie = buildClearCookieOptions({
    cookieName: 'th_session',
    sameSite: 'lax',
    ttlSeconds: 604800,
    isProduction: true,
  });
  assert.equal(clearCookie.httpOnly, true);
  assert.equal(clearCookie.secure, true);
  assert.equal(clearCookie.path, '/');

  const guard = new OriginCsrfGuard(createMockConfigService());
  const makeContext = (headers) => ({
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
  });

  assert.equal(guard.canActivate(makeContext({ origin: 'http://localhost:3000' })), true);
  assert.equal(guard.canActivate(makeContext({})), true);
  assert.throws(
    () => guard.canActivate(makeContext({ origin: 'https://evil.example' })),
    ForbiddenException,
  );
  assert.throws(
    () => guard.canActivate(makeContext({ 'sec-fetch-site': 'cross-site' })),
    ForbiddenException,
  );
});

test('Auth login, /me, and logout handle active, invalid, pending, expired, and revoked sessions', async () => {
  const passwordService = new PasswordService();
  const validHash = await passwordService.hashPassword('TalentPass!2026');

  const mockPrisma = createInMemoryStorePrisma([
    {
      id: 'usr_active',
      fullName: 'Active Creator',
      email: 'active@example.com',
      passwordHash: validHash,
      role: 'TALENT',
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: new Date('2026-12-16T10:00:00.000Z'),
    },
    {
      id: 'usr_pending',
      fullName: 'Pending Creator',
      email: 'pending@example.com',
      passwordHash: validHash,
      role: 'TALENT',
      status: 'PENDING_VERIFICATION',
      emailVerified: false,
      createdAt: new Date('2026-12-16T10:00:00.000Z'),
    },
  ]);
  const { controller, sessionService } = createAuthStack(mockPrisma);

  const loginDto = await validationPipe.transform(
    { email: '  ACTIVE@Example.com  ', password: 'TalentPass!2026' },
    { type: 'body', metatype: LoginDto },
  );
  assert.equal(loginDto.email, 'active@example.com');

  await assert.rejects(
    () =>
      controller.login(
        { email: 'missing@example.com', password: 'TalentPass!2026' },
        createMockExpressRes(),
      ),
    (err) => err instanceof UnauthorizedException && err.message === 'Invalid email or password.',
  );
  await assert.rejects(
    () =>
      controller.login(
        { email: 'active@example.com', password: 'WrongPassword!1' },
        createMockExpressRes(),
      ),
    (err) => err instanceof UnauthorizedException && err.message === 'Invalid email or password.',
  );

  await assert.rejects(
    () =>
      controller.login(
        { email: 'pending@example.com', password: 'TalentPass!2026' },
        createMockExpressRes(),
      ),
    ForbiddenException,
  );
  assert.equal(mockPrisma.sessions.size, 0);
  assert.equal(mockPrisma.usersByEmail.get('pending@example.com').status, 'PENDING_VERIFICATION');

  const loginRes = createMockExpressRes();
  const loginBody = await controller.login(loginDto, loginRes);
  assert.equal(loginBody.success, true);
  assert.equal(loginBody.data.email, 'active@example.com');
  assert.equal(loginRes.cookiesSet.length, 1);

  const rawToken = loginRes.cookiesSet[0].value;
  const storedSession = [...mockPrisma.sessions.values()][0];
  assert.equal(storedSession.tokenHash, sessionService.hashToken(rawToken));

  await assert.rejects(
    () => controller.me({ headers: {} }, createMockExpressRes()),
    UnauthorizedException,
  );

  const meBody = await controller.me(
    { headers: { cookie: `th_session=${encodeURIComponent(rawToken)}` } },
    createMockExpressRes(),
  );
  assert.equal(meBody.data.id, 'usr_active');

  storedSession.expiresAt = new Date(Date.now() - 1000);
  const expiredRes = createMockExpressRes();
  await assert.rejects(
    () =>
      controller.me(
        { headers: { cookie: `th_session=${encodeURIComponent(rawToken)}` } },
        expiredRes,
      ),
    UnauthorizedException,
  );
  assert.equal(expiredRes.cookiesCleared.length, 1);

  storedSession.expiresAt = new Date(Date.now() + 60_000);
  const logoutRes = createMockExpressRes();
  await controller.logout(
    { headers: { cookie: `th_session=${encodeURIComponent(rawToken)}` } },
    logoutRes,
  );
  assert.ok(storedSession.revokedAt instanceof Date);

  await controller.logout(
    { headers: { cookie: `th_session=${encodeURIComponent(rawToken)}` } },
    createMockExpressRes(),
  );
  await assert.rejects(
    () =>
      controller.me(
        { headers: { cookie: `th_session=${encodeURIComponent(rawToken)}` } },
        createMockExpressRes(),
      ),
    UnauthorizedException,
  );
});

test('Email verification request/confirm handles valid, unknown, invalid, expired, reused, rate-limited, and failed delivery', async () => {
  const passwordService = new PasswordService();
  const validHash = await passwordService.hashPassword('TalentPass!2026');

  const mockPrisma = createInMemoryStorePrisma([
    {
      id: 'usr_pending',
      fullName: 'Pending User',
      email: 'pending@example.com',
      passwordHash: validHash,
      role: 'TALENT',
      status: 'PENDING_VERIFICATION',
      emailVerified: false,
      createdAt: new Date(),
    },
    {
      id: 'usr_active',
      fullName: 'Active User',
      email: 'active@example.com',
      passwordHash: validHash,
      role: 'TALENT',
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: new Date(),
    },
  ]);

  const { controller, sentEmails, emailService } = createAuthStack(mockPrisma, {
    AUTH_RATE_LIMIT_MAX_REQUESTS: 2,
  });

  // Unknown account returns identical generic response without creating token or sending email
  const reqDtoUnknown = await validationPipe.transform(
    { email: 'unknown@example.com' },
    { type: 'body', metatype: VerifyEmailRequestDto },
  );
  const unknownRes = await controller.requestEmailVerification(reqDtoUnknown, { ip: '127.0.0.1' });
  assert.equal(unknownRes.data.sent, true);
  assert.equal(mockPrisma.authTokens.size, 0);
  assert.equal(sentEmails.length, 0);

  // Active account also returns generic response without sending email
  const activeRes = await controller.requestEmailVerification(
    { email: 'active@example.com' },
    { ip: '127.0.0.1' },
  );
  assert.equal(activeRes.data.message, unknownRes.data.message);
  assert.equal(sentEmails.length, 0);

  // Valid pending account creates hashed token & sends verification email
  const pendingRes = await controller.requestEmailVerification(
    { email: 'pending@example.com' },
    { ip: '127.0.0.1' },
  );
  assert.equal(pendingRes.data.message, unknownRes.data.message);
  assert.equal(mockPrisma.authTokens.size, 1);
  assert.equal(sentEmails.length, 1);

  const rawVerifyToken = extractQueryTokenFromText(sentEmails[0].text);
  const verifyHash = hashTokenSha256(rawVerifyToken);
  assert.notEqual(mockPrisma.authTokens.get(verifyHash).tokenHash, rawVerifyToken);
  assert.equal(mockPrisma.authTokens.get(verifyHash).tokenHash, verifyHash);

  // Invalid verification token rejected
  const badDto = await validationPipe.transform(
    { token: 'invalid-verification-token-123456' },
    { type: 'body', metatype: VerifyEmailConfirmDto },
  );
  await assert.rejects(() => controller.confirmEmailVerification(badDto), BadRequestException);

  // Expired verification token rejected
  mockPrisma.authTokens.get(verifyHash).expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(
    () => controller.confirmEmailVerification({ token: rawVerifyToken }),
    BadRequestException,
  );
  mockPrisma.authTokens.get(verifyHash).expiresAt = new Date(Date.now() + 3_600_000);

  // Successful verification activates user without auto-creating session
  const confirmBody = await controller.confirmEmailVerification({ token: rawVerifyToken });
  assert.equal(confirmBody.data.verified, true);
  assert.ok(mockPrisma.authTokens.get(verifyHash).usedAt instanceof Date);
  assert.equal(mockPrisma.usersByEmail.get('pending@example.com').emailVerified, true);
  assert.equal(mockPrisma.usersByEmail.get('pending@example.com').status, 'ACTIVE');
  assert.equal(mockPrisma.sessions.size, 0);

  // Reused verification token rejected
  await assert.rejects(
    () => controller.confirmEmailVerification({ token: rawVerifyToken }),
    BadRequestException,
  );

  // Newly verified user can now log in
  const loginAfterVerify = await controller.login(
    { email: 'pending@example.com', password: 'TalentPass!2026' },
    createMockExpressRes(),
  );
  assert.equal(loginAfterVerify.data.status, 'ACTIVE');

  // Rate limiting triggers 429 Too Many Requests after threshold (max=2 for same email)
  await controller.requestEmailVerification({ email: 'rate@example.com' }, { ip: '127.0.0.1' });
  await controller.requestEmailVerification({ email: 'rate@example.com' }, { ip: '127.0.0.1' });
  await assert.rejects(
    () => controller.requestEmailVerification({ email: 'rate@example.com' }, { ip: '127.0.0.1' }),
    (err) => err instanceof HttpException && err.getStatus() === 429,
  );

  // Email delivery failure revokes the undelivered token safely
  const pending2 = {
    id: 'usr_pending_2',
    fullName: 'Outage User',
    email: 'outage@example.com',
    passwordHash: validHash,
    role: 'TALENT',
    status: 'PENDING_VERIFICATION',
    emailVerified: false,
    createdAt: new Date(),
  };
  mockPrisma.usersByEmail.set(pending2.email, pending2);
  emailService.setTransportForTesting({
    async send() {
      throw new ServiceUnavailableException('Unable to deliver email right now.');
    },
  });
  await assert.rejects(
    () => controller.requestEmailVerification({ email: 'outage@example.com' }, { ip: '127.0.0.2' }),
    ServiceUnavailableException,
  );
  const outageTokens = [...mockPrisma.authTokens.values()].filter(
    (t) => t.userId === 'usr_pending_2',
  );
  assert.equal(outageTokens.length, 1);
  assert.ok(outageTokens[0].revokedAt instanceof Date);
});

test('Password reset handles generic requests, verification bypass prevention, token states, Argon2id update, and session revocation', async () => {
  const passwordService = new PasswordService();
  const oldHash = await passwordService.hashPassword('OldTalent!2026');

  const mockPrisma = createInMemoryStorePrisma([
    {
      id: 'usr_active',
      fullName: 'Active Creator',
      email: 'active@example.com',
      passwordHash: oldHash,
      role: 'TALENT',
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: new Date(),
    },
    {
      id: 'usr_pending',
      fullName: 'Pending Creator',
      email: 'pending@example.com',
      passwordHash: oldHash,
      role: 'TALENT',
      status: 'PENDING_VERIFICATION',
      emailVerified: false,
      createdAt: new Date(),
    },
  ]);

  const { controller, sentEmails } = createAuthStack(mockPrisma);

  // User starts with an active session
  const loginRes = createMockExpressRes();
  await controller.login({ email: 'active@example.com', password: 'OldTalent!2026' }, loginRes);
  const existingSessionToken = loginRes.cookiesSet[0].value;
  assert.equal(mockPrisma.sessions.size, 1);

  // Generic responses for unknown & pending accounts (neither issues tokens nor emails)
  const resetReqUnknownDto = await validationPipe.transform(
    { email: '  nobody@example.com ' },
    { type: 'body', metatype: PasswordResetRequestDto },
  );
  const unknownResetRes = await controller.requestPasswordReset(resetReqUnknownDto, {
    ip: '127.0.0.1',
  });
  const pendingResetRes = await controller.requestPasswordReset(
    { email: 'pending@example.com' },
    { ip: '127.0.0.1' },
  );
  assert.equal(unknownResetRes.data.message, pendingResetRes.data.message);
  assert.equal(sentEmails.length, 0);
  assert.equal(mockPrisma.authTokens.size, 0);

  // Request reset for verified active user
  const activeResetRes = await controller.requestPasswordReset(
    { email: 'active@example.com' },
    { ip: '127.0.0.1' },
  );
  assert.equal(activeResetRes.data.message, unknownResetRes.data.message);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].template, 'password_reset');

  const rawResetToken = extractQueryTokenFromText(sentEmails[0].text);
  const resetHash = hashTokenSha256(rawResetToken);
  assert.equal(mockPrisma.authTokens.get(resetHash).tokenHash, resetHash);

  // Weak new password rejected by DTO validation
  await assert.rejects(() =>
    validationPipe.transform(
      { token: rawResetToken, newPassword: 'weak' },
      { type: 'body', metatype: PasswordResetConfirmDto },
    ),
  );

  // Invalid and expired reset tokens rejected
  await assert.rejects(
    () =>
      controller.confirmPasswordReset({
        token: 'totally-invalid-reset-token-1234',
        newPassword: 'NewTalent!2026',
      }),
    BadRequestException,
  );
  mockPrisma.authTokens.get(resetHash).expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(
    () =>
      controller.confirmPasswordReset({
        token: rawResetToken,
        newPassword: 'NewTalent!2026',
      }),
    BadRequestException,
  );
  mockPrisma.authTokens.get(resetHash).expiresAt = new Date(Date.now() + 1_800_000);

  // Password reset cannot bypass email verification even if a token record were injected for pending user
  const bypassToken = 'injected-bypass-token-value-123456';
  await mockPrisma.authToken.create({
    data: {
      userId: 'usr_pending',
      type: 'PASSWORD_RESET',
      tokenHash: hashTokenSha256(bypassToken),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  await assert.rejects(
    () =>
      controller.confirmPasswordReset({
        token: bypassToken,
        newPassword: 'NewTalent!2026',
      }),
    ForbiddenException,
  );
  assert.equal(mockPrisma.usersByEmail.get('pending@example.com').status, 'PENDING_VERIFICATION');
  assert.equal(mockPrisma.usersByEmail.get('pending@example.com').emailVerified, false);

  // Valid reset updates passwordHash (Argon2id), consumes token, and revokes all active sessions
  const confirmDto = await validationPipe.transform(
    { token: rawResetToken, newPassword: 'NewTalent!2026' },
    { type: 'body', metatype: PasswordResetConfirmDto },
  );
  const resetDone = await controller.confirmPasswordReset(confirmDto);
  assert.equal(resetDone.data.reset, true);
  assert.ok(mockPrisma.authTokens.get(resetHash).usedAt instanceof Date);

  const updatedUser = mockPrisma.usersByEmail.get('active@example.com');
  assert.match(updatedUser.passwordHash, /^\$argon2id\$/);
  assert.equal(
    await passwordService.verifyPassword(updatedUser.passwordHash, 'NewTalent!2026'),
    true,
  );
  assert.equal(
    await passwordService.verifyPassword(updatedUser.passwordHash, 'OldTalent!2026'),
    false,
  );

  // Reused reset token rejected
  await assert.rejects(
    () =>
      controller.confirmPasswordReset({
        token: rawResetToken,
        newPassword: 'AnotherPass!2026',
      }),
    BadRequestException,
  );

  // Existing session was revoked by password reset
  await assert.rejects(
    () =>
      controller.me(
        { headers: { cookie: `th_session=${encodeURIComponent(existingSessionToken)}` } },
        createMockExpressRes(),
      ),
    UnauthorizedException,
  );

  // Old password rejected, new password succeeds
  await assert.rejects(
    () =>
      controller.login(
        { email: 'active@example.com', password: 'OldTalent!2026' },
        createMockExpressRes(),
      ),
    UnauthorizedException,
  );
  const reLogin = await controller.login(
    { email: 'active@example.com', password: 'NewTalent!2026' },
    createMockExpressRes(),
  );
  assert.equal(reLogin.data.email, 'active@example.com');
});

test('PendingRegistration verify-before-create lifecycle: resend invalidates old token, expired/invalid/reused tokens create no User, concurrent verify creates one ACTIVE TALENT User, and role escalation is rejected', async () => {
  await assert.rejects(() =>
    validationPipe.transform(
      {
        fullName: 'Role Escalator',
        email: 'escalator@example.com',
        password: 'TalentPass!2026',
        role: 'ADMIN',
      },
      { type: 'body', metatype: RegisterDto },
    ),
  );

  const mockPrisma = createInMemoryStorePrisma();
  const { controller, sentEmails } = createAuthStack(mockPrisma);

  await controller.register({
    fullName: 'Meera Nair',
    email: 'meera@example.com',
    password: 'TalentPass!2026',
  });
  assert.equal(mockPrisma.usersByEmail.size, 0);
  assert.equal(mockPrisma.pendingRegistrations.size, 1);

  const firstToken = extractQueryTokenFromText(sentEmails[0].text);

  // Resend issues new token and invalidates first token
  await controller.requestEmailVerification({ email: 'meera@example.com' }, { ip: '127.0.0.1' });
  assert.equal(mockPrisma.usersByEmail.size, 0);
  assert.equal(sentEmails.length, 2);
  const secondToken = extractQueryTokenFromText(sentEmails[1].text);
  assert.notEqual(secondToken, firstToken);

  await assert.rejects(
    () => controller.confirmEmailVerification({ token: firstToken }),
    BadRequestException,
  );
  assert.equal(mockPrisma.usersByEmail.size, 0);

  // Invalid and expired tokens create no User
  await assert.rejects(
    () => controller.confirmEmailVerification({ token: 'invalid-token-value-1234' }),
    BadRequestException,
  );
  const pendingRec = mockPrisma.pendingRegistrations.get('meera@example.com');
  pendingRec.expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(
    () => controller.confirmEmailVerification({ token: secondToken }),
    BadRequestException,
  );
  assert.equal(mockPrisma.usersByEmail.size, 0);

  // Restore valid registration & test concurrent verification -> exactly one User created
  await controller.register({
    fullName: 'Meera Nair',
    email: 'meera@example.com',
    password: 'TalentPass!2026',
  });
  const thirdToken = extractQueryTokenFromText(sentEmails[2].text);

  const [res1, res2] = await Promise.allSettled([
    controller.confirmEmailVerification({ token: thirdToken }),
    controller.confirmEmailVerification({ token: thirdToken }),
  ]);
  const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
  const rejected = [res1, res2].filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  assert.equal(mockPrisma.pendingRegistrations.size, 0);
  assert.equal(mockPrisma.usersByEmail.size, 1);
  const createdUser = mockPrisma.usersByEmail.get('meera@example.com');
  assert.equal(createdUser.status, 'ACTIVE');
  assert.equal(createdUser.emailVerified, true);
  assert.ok(createdUser.emailVerifiedAt instanceof Date);
  assert.equal(createdUser.role, 'TALENT');

  // Reused token cannot create another User
  await assert.rejects(
    () => controller.confirmEmailVerification({ token: thirdToken }),
    BadRequestException,
  );

  // Newly verified user can log in
  const loginRes = await controller.login(
    { email: 'meera@example.com', password: 'TalentPass!2026' },
    createMockExpressRes(),
  );
  assert.equal(loginRes.data.email, 'meera@example.com');
  assert.equal(loginRes.data.status, 'ACTIVE');
  assert.deepEqual(loginRes.data.roles, ['TALENT']);
});

test('PendingRegistration concurrent register/resend with SMTP failure preserves newer registration and compare-and-swap prevents stale token restoration', async () => {
  // 1. Concurrent registrations where first SMTP fails and second succeeds -> winning registration preserved
  const regPrisma = createInMemoryStorePrisma();
  const {
    authService: regService,
    emailService: regEmail,
    sentEmails: regEmails,
  } = createAuthStack(regPrisma);

  let sendCall = 0;
  regEmail.setTransportForTesting({
    async send(message) {
      sendCall += 1;
      if (sendCall === 1) {
        // Yield so the second concurrent register() commits its newer tokenHash before first fails
        await new Promise((r) => setTimeout(r, 25));
        throw new ServiceUnavailableException('Simulated SMTP outage on first register');
      }
      regEmails.push(message);
      return { delivered: true, provider: 'brevo_smtp', messageId: 'ok_reg_2' };
    },
  });

  const [reg1, reg2] = await Promise.allSettled([
    regService.register({
      fullName: 'First Attempt',
      email: 'race@example.com',
      password: 'TalentPass!2026',
    }),
    regService.register({
      fullName: 'Second Attempt',
      email: 'race@example.com',
      password: 'TalentPass!2026',
    }),
  ]);

  assert.deepEqual([reg1.status, reg2.status].sort(), ['fulfilled', 'rejected']);
  assert.equal(regPrisma.pendingRegistrations.size, 1);
  assert.equal(regEmails.length, 1);

  const winningRegToken = extractQueryTokenFromText(regEmails[0].text);
  await regService.confirmEmailVerification(winningRegToken);
  assert.equal(regPrisma.usersByEmail.size, 1);
  assert.equal(regPrisma.pendingRegistrations.size, 0);

  // 2. Concurrent resends where one wins CAS and stale concurrent resend cannot overwrite or restore old token
  const resendPrisma = createInMemoryStorePrisma();
  const {
    authService: resendService,
    emailService: resendEmail,
    sentEmails: resendEmails,
  } = createAuthStack(resendPrisma, { AUTH_RATE_LIMIT_MAX_REQUESTS: 10 });

  await resendService.register({
    fullName: 'Resend Race',
    email: 'resendrace@example.com',
    password: 'TalentPass!2026',
  });
  const initialToken = extractQueryTokenFromText(resendEmails[0].text);

  // Both resends succeed; only the final stored token is valid (earlier tokens invalidated)
  const [rs1, rs2] = await Promise.allSettled([
    resendService.requestEmailVerification('resendrace@example.com', '127.0.0.1'),
    resendService.requestEmailVerification('resendrace@example.com', '127.0.0.1'),
  ]);
  assert.equal(rs1.status, 'fulfilled');
  assert.equal(rs2.status, 'fulfilled');
  assert.ok(resendEmails.length >= 2 && resendEmails.length <= 3);

  const winningResendToken = extractQueryTokenFromText(resendEmails[resendEmails.length - 1].text);
  assert.notEqual(winningResendToken, initialToken);

  // Every earlier token is invalid; only winningResendToken is valid
  for (const earlierEmail of resendEmails.slice(0, -1)) {
    const earlierTok = extractQueryTokenFromText(earlierEmail.text);
    await assert.rejects(
      () => resendService.confirmEmailVerification(earlierTok),
      BadRequestException,
    );
  }

  // 3. Resend SMTP failure restores previous valid token cleanly via conditional updateMany
  resendEmail.setTransportForTesting({
    async send() {
      throw new ServiceUnavailableException('Simulated SMTP outage on resend');
    },
  });
  await assert.rejects(
    () => resendService.requestEmailVerification('resendrace@example.com', '127.0.0.1'),
    ServiceUnavailableException,
  );
  // Restored winningResendToken still verifies and creates exactly one User
  await resendService.confirmEmailVerification(winningResendToken);
  assert.equal(resendPrisma.usersByEmail.size, 1);
  assert.equal(resendPrisma.pendingRegistrations.size, 0);
});

test('Registration rate limiting enforces normalized email and IP limits (429) before password hashing or DB writes', async () => {
  const mockPrisma = createInMemoryStorePrisma();
  const { controller, passwordService } = createAuthStack(mockPrisma, {
    AUTH_RATE_LIMIT_MAX_REQUESTS: 2,
    AUTH_RATE_LIMIT_WINDOW_SECONDS: 900,
  });

  let hashCalls = 0;
  const origHash = passwordService.hashPassword.bind(passwordService);
  passwordService.hashPassword = async (pw) => {
    hashCalls += 1;
    return origHash(pw);
  };

  let dbReadCalls = 0;
  const origUserFind = mockPrisma.user.findUnique;
  mockPrisma.user.findUnique = async (args) => {
    dbReadCalls += 1;
    return origUserFind(args);
  };

  let dbWriteCalls = 0;
  const origPendingUpsert = mockPrisma.pendingRegistration.upsert;
  mockPrisma.pendingRegistration.upsert = async (args) => {
    dbWriteCalls += 1;
    return origPendingUpsert(args);
  };

  // 1. Email-based limit (max=2 across distinct IPs & case/whitespace variants)
  await controller.register(
    { fullName: 'Aria One', email: 'RateUser@Example.com', password: 'TalentPass!2026' },
    { ip: '10.0.0.1' },
  );
  await controller.register(
    { fullName: 'Aria Two', email: '  rateuser@example.com ', password: 'TalentPass!2026' },
    { ip: '10.0.0.2' },
  );

  const hashBeforeBlocked = hashCalls;
  const readsBeforeBlocked = dbReadCalls;
  const writesBeforeBlocked = dbWriteCalls;

  await assert.rejects(
    () =>
      controller.register(
        { fullName: 'Aria Three', email: 'rateuser@example.com', password: 'TalentPass!2026' },
        { ip: '10.0.0.3' },
      ),
    (err) => err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
  );
  // Blocked 429 must not hash passwords or touch the database
  assert.equal(hashCalls, hashBeforeBlocked);
  assert.equal(dbReadCalls, readsBeforeBlocked);
  assert.equal(dbWriteCalls, writesBeforeBlocked);

  // 2. IP-based limit (maxRequests * 3 = 6 across distinct emails on same IP)
  for (let i = 1; i <= 6; i++) {
    await controller.register(
      { fullName: `Ip User ${i}`, email: `ipuser${i}@example.com`, password: 'TalentPass!2026' },
      { ip: '192.168.1.50' },
    );
  }

  const hashBeforeIpBlock = hashCalls;
  const writesBeforeIpBlock = dbWriteCalls;
  await assert.rejects(
    () =>
      controller.register(
        { fullName: 'Ip Blocked', email: 'ipuser7@example.com', password: 'TalentPass!2026' },
        { ip: '192.168.1.50' },
      ),
    (err) => err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
  );
  assert.equal(hashCalls, hashBeforeIpBlock);
  assert.equal(dbWriteCalls, writesBeforeIpBlock);
});

test('Simultaneous confirmEmailVerification and requestEmailVerification completes cleanly without P2025 or duplicate Users', async () => {
  const mockPrisma = createInMemoryStorePrisma();
  const { controller, sentEmails } = createAuthStack(mockPrisma, {
    AUTH_RATE_LIMIT_MAX_REQUESTS: 10,
  });

  await controller.register(
    { fullName: 'Sim User', email: 'sim@example.com', password: 'TalentPass!2026' },
    { ip: '127.0.0.1' },
  );
  const initialToken = extractQueryTokenFromText(sentEmails[0].text);

  // Simulate verify deleting the PendingRegistration between resend's findUnique and updateMany
  const origFindUnique = mockPrisma.pendingRegistration.findUnique;
  let yielded = false;
  mockPrisma.pendingRegistration.findUnique = async (args) => {
    const res = await origFindUnique(args);
    if (!yielded && args?.where?.email === 'sim@example.com') {
      yielded = true;
      await new Promise((r) => setTimeout(r, 15));
    }
    return res;
  };

  const [resendRes, verifyRes] = await Promise.allSettled([
    controller.requestEmailVerification({ email: 'sim@example.com' }, { ip: '127.0.0.1' }),
    controller.confirmEmailVerification({ token: initialToken }),
  ]);

  assert.equal(resendRes.status, 'fulfilled');
  assert.equal(resendRes.value.data.sent, true);
  assert.equal(verifyRes.status, 'fulfilled');
  assert.equal(verifyRes.value.data.verified, true);
  assert.equal(mockPrisma.usersByEmail.size, 1);
  assert.equal(mockPrisma.pendingRegistrations.size, 0);
  // Resend did not dispatch a stale email after verification deleted the row
  assert.equal(sentEmails.length, 1);
});

test('Overlapping concurrent resends where one SMTP operation fails preserves the newer valid token', async () => {
  const mockPrisma = createInMemoryStorePrisma();
  const { controller, emailService, sentEmails } = createAuthStack(mockPrisma, {
    AUTH_RATE_LIMIT_MAX_REQUESTS: 10,
  });

  await controller.register(
    { fullName: 'Overlap Resend', email: 'overlap@example.com', password: 'TalentPass!2026' },
    { ip: '127.0.0.1' },
  );

  // First resend updates token and yields during SMTP send, then fails; second resend updates token and succeeds
  let resendSendAttempt = 0;
  emailService.setTransportForTesting({
    async send(message) {
      resendSendAttempt += 1;
      if (resendSendAttempt === 1) {
        await new Promise((r) => setTimeout(r, 30));
        throw new ServiceUnavailableException('Simulated SMTP outage on first overlapping resend');
      }
      sentEmails.push(message);
      return { delivered: true, provider: 'brevo_smtp', messageId: `ok_${sentEmails.length}` };
    },
  });

  const [rs1, rs2] = await Promise.allSettled([
    controller.requestEmailVerification({ email: 'overlap@example.com' }, { ip: '127.0.0.1' }),
    new Promise((resolve) =>
      setTimeout(
        () =>
          resolve(
            controller.requestEmailVerification(
              { email: 'overlap@example.com' },
              { ip: '127.0.0.1' },
            ),
          ),
        5,
      ),
    ),
  ]);

  assert.deepEqual([rs1.status, rs2.status].sort(), ['fulfilled', 'rejected']);
  const latestToken = extractQueryTokenFromText(sentEmails[sentEmails.length - 1].text);

  const confirmRes = await controller.confirmEmailVerification({ token: latestToken });
  assert.equal(confirmRes.data.verified, true);
  assert.equal(mockPrisma.usersByEmail.size, 1);
  assert.equal(mockPrisma.pendingRegistrations.size, 0);
});
