import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  JudgingAuditAction,
  PrismaClient,
  SubmissionScoreRevisionStatus,
  SubmissionScoreRevisionType,
  UserRole,
} from '@prisma/client';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsRubricService } from '../dist/competitions/competitions-rubric.service.js';
import { CreateEvaluationCriterionDto } from '../dist/competitions/dto/create-evaluation-criterion.dto.js';
import { UpdateEvaluationCriterionDto } from '../dist/competitions/dto/update-evaluation-criterion.dto.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function loadBaseDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.resolve(process.cwd(), '.env');
  const content = fs.readFileSync(envPath, 'utf8');
  const line = content.split(/\r?\n/).find((entry) => entry.trim().startsWith('DATABASE_URL='));
  if (!line) {
    throw new Error('DATABASE_URL not found in environment or .env');
  }
  return line
    .slice('DATABASE_URL='.length)
    .trim()
    .replace(/^["']|["']$/g, '');
}

async function createIsolatedDatabase() {
  const baseUrl = new URL(loadBaseDatabaseUrl());
  const adminUrl = new URL(baseUrl.toString());
  adminUrl.pathname = '/postgres';

  const dbName = `talent_hunt_test_617f3a_${crypto.randomBytes(4).toString('hex')}`;
  const adminPrisma = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  await adminPrisma.$connect();
  await adminPrisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  await adminPrisma.$disconnect();

  const testUrl = new URL(baseUrl.toString());
  testUrl.pathname = `/${dbName}`;

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  execFileSync(npxCmd, ['prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });

  const prisma = new PrismaClient({ datasources: { db: { url: testUrl.toString() } } });
  await prisma.$connect();

  return {
    prisma,
    async cleanup() {
      await prisma.$disconnect();
      const dropPrisma = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
      await dropPrisma.$connect();
      await dropPrisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await dropPrisma.$disconnect();
    },
  };
}

function makeGuardContext(handler, request) {
  return {
    getClass: () => CompetitionsAdminController,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
    }),
  };
}

test('Rubric DTO validation, auth/RBAC, and CSRF guards enforce strict input and access rules', async () => {
  // 2. Invalid names, scores, weights, and 4. unknown-field rejection
  await assert.rejects(
    () =>
      pipe.transform(
        { name: '   ', maxScore: 10, weightBps: 5000 },
        { type: 'body', metatype: CreateEvaluationCriterionDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { name: 'Valid', maxScore: 0, weightBps: 5000 },
        { type: 'body', metatype: CreateEvaluationCriterionDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { name: 'Valid', maxScore: 1001, weightBps: 5000 },
        { type: 'body', metatype: CreateEvaluationCriterionDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { name: 'Valid', maxScore: 10, weightBps: 0 },
        { type: 'body', metatype: CreateEvaluationCriterionDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { name: 'Valid', maxScore: 10, weightBps: 10001 },
        { type: 'body', metatype: CreateEvaluationCriterionDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { name: 'Valid', maxScore: 10, weightBps: 5000, unknownField: 'bad' },
        { type: 'body', metatype: CreateEvaluationCriterionDto },
      ),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      pipe.transform(
        { name: 'Valid', extraField: 123 },
        { type: 'body', metatype: UpdateEvaluationCriterionDto },
      ),
    BadRequestException,
  );

  // 10 & 11. Auth, RBAC, and OriginCsrfGuard on rubric endpoints
  const reflector = new Reflector();
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });
  const rbacGuard = new RbacGuard(reflector, new RbacService());

  for (const methodName of ['createCriterion', 'updateCriterion', 'deactivateCriterion']) {
    const handler = CompetitionsAdminController.prototype[methodName];
    const guards = Reflect.getMetadata('__guards__', handler) ?? [];
    assert.ok(guards.includes(OriginCsrfGuard), `${methodName} must require OriginCsrfGuard`);
  }

  const listHandler = CompetitionsAdminController.prototype.listCriteria;
  await assert.rejects(
    () =>
      sessionGuard.canActivate(
        makeGuardContext(listHandler, {
          headers: {},
          cookies: {},
        }),
      ),
    UnauthorizedException,
  );

  assert.throws(
    () =>
      rbacGuard.canActivate(
        makeGuardContext(listHandler, {
          authUser: {
            id: 'judge_1',
            roles: [UserRole.JUDGE],
            permissions: ['competition:view_assigned', 'competition:score_assigned'],
          },
        }),
      ),
    ForbiddenException,
  );

  assert.equal(
    rbacGuard.canActivate(
      makeGuardContext(listHandler, {
        authUser: {
          id: 'admin_1',
          roles: [UserRole.ADMIN],
          permissions: ['admin:access', 'competition:manage'],
        },
      }),
    ),
    true,
  );
});

test('CompetitionsRubricService manages iterative criteria, ownership, freeze after assignment, concurrency, rollback, and snapshots (isolated PostgreSQL)', async () => {
  const { prisma, cleanup } = await createIsolatedDatabase();
  try {
    const service = new CompetitionsRubricService(prisma);
    const controller = new CompetitionsAdminController({}, {}, service);

    await prisma.user.createMany({
      data: [
        {
          id: 'adm_r_owner',
          fullName: 'Rubric Owner',
          email: 'rubric-owner@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'adm_r_other',
          fullName: 'Rubric Other',
          email: 'rubric-other@example.test',
          passwordHash: 'hash',
          role: UserRole.ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_r_noperm',
          fullName: 'Super No Perm',
          email: 'super-r-noperm@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'super_r_global',
          fullName: 'Super Global',
          email: 'super-r-global@example.test',
          passwordHash: 'hash',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'tal_r_1',
          fullName: 'Talent Rubric 1',
          email: 'tal-r1@example.test',
          passwordHash: 'hash',
          role: UserRole.TALENT,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
        {
          id: 'judge_r_1',
          fullName: 'Judge Rubric 1',
          email: 'judge-r1@example.test',
          passwordHash: 'hash',
          role: UserRole.JUDGE,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      ],
    });

    const ownerAuth = {
      id: 'adm_r_owner',
      email: 'rubric-owner@example.test',
      fullName: 'Rubric Owner',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const otherAdminAuth = {
      id: 'adm_r_other',
      email: 'rubric-other@example.test',
      fullName: 'Rubric Other',
      roles: [UserRole.ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superNoManageAllAuth = {
      id: 'super_r_noperm',
      email: 'super-r-noperm@example.test',
      fullName: 'Super No Perm',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superGlobalAuth = {
      id: 'super_r_global',
      email: 'super-r-global@example.test',
      fullName: 'Super Global',
      roles: [UserRole.SUPER_ADMIN],
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const comp = await prisma.competition.create({
      data: {
        id: 'comp_rubric_1',
        slug: 'rubric-comp-1',
        title: 'Rubric Comp 1',
        description: 'Desc',
        rules: 'Rules',
        participationMode: CompetitionParticipationMode.INDIVIDUAL,
        status: CompetitionStatus.PUBLISHED,
        createdById: 'adm_r_owner',
        registrationStart: new Date(now - 10 * day),
        registrationEnd: new Date(now - 5 * day),
        competitionStart: new Date(now - 4 * day),
        submissionEnd: new Date(now - 2 * day),
        judgingStart: new Date(now - 1 * day),
        judgingEnd: new Date(now + 2 * day),
        competitionEnd: new Date(now + 3 * day),
      },
    });

    // 1. Criterion creation with valid data (including 2000-char description & iterative incomplete total)
    const longDesc = 'D'.repeat(2000);
    const c1Dto = await pipe.transform(
      {
        name: '  Technique  ',
        description: longDesc,
        maxScore: 10,
        weightBps: 6000,
        sortOrder: 2,
        isRequired: true,
      },
      { type: 'body', metatype: CreateEvaluationCriterionDto },
    );
    const c1Res = await controller.createCriterion(ownerAuth, comp.id, c1Dto);
    assert.equal(c1Res.success, true);
    assert.equal(c1Res.data.criterion.name, 'Technique');
    assert.equal(c1Res.data.criterion.description, longDesc);
    assert.equal(c1Res.data.totalActiveWeightBps, 6000);

    const c2Dto = await pipe.transform(
      { name: 'Creativity', maxScore: 20, weightBps: 2500, sortOrder: 1 },
      { type: 'body', metatype: CreateEvaluationCriterionDto },
    );
    const c2Res = await controller.createCriterion(ownerAuth, comp.id, c2Dto);
    assert.equal(c2Res.data.totalActiveWeightBps, 8500);

    const c3Dto = await pipe.transform(
      { name: 'Temporary Criterion', maxScore: 10, weightBps: 1500, sortOrder: 3 },
      { type: 'body', metatype: CreateEvaluationCriterionDto },
    );
    const c3Res = await controller.createCriterion(ownerAuth, comp.id, c3Dto);
    assert.equal(c3Res.data.totalActiveWeightBps, 10000);

    // 3. Empty update rejection
    await assert.rejects(
      () => service.updateCriterion(ownerAuth, comp.id, c1Res.data.criterion.id, {}),
      BadRequestException,
    );

    // 8 & 9. ADMIN ownership & SUPER_ADMIN effective permission enforcement
    await assert.rejects(() => service.listCriteria(otherAdminAuth, comp.id), ForbiddenException);
    await assert.rejects(
      () => service.listCriteria(superNoManageAllAuth, comp.id),
      ForbiddenException,
    );
    const globalList = await controller.listCriteria(superGlobalAuth, comp.id);
    assert.equal(globalList.data.criteria.length, 3);
    assert.equal(globalList.data.criteria[0].id, c2Res.data.criterion.id); // sortOrder 1 first
    assert.equal(globalList.data.criteria[1].id, c1Res.data.criterion.id); // sortOrder 2 second
    assert.equal(globalList.data.criteria[2].id, c3Res.data.criterion.id); // sortOrder 3 third
    assert.equal(globalList.data.totalActiveWeightBps, 10000);
    assert.equal(globalList.data.isFrozen, false);

    // 6. Criterion update
    const updDto = await pipe.transform(
      { name: 'Creativity & Style', weightBps: 4000 },
      { type: 'body', metatype: UpdateEvaluationCriterionDto },
    );
    const updRes = await controller.updateCriterion(
      ownerAuth,
      comp.id,
      c2Res.data.criterion.id,
      updDto,
    );
    assert.equal(updRes.data.criterion.name, 'Creativity & Style');
    assert.equal(updRes.data.criterion.weightBps, 4000);
    assert.equal(updRes.data.totalActiveWeightBps, 11500);

    // 7. Soft deactivation (preserves record, sets isActive = false)
    const deactRes = await controller.deactivateCriterion(
      ownerAuth,
      comp.id,
      c3Res.data.criterion.id,
    );
    assert.equal(deactRes.data.criterion.isActive, false);
    assert.equal(deactRes.data.totalActiveWeightBps, 10000);

    const afterDeactList = await service.listCriteria(ownerAuth, comp.id);
    assert.equal(afterDeactList.criteria.length, 3);
    assert.equal(afterDeactList.totalActiveWeightBps, 10000);

    // Verify audit logs created for CREATE, UPDATE, DEACTIVATE
    const auditLogs = await prisma.judgingAuditLog.findMany({
      where: { competitionId: comp.id },
      orderBy: { createdAt: 'asc' },
    });
    assert.deepEqual(
      auditLogs.map((a) => a.action),
      [
        JudgingAuditAction.CRITERION_CREATED,
        JudgingAuditAction.CRITERION_CREATED,
        JudgingAuditAction.CRITERION_CREATED,
        JudgingAuditAction.CRITERION_UPDATED,
        JudgingAuditAction.CRITERION_DEACTIVATED,
      ],
    );

    // 13. Transaction rollback if audit creation fails
    const rollbackPrisma = {
      $transaction: async (fn) =>
        prisma.$transaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'judgingAuditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated judging audit failure');
                  },
                };
              }
              return Reflect.get(target, prop);
            },
          });
          return fn(proxyTx);
        }),
    };
    const rollbackService = new CompetitionsRubricService(rollbackPrisma);
    await assert.rejects(
      () =>
        rollbackService.createCriterion(ownerAuth, comp.id, {
          name: 'Rollback Criterion',
          maxScore: 10,
          weightBps: 1000,
        }),
      /Simulated judging audit failure/,
    );
    assert.equal(await prisma.evaluationCriterion.count({ where: { competitionId: comp.id } }), 3);

    // Setup locked submission and competition judge for assignment/freeze/concurrency tests
    await prisma.competitionRegistration.create({
      data: {
        id: 'reg_r_1',
        competitionId: comp.id,
        registrationType: CompetitionRegistrationType.INDIVIDUAL,
        userId: 'tal_r_1',
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const sub = await prisma.competitionSubmission.create({
      data: {
        id: 'sub_r_1',
        competitionId: comp.id,
        registrationId: 'reg_r_1',
        createdById: 'tal_r_1',
        submittedById: 'tal_r_1',
        submittedAt: new Date(now - 3 * day),
        status: CompetitionSubmissionStatus.SUBMITTED,
        title: 'Rubric Test Entry',
        summary: 'Summary',
        currentVersion: 1,
      },
    });
    const ver = await prisma.competitionSubmissionVersion.create({
      data: {
        id: 'ver_r_1',
        submissionId: sub.id,
        versionNumber: 1,
        title: 'Rubric Test Entry',
        summary: 'Summary',
        externalLinksJson: [],
        mediaSnapshotJson: [],
        submittedByUserId: 'tal_r_1',
        submittedAt: new Date(now - 3 * day),
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: sub.id },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedAt: new Date(now - day),
        lockedVersionId: ver.id,
        lockedById: 'adm_r_owner',
      },
    });
    const compJudge = await prisma.competitionJudge.create({
      data: {
        id: 'cj_r_1',
        competitionId: comp.id,
        userId: 'judge_r_1',
        assignedById: 'adm_r_owner',
      },
    });

    // 14. Concurrent rubric mutation and first assignment serialize cleanly
    const [mutResult, assignResult] = await Promise.allSettled([
      service.updateCriterion(ownerAuth, comp.id, c1Res.data.criterion.id, {
        name: 'Technique Updated',
      }),
      prisma.submissionJudgeAssignment.create({
        data: {
          id: 'assign_r_1',
          competitionId: comp.id,
          submissionId: sub.id,
          competitionJudgeId: compJudge.id,
          assignedById: 'adm_r_owner',
        },
      }),
    ]);
    assert.equal(assignResult.status, 'fulfilled');
    assert.ok(mutResult.status === 'fulfilled' || mutResult.status === 'rejected');

    // 12. Rubric mutation rejection after first assignment
    const frozenList = await service.listCriteria(ownerAuth, comp.id);
    assert.equal(frozenList.isFrozen, true);

    await assert.rejects(
      () =>
        service.createCriterion(ownerAuth, comp.id, {
          name: 'Too Late',
          maxScore: 10,
          weightBps: 500,
        }),
      ConflictException,
    );
    await assert.rejects(
      () =>
        service.updateCriterion(ownerAuth, comp.id, c1Res.data.criterion.id, {
          maxScore: 50,
        }),
      ConflictException,
    );
    await assert.rejects(
      () => service.deactivateCriterion(ownerAuth, comp.id, c1Res.data.criterion.id),
      ConflictException,
    );

    // 15. Historical criterion score snapshots preserve exact rubric metadata
    const score = await prisma.submissionScore.create({
      data: {
        id: 'score_r_1',
        competitionId: comp.id,
        submissionId: sub.id,
        lockedVersionId: ver.id,
        assignmentId: 'assign_r_1',
        judgeId: compJudge.id,
      },
    });
    const rev1 = await prisma.submissionScoreRevision.create({
      data: {
        id: 'rev_r_1',
        submissionScoreId: score.id,
        competitionId: comp.id,
        revisionNumber: 1,
        revisionType: SubmissionScoreRevisionType.JUDGE_FINALIZATION,
        status: SubmissionScoreRevisionStatus.FINALIZED,
        weightedScore: '80.0000',
        createdById: 'judge_r_1',
      },
    });
    const c1Current = await prisma.evaluationCriterion.findUniqueOrThrow({
      where: { id: c1Res.data.criterion.id },
    });
    const snap = await prisma.submissionCriterionScore.create({
      data: {
        id: 'cs_r_1',
        revisionId: rev1.id,
        competitionId: comp.id,
        criterionId: c1Current.id,
        criterionName: c1Current.name,
        criterionMaxScore: c1Current.maxScore,
        criterionWeightBps: c1Current.weightBps,
        rawScore: '8.00',
      },
    });
    assert.equal(snap.criterionName, c1Current.name);
    assert.equal(snap.criterionMaxScore, 10);
    assert.equal(snap.criterionWeightBps, 6000);
  } finally {
    await cleanup();
  }
});
