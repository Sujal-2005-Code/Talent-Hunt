import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { RegisterDto } from '../dist/auth/dto/register.dto.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { SessionService } from '../dist/auth/session.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacController } from '../dist/rbac/rbac.controller.js';
import { RequirePermissions, RequireRoles } from '../dist/rbac/rbac.decorators.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function createMockConfigService() {
  const values = {
    NODE_ENV: 'test',
    COOKIE_NAME: 'th_session',
    COOKIE_DOMAIN: undefined,
    COOKIE_SAMESITE: 'lax',
    SESSION_TTL_SECONDS: 604800,
  };
  return { get: (key) => values[key] };
}

function createRbacTestPrisma() {
  const users = new Map();
  const roles = new Map([
    [UserRole.TALENT, { id: 'role_talent', name: UserRole.TALENT }],
    [UserRole.RECRUITER, { id: 'role_recruiter', name: UserRole.RECRUITER }],
    [UserRole.JUDGE, { id: 'role_judge', name: UserRole.JUDGE }],
    [UserRole.MODERATOR, { id: 'role_moderator', name: UserRole.MODERATOR }],
    [UserRole.ADMIN, { id: 'role_admin', name: UserRole.ADMIN }],
    [UserRole.SUPER_ADMIN, { id: 'role_super_admin', name: UserRole.SUPER_ADMIN }],
  ]);
  const userRoles = [];
  const sessions = new Map();
  const auditLogs = [];
  let seq = 1;

  function hydrateAssignments(userId) {
    return userRoles
      .filter((ur) => ur.userId === userId)
      .map((ur) => {
        const role = [...roles.values()].find((r) => r.id === ur.roleId);
        if (!role) return null;
        return {
          role: {
            name: role.name,
            rolePermissions: resolvePermissionsForRoles([role.name]).map((key) => ({
              permission: { key },
            })),
          },
        };
      })
      .filter(Boolean);
  }

  function addTestUser(id, email, assignedRoles) {
    users.set(id, {
      id,
      fullName: `User ${id}`,
      email,
      role: assignedRoles[0] ?? UserRole.TALENT,
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: new Date('2026-12-16T12:00:00.000Z'),
    });
    for (const r of assignedRoles) {
      const roleRec = roles.get(r);
      if (roleRec) {
        userRoles.push({ id: `ur_${seq++}`, userId: id, roleId: roleRec.id });
      }
    }
  }

  const prisma = {
    users,
    userRoles,
    sessions,
    auditLogs,
    addTestUser,
    $transaction: async (cb) => cb(prisma),
    user: {
      findUnique: async ({ where }) => {
        if (where.id) return users.get(where.id) ?? null;
        if (where.email) return [...users.values()].find((u) => u.email === where.email) ?? null;
        return null;
      },
    },
    role: {
      findUnique: async ({ where }) => roles.get(where.name) ?? null,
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
      deleteMany: async ({ where }) => {
        const before = userRoles.length;
        for (let i = userRoles.length - 1; i >= 0; i -= 1) {
          if (userRoles[i].userId === where.userId && userRoles[i].roleId === where.roleId) {
            userRoles.splice(i, 1);
          }
        }
        return { count: before - userRoles.length };
      },
    },
    roleAuditLog: {
      create: async ({ data }) => {
        const log = { id: `audit_${seq++}`, ...data, createdAt: new Date() };
        auditLogs.push(log);
        return log;
      },
    },
    session: {
      create: async ({ data }) => {
        const rec = {
          id: `ses_${seq++}`,
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          lastActiveAt: new Date(),
          revokedAt: null,
          createdAt: new Date(),
        };
        sessions.set(rec.tokenHash, rec);
        return { id: rec.id, expiresAt: rec.expiresAt };
      },
      findUnique: async ({ where }) => {
        const rec = sessions.get(where.tokenHash);
        if (!rec) return null;
        const user = users.get(rec.userId);
        return user ? { ...rec, user: { ...user, userRoles: hydrateAssignments(user.id) } } : null;
      },
      updateMany: async () => ({ count: 0 }),
    },
  };

  return prisma;
}

async function simulateGuardedCall({
  sessionGuard,
  rbacGuard,
  controller,
  methodName,
  cookieHeader,
  extraHeaders = {},
}) {
  const request = {
    headers: {
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
      ...extraHeaders,
    },
  };
  const response = {
    clearCookie() {},
  };

  const context = {
    getHandler: () => controller[methodName],
    getClass: () => RbacController,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  };

  // Authentication MUST execute before authorization
  await sessionGuard.canActivate(context);
  if (rbacGuard) {
    rbacGuard.canActivate(context);
  }
  return controller[methodName](request.authUser);
}

