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
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { HEADERS_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  OpportunityStatus,
  OpportunityType,
  OrganizationMemberRole,
  OrganizationType,
  OrganizationVerificationStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { OpportunitiesRecruiterController } from '../dist/opportunities/opportunities-recruiter.controller.js';
import { OpportunitiesService } from '../dist/opportunities/opportunities.service.js';
import { CreateOpportunityDto } from '../dist/opportunities/dto/create-opportunity.dto.js';
import { ListRecruiterOpportunitiesQueryDto } from '../dist/opportunities/dto/list-recruiter-opportunities-query.dto.js';
import { UpdateOpportunityDto } from '../dist/opportunities/dto/update-opportunity.dto.js';
import { ROLE_PERMISSION_MAP } from '../dist/rbac/rbac.catalog.js';
import { PERMISSIONS_KEY, ROLES_KEY } from '../dist/rbac/rbac.decorators.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function loadBaseDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.resolve(process.cwd(), '.env');
  const content = fs.readFileSync(envPath, 'utf8');
  const line = content.split(/\r?\n/).find((entry) => entry.trim().startsWith('DATABASE_URL='));
  if (!line) {
    throw new Error('DATABASE_URL not found in apps/api/.env');
  }
  return line.slice('DATABASE_URL='.length).trim();
}

async function createIsolatedDatabase() {
  const baseUrl = new URL(loadBaseDatabaseUrl());
  const schema = `test_opps_${crypto.randomBytes(4).toString('hex')}`;
  baseUrl.searchParams.set('schema', schema);
  const databaseUrl = baseUrl.toString();

  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
    shell: true,
  });

  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });
  await prisma.$connect();

  return {
    prisma,
    async cleanup() {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await prisma.$disconnect();
    },
  };
}

function makeAuthUser(id, role, permissions = ROLE_PERMISSION_MAP[role]) {
  return {
    id,
    email: `${id}@example.test`,
    fullName: `User ${id}`,
    role,
    roles: [role],
    permissions: [...permissions],
    status: AccountStatus.ACTIVE,
    onboardingComplete: true,
    emailVerifiedAt: new Date().toISOString(),
  };
}

test('opportunity DTOs, controller metadata, and recruiter permissions enforce validation and RBAC', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const validCreate = await pipe.transform(
    {
      organizationId: 'org_valid_1234',
      type: OpportunityType.JOB,
      title: '  Sound   Designer  ',
      description: 'Looking for an experienced sound designer for feature film post-production.',
      isRemote: true,
    },
    { type: 'body', metatype: CreateOpportunityDto },
  );
  assert.equal(validCreate.title, 'Sound Designer');
  assert.equal(validCreate.isRemote, true);

  await assert.rejects(() =>
    pipe.transform(
      {
        organizationId: 'org_valid_1234',
        type: 'INVALID_TYPE',
        title: 'X',
        description: 'short',
      },
      { type: 'body', metatype: CreateOpportunityDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform(
      {
        organizationId: 'bad id!',
      },
      { type: 'query', metatype: ListRecruiterOpportunitiesQueryDto },
    ),
  );

  const validUpdate = await pipe.transform(
    {
      requirements: null,
      expectedVersion: 2,
    },
    { type: 'body', metatype: UpdateOpportunityDto },
  );
  assert.equal(validUpdate.requirements, null);
  assert.equal(validUpdate.expectedVersion, 2);

  const reflector = new Reflector();
  assert.equal(
    Reflect.getMetadata(PATH_METADATA, OpportunitiesRecruiterController),
    'recruiter/opportunities',
  );
  assert.deepEqual(reflector.get(ROLES_KEY, OpportunitiesRecruiterController), [
    UserRole.RECRUITER,
  ]);
  assert.deepEqual(reflector.get(PERMISSIONS_KEY, OpportunitiesRecruiterController), [
    'opportunity:manage_self',
  ]);

  const listHeaders =
    Reflect.getMetadata(
      HEADERS_METADATA,
      OpportunitiesRecruiterController.prototype.listOrganizationOpportunities,
    ) ?? [];
  assert.ok(
    listHeaders.some(
      (header) =>
        header.name === 'Cache-Control' && header.value === 'no-store, max-age=0, must-revalidate',
    ),
  );

  const guard = new RbacGuard(reflector, new RbacService({}));
  assert.throws(
    () =>
      guard.canActivate({
        getClass: () => OpportunitiesRecruiterController,
        getHandler: () => OpportunitiesRecruiterController.prototype.createOpportunity,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: makeAuthUser('u_talent', UserRole.TALENT, ['competition:participate']),
          }),
        }),
      }),
    ForbiddenException,
  );
});