test('RBAC guards enforce authentication (401), role separation (403), and multi-role access', async () => {
  const prisma = createRbacTestPrisma();
  prisma.addTestUser('u_talent', 'talent@example.com', [UserRole.TALENT]);
  prisma.addTestUser('u_recruiter', 'recruiter@example.com', [UserRole.RECRUITER]);
  prisma.addTestUser('u_judge', 'judge@example.com', [UserRole.JUDGE]);
  prisma.addTestUser('u_mod', 'mod@example.com', [UserRole.MODERATOR]);
  prisma.addTestUser('u_admin', 'admin@example.com', [UserRole.ADMIN]);
  prisma.addTestUser('u_super', 'super@example.com', [UserRole.SUPER_ADMIN]);
  prisma.addTestUser('u_multi', 'multi@example.com', [UserRole.TALENT, UserRole.JUDGE]);
  prisma.addTestUser('u_empty', 'empty@example.com', []);

  const rbacService = new RbacService(prisma);
  const sessionService = new SessionService(prisma, createMockConfigService(), rbacService);
  const sessionGuard = new SessionAuthGuard(sessionService);
  const rbacGuard = new RbacGuard(new Reflector(), rbacService);
  const controller = new RbacController();

  const cookieFor = async (userId) => {
    const ses = await sessionService.createSession(userId);
    return `th_session=${encodeURIComponent(ses.rawToken)}`;
  };

  const talentCookie = await cookieFor('u_talent');
  const recruiterCookie = await cookieFor('u_recruiter');
  const judgeCookie = await cookieFor('u_judge');
  const modCookie = await cookieFor('u_mod');
  const adminCookie = await cookieFor('u_admin');
  const superCookie = await cookieFor('u_super');
  const multiCookie = await cookieFor('u_multi');
  const emptyCookie = await cookieFor('u_empty');

  // Unauthenticated request receives 401 before authorization
  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getTalentProtectedResource',
        cookieHeader: undefined,
      }),
    UnauthorizedException,
  );

  // Role-specific endpoints allow matching roles
  const talentRes = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getTalentProtectedResource',
    cookieHeader: talentCookie,
  });
  assert.equal(talentRes.data.scope, UserRole.TALENT);

  const recruiterRes = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getRecruiterProtectedResource',
    cookieHeader: recruiterCookie,
  });
  assert.equal(recruiterRes.data.scope, UserRole.RECRUITER);

  const judgeRes = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getJudgeProtectedResource',
    cookieHeader: judgeCookie,
  });
  assert.equal(judgeRes.data.scope, UserRole.JUDGE);

  const modRes = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getModeratorProtectedResource',
    cookieHeader: modCookie,
  });
  assert.equal(modRes.data.scope, UserRole.MODERATOR);

  const adminRes = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getAdminProtectedResource',
    cookieHeader: adminCookie,
  });
  assert.equal(adminRes.data.scope, UserRole.ADMIN);

  const superAdminRes = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getSuperAdminProtectedResource',
    cookieHeader: superCookie,
  });
  assert.equal(superAdminRes.data.scope, UserRole.SUPER_ADMIN);

  // Authenticated unauthorized users receive 403
  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getRecruiterProtectedResource',
        cookieHeader: talentCookie,
      }),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getAdminProtectedResource',
        cookieHeader: modCookie,
      }),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getSuperAdminProtectedResource',
        cookieHeader: adminCookie,
      }),
    ForbiddenException,
  );

  // Client-supplied role headers cannot elevate privileges
  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getAdminProtectedResource',
        cookieHeader: talentCookie,
        extraHeaders: {
          'x-user-role': 'SUPER_ADMIN',
          'x-roles': 'ADMIN,SUPER_ADMIN',
        },
      }),
    ForbiddenException,
  );

  // Multiple roles assigned to one user (TALENT + JUDGE) allow both without granting ADMIN
  const multiTalent = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getTalentProtectedResource',
    cookieHeader: multiCookie,
  });
  assert.deepEqual(multiTalent.data.roles, [UserRole.TALENT, UserRole.JUDGE]);

  const multiJudge = await simulateGuardedCall({
    sessionGuard,
    rbacGuard,
    controller,
    methodName: 'getJudgeProtectedResource',
    cookieHeader: multiCookie,
  });
  assert.equal(multiJudge.data.scope, UserRole.JUDGE);

  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getAdminProtectedResource',
        cookieHeader: multiCookie,
      }),
    ForbiddenException,
  );

  // User with missing roles in DB fails closed with 403
  await assert.rejects(
    () =>
      simulateGuardedCall({
        sessionGuard,
        rbacGuard,
        controller,
        methodName: 'getTalentProtectedResource',
        cookieHeader: emptyCookie,
      }),
    ForbiddenException,
  );
});