test('opportunities CRUD, ownership, verification gating, lifecycle transitions, and concurrency', async () => {
  const db = await createIsolatedDatabase();
  try {
    const ownerId = 'opp_owner_1';
    const adminId = 'opp_admin_1';
    const memberId = 'opp_member_1';
    const outsiderId = 'opp_outsider_1';
    const superAdminId = 'opp_super_1';

    await db.prisma.user.createMany({
      data: [
        {
          id: ownerId,
          email: 'owner@opp.test',
          passwordHash: 'hash',
          fullName: 'Org Owner',
          role: UserRole.RECRUITER,
          status: AccountStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
        {
          id: adminId,
          email: 'admin@opp.test',
          passwordHash: 'hash',
          fullName: 'Org Admin',
          role: UserRole.RECRUITER,
          status: AccountStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
        {
          id: memberId,
          email: 'member@opp.test',
          passwordHash: 'hash',
          fullName: 'Org Member',
          role: UserRole.RECRUITER,
          status: AccountStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
        {
          id: outsiderId,
          email: 'outsider@opp.test',
          passwordHash: 'hash',
          fullName: 'Outsider Recruiter',
          role: UserRole.RECRUITER,
          status: AccountStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
        {
          id: superAdminId,
          email: 'super@opp.test',
          passwordHash: 'hash',
          fullName: 'Super Admin',
          role: UserRole.SUPER_ADMIN,
          status: AccountStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      ],
    });

    const category = await db.prisma.talentCategory.create({
      data: {
        id: 'cat_audio_1',
        slug: 'audio-production',
        name: 'Audio Production',
        isActive: true,
      },
    });

    const verifiedOrg = await db.prisma.organization.create({
      data: {
        id: 'org_verified_1',
        slug: 'verified-studio',
        name: 'Verified Studio',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
        verificationStatus: OrganizationVerificationStatus.VERIFIED,
        verifiedAt: new Date(),
        ownerId,
      },
    });

    const unverifiedOrg = await db.prisma.organization.create({
      data: {
        id: 'org_unverified_1',
        slug: 'unverified-studio',
        name: 'Unverified Studio',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
        verificationStatus: OrganizationVerificationStatus.UNVERIFIED,
        ownerId,
      },
    });

    await db.prisma.organizationMember.createMany({
      data: [
        { organizationId: verifiedOrg.id, userId: ownerId, role: OrganizationMemberRole.OWNER },
        { organizationId: verifiedOrg.id, userId: adminId, role: OrganizationMemberRole.ADMIN },
        { organizationId: verifiedOrg.id, userId: memberId, role: OrganizationMemberRole.MEMBER },
        { organizationId: unverifiedOrg.id, userId: ownerId, role: OrganizationMemberRole.OWNER },
      ],
    });

    const service = new OpportunitiesService(db.prisma);
    const ownerUser = makeAuthUser(ownerId, UserRole.RECRUITER);
    const adminUser = makeAuthUser(adminId, UserRole.RECRUITER);
    const memberUser = makeAuthUser(memberId, UserRole.RECRUITER);
    const outsiderUser = makeAuthUser(outsiderId, UserRole.RECRUITER);
    const superAdminUser = makeAuthUser(superAdminId, UserRole.SUPER_ADMIN);

    const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const pastDeadline = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    // Past deadline and invalid category rejected
    await assert.rejects(
      () =>
        service.createOpportunity(ownerUser, {
          organizationId: verifiedOrg.id,
          type: OpportunityType.JOB,
          title: 'Expired Role',
          description: 'This role has a past deadline and must be rejected.',
          deadlineAt: pastDeadline,
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.createOpportunity(ownerUser, {
          organizationId: verifiedOrg.id,
          type: OpportunityType.JOB,
          title: 'Bad Category Role',
          description: 'This role references a non-existent category.',
          categoryId: 'cat_missing_1234',
        }),
      BadRequestException,
    );

    // Missing organization -> 404
    await assert.rejects(
      () =>
        service.createOpportunity(ownerUser, {
          organizationId: 'org_missing_1234',
          type: OpportunityType.JOB,
          title: 'Missing Org Role',
          description: 'Organization does not exist.',
        }),
      NotFoundException,
    );

    // MEMBER and outsider cannot create
    await assert.rejects(
      () =>
        service.createOpportunity(memberUser, {
          organizationId: verifiedOrg.id,
          type: OpportunityType.JOB,
          title: 'Member Attempt',
          description: 'Members cannot create opportunities.',
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.createOpportunity(outsiderUser, {
          organizationId: verifiedOrg.id,
          type: OpportunityType.JOB,
          title: 'Outsider Attempt',
          description: 'Outsiders cannot create opportunities.',
        }),
      ForbiddenException,
    );

    // OWNER creates DRAFT opportunity
    const created = await service.createOpportunity(ownerUser, {
      organizationId: verifiedOrg.id,
      type: OpportunityType.AUDITION,
      title: 'Lead Acoustic Vocalist',
      description: 'Auditioning lead acoustic vocalists for upcoming studio session.',
      requirements: '2+ years live or studio vocal experience.',
      categoryId: category.id,
      location: 'Mumbai, IN',
      isRemote: false,
      compensationText: 'Paid per session',
      deadlineAt: futureDeadline,
    });
    assert.equal(created.opportunity.status, OpportunityStatus.DRAFT);
    assert.equal(created.opportunity.version, 1);
    assert.equal(created.opportunity.category?.id, category.id);

    const oppId = created.opportunity.id;

    // List and detail accessible to OWNER, ADMIN, MEMBER; denied to outsider & non-member SUPER_ADMIN
    const listed = await service.listOrganizationOpportunities(memberUser, {
      organizationId: verifiedOrg.id,
      status: OpportunityStatus.DRAFT,
      type: OpportunityType.AUDITION,
      page: 1,
      limit: 20,
    });
    assert.equal(listed.opportunities.length, 1);
    assert.equal(listed.pagination.total, 1);

    const detail = await service.getRecruiterOpportunityById(memberUser, oppId);
    assert.equal(detail.opportunity.id, oppId);

    await assert.rejects(
      () => service.getRecruiterOpportunityById(outsiderUser, oppId),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.getRecruiterOpportunityById(superAdminUser, oppId),
      ForbiddenException,
    );

    // Empty {} and expectedVersion-only updates are rejected with 400 and do not change version or updatedAt
    await assert.rejects(
      () => service.updateOpportunity(ownerUser, oppId, {}),
      (err) =>
        err instanceof BadRequestException &&
        err.message === 'At least one opportunity field must be provided to update.',
    );
    await assert.rejects(
      () => service.updateOpportunity(ownerUser, oppId, { expectedVersion: 1 }),
      (err) =>
        err instanceof BadRequestException &&
        err.message === 'At least one opportunity field must be provided to update.',
    );
    const afterEmptyUpdates = await service.getRecruiterOpportunityById(ownerUser, oppId);
    assert.equal(afterEmptyUpdates.opportunity.version, 1);
    assert.equal(afterEmptyUpdates.opportunity.updatedAt, created.opportunity.updatedAt);

    // ADMIN updates with expectedVersion=1 -> version becomes 2
    const updated = await service.updateOpportunity(adminUser, oppId, {
      title: 'Senior Acoustic Vocalist',
      isRemote: true,
      expectedVersion: 1,
    });
    assert.equal(updated.opportunity.title, 'Senior Acoustic Vocalist');
    assert.equal(updated.opportunity.isRemote, true);
    assert.equal(updated.opportunity.version, 2);

    // Concurrent updates with stale expectedVersion=2 -> one succeeds, one throws ConflictException
    const [u1, u2] = await Promise.allSettled([
      service.updateOpportunity(ownerUser, oppId, {
        compensationText: 'INR 50,000',
        expectedVersion: 2,
      }),
      service.updateOpportunity(adminUser, oppId, {
        compensationText: 'INR 60,000',
        expectedVersion: 2,
      }),
    ]);
    assert.equal([u1, u2].filter((r) => r.status === 'fulfilled').length, 1);
    const failedUpdate = [u1, u2].find((r) => r.status === 'rejected');
    assert.ok(failedUpdate && failedUpdate.reason instanceof ConflictException);

    // Unverified organization can create DRAFT, but cannot publish (403)
    const unverifiedDraft = await service.createOpportunity(ownerUser, {
      organizationId: unverifiedOrg.id,
      type: OpportunityType.FREELANCE,
      title: 'Session Guitarist',
      description: 'Need a session guitarist for an acoustic EP.',
    });
    await assert.rejects(
      () => service.publishOpportunity(ownerUser, unverifiedDraft.opportunity.id),
      ForbiddenException,
    );

    // Cannot pause a DRAFT
    await assert.rejects(() => service.pauseOpportunity(ownerUser, oppId), ConflictException);

    // Publish -> OPEN, Pause -> PAUSED, Publish -> OPEN, Close -> CLOSED
    const published = await service.publishOpportunity(ownerUser, oppId);
    assert.equal(published.opportunity.status, OpportunityStatus.OPEN);
    assert.ok(published.opportunity.publishedAt);

    const paused = await service.pauseOpportunity(adminUser, oppId);
    assert.equal(paused.opportunity.status, OpportunityStatus.PAUSED);

    const republished = await service.publishOpportunity(ownerUser, oppId);
    assert.equal(republished.opportunity.status, OpportunityStatus.OPEN);

    const closed = await service.closeOpportunity(ownerUser, oppId);
    assert.equal(closed.opportunity.status, OpportunityStatus.CLOSED);
    assert.ok(closed.opportunity.closedAt);

    // Closed opportunities cannot be edited, published, paused, or re-closed
    await assert.rejects(
      () => service.updateOpportunity(ownerUser, oppId, { title: 'Edit Closed' }),
      ConflictException,
    );
    await assert.rejects(() => service.publishOpportunity(ownerUser, oppId), ConflictException);
    await assert.rejects(() => service.pauseOpportunity(ownerUser, oppId), ConflictException);
    await assert.rejects(() => service.closeOpportunity(ownerUser, oppId), ConflictException);

    // Missing opportunity -> 404; invalid ID -> 400
    await assert.rejects(
      () => service.getRecruiterOpportunityById(ownerUser, 'opp_missing_1234'),
      NotFoundException,
    );
    await assert.rejects(
      () => service.getRecruiterOpportunityById(ownerUser, 'bad id!'),
      BadRequestException,
    );
  } finally {
    await db.cleanup();
  }
});