test('RbacGuard denies by default on unannotated routes or missing permissions and rejects missing auth context', () => {
  const prisma = createRbacTestPrisma();
  const rbacService = new RbacService(prisma);
  const rbacGuard = new RbacGuard(new Reflector(), rbacService);

  class TestPolicyController {
    unannotated() {
      return 'should not run';
    }

    permissionOnly() {
      return 'ok';
    }
  }
  RequirePermissions('admin:manage_settings')(
    TestPolicyController.prototype,
    'permissionOnly',
    Object.getOwnPropertyDescriptor(TestPolicyController.prototype, 'permissionOnly'),
  );
  RequireRoles(UserRole.TALENT)(
    TestPolicyController.prototype,
    'permissionOnly',
    Object.getOwnPropertyDescriptor(TestPolicyController.prototype, 'permissionOnly'),
  );

  // Missing authUser throws 401
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => TestPolicyController.prototype.unannotated,
        getClass: () => TestPolicyController,
        switchToHttp: () => ({ getRequest: () => ({}) }),
      }),
    UnauthorizedException,
  );

  // Unannotated handler protected by RbacGuard denies by default (403)
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => TestPolicyController.prototype.unannotated,
        getClass: () => TestPolicyController,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: {
              id: 'u1',
              roles: [UserRole.SUPER_ADMIN],
              permissions: resolvePermissionsForRoles([UserRole.SUPER_ADMIN]),
            },
          }),
        }),
      }),
    ForbiddenException,
  );

  // Having the role without the required permission still denies (403)
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => TestPolicyController.prototype.permissionOnly,
        getClass: () => TestPolicyController,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: {
              id: 'u1',
              roles: [UserRole.TALENT],
              permissions: ['profile:read_self'],
            },
          }),
        }),
      }),
    ForbiddenException,
  );
});

test('Role management security prevents self-escalation, registration tampering, and unauthorized SUPER_ADMIN grants', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  // Registration payload tampering rejected by ValidationPipe
  await assert.rejects(() =>
    pipe.transform(
      {
        fullName: 'Role Tamperer',
        email: 'tamper@example.com',
        password: 'TalentPass!2026',
        role: 'SUPER_ADMIN',
      },
      { type: 'body', metatype: RegisterDto },
    ),
  );

  const prisma = createRbacTestPrisma();
  prisma.addTestUser('u_talent', 'talent@example.com', [UserRole.TALENT]);
  prisma.addTestUser('u_mod', 'mod@example.com', [UserRole.MODERATOR]);
  prisma.addTestUser('u_admin', 'admin@example.com', [UserRole.ADMIN]);
  prisma.addTestUser('u_super', 'super@example.com', [UserRole.SUPER_ADMIN]);

  const rbacService = new RbacService(prisma);

  const actorFor = (id, role) => ({
    id,
    roles: [role],
    permissions: resolvePermissionsForRoles([role]),
  });

  // Self-role escalation blocked even for ADMIN or SUPER_ADMIN
  await assert.rejects(
    () =>
      rbacService.assignRoleToUser({
        actor: actorFor('u_talent', UserRole.TALENT),
        targetUserId: 'u_talent',
        roleName: UserRole.ADMIN,
      }),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      rbacService.assignRoleToUser({
        actor: actorFor('u_admin', UserRole.ADMIN),
        targetUserId: 'u_admin',
        roleName: UserRole.SUPER_ADMIN,
      }),
    ForbiddenException,
  );

  // Moderator cannot assign roles
  await assert.rejects(
    () =>
      rbacService.assignRoleToUser({
        actor: actorFor('u_mod', UserRole.MODERATOR),
        targetUserId: 'u_talent',
        roleName: UserRole.JUDGE,
      }),
    ForbiddenException,
  );

  // ADMIN can assign JUDGE to another user (and audit log is recorded), but CANNOT assign SUPER_ADMIN
  const assignedJudge = await rbacService.assignRoleToUser({
    actor: actorFor('u_admin', UserRole.ADMIN),
    targetUserId: 'u_talent',
    roleName: UserRole.JUDGE,
    reason: 'Approved competition panel onboarding',
  });
  assert.deepEqual(assignedJudge, { assigned: true });
  assert.equal(prisma.auditLogs.length, 1);
  assert.equal(prisma.auditLogs[0].roleName, UserRole.JUDGE);
  assert.equal(prisma.auditLogs[0].action, 'ASSIGN');

  await assert.rejects(
    () =>
      rbacService.assignRoleToUser({
        actor: actorFor('u_admin', UserRole.ADMIN),
        targetUserId: 'u_talent',
        roleName: UserRole.SUPER_ADMIN,
      }),
    ForbiddenException,
  );

  // SUPER_ADMIN can assign SUPER_ADMIN with audit log
  const assignedSuper = await rbacService.assignRoleToUser({
    actor: actorFor('u_super', UserRole.SUPER_ADMIN),
    targetUserId: 'u_admin',
    roleName: UserRole.SUPER_ADMIN,
    reason: 'Promoted system operator',
  });
  assert.deepEqual(assignedSuper, { assigned: true });
  assert.equal(prisma.auditLogs.length, 2);
  assert.equal(prisma.auditLogs[1].roleName, UserRole.SUPER_ADMIN);
});
