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
import { GUARDS_METADATA, HEADERS_METADATA } from '@nestjs/common/constants.js';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OpportunityApplicationStatus,
  OpportunityStatus,
  OpportunityType,
  OrganizationMemberRole,
  OrganizationType,
  OrganizationVerificationStatus,
  PrismaClient,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { Reflector } from '@nestjs/core';
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CreateOpportunityApplicationDto } from '../dist/opportunities/dto/create-opportunity-application.dto.js';
import { ListMyApplicationsQueryDto } from '../dist/opportunities/dto/list-my-applications-query.dto.js';
import { OpportunitiesApplicationsController } from '../dist/opportunities/opportunities-applications.controller.js';
import { OpportunitiesService } from '../dist/opportunities/opportunities.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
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
  const schema = `test_opps_app_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, email, role = UserRole.TALENT) {
  return {
    id,
    fullName: `User ${id}`,
    email,
    role,
    roles: [role],
    permissions: resolvePermissionsForRoles([role]),
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

test('application DTO validation, RBAC permissions, and CSRF/cache-control metadata', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const validDto = await pipe.transform(
    {
      coverNote: '  Excited to apply with my spatial audio portfolio.  ',
      portfolioItemIds: ['  port_item_12345  ', 'port_item_67890'],
    },
    { type: 'body', metatype: CreateOpportunityApplicationDto },
  );
  assert.equal(validDto.coverNote, 'Excited to apply with my spatial audio portfolio.');
  assert.deepEqual(validDto.portfolioItemIds, ['port_item_12345', 'port_item_67890']);

  await assert.rejects(
    pipe.transform(
      { coverNote: '   ' },
      { type: 'body', metatype: CreateOpportunityApplicationDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      { coverNote: 'a'.repeat(3001) },
      { type: 'body', metatype: CreateOpportunityApplicationDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      {
        coverNote: 'Valid note',
        portfolioItemIds: [
          'item_1234567',
          'item_2234567',
          'item_3234567',
          'item_4234567',
          'item_5234567',
          'item_6234567',
          'item_7234567',
        ],
      },
      { type: 'body', metatype: CreateOpportunityApplicationDto },
    ),
    BadRequestException,
  );

  await assert.rejects(
    pipe.transform(
      { coverNote: 'Valid note', portfolioItemIds: ['bad'] },
      { type: 'body', metatype: CreateOpportunityApplicationDto },
    ),
    BadRequestException,
  );

  const queryDto = await pipe.transform(
    { page: '2', limit: '50' },
    { type: 'query', metatype: ListMyApplicationsQueryDto },
  );
  assert.equal(queryDto.page, 2);
  assert.equal(queryDto.limit, 50);

  await assert.rejects(
    pipe.transform({ limit: '51' }, { type: 'query', metatype: ListMyApplicationsQueryDto }),
    BadRequestException,
  );

  // RBAC catalog checks
  assert.ok(resolvePermissionsForRoles([UserRole.TALENT]).includes('opportunity:apply'));
  for (const role of [UserRole.RECRUITER, UserRole.JUDGE, UserRole.MODERATOR, UserRole.ADMIN]) {
    assert.ok(!resolvePermissionsForRoles([role]).includes('opportunity:apply'));
  }

  // Controller guard & header metadata
  const classGuards = Reflect.getMetadata(GUARDS_METADATA, OpportunitiesApplicationsController);
  assert.deepEqual(classGuards, [SessionAuthGuard, RbacGuard]);
  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, OpportunitiesApplicationsController), [
    UserRole.TALENT,
  ]);
  assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, OpportunitiesApplicationsController), [
    'opportunity:apply',
  ]);

  const applyGuards = Reflect.getMetadata(
    GUARDS_METADATA,
    OpportunitiesApplicationsController.prototype.applyToOpportunity,
  );
  assert.deepEqual(applyGuards, [OriginCsrfGuard]);

  for (const methodName of [
    'applyToOpportunity',
    'getMyOpportunityApplication',
    'listMyApplications',
  ]) {
    const headers = Reflect.getMetadata(
      HEADERS_METADATA,
      OpportunitiesApplicationsController.prototype[methodName],
    );
    assert.ok(
      headers?.some(
        (h) => h.name === 'Cache-Control' && h.value === 'no-store, max-age=0, must-revalidate',
      ),
    );
  }

  // Real RbacGuard check for TALENT vs non-TALENT
  const guard = new RbacGuard(new Reflector(), new RbacService(undefined));
  const makeContext = (authUser) => ({
    getHandler: () => OpportunitiesApplicationsController.prototype.applyToOpportunity,
    getClass: () => OpportunitiesApplicationsController,
    switchToHttp: () => ({ getRequest: () => ({ authUser }) }),
  });
  assert.equal(
    guard.canActivate(makeContext(makeAuthUser('u1', 't@test.dev', UserRole.TALENT))),
    true,
  );
  assert.throws(
    () => guard.canActivate(makeContext(makeAuthUser('u2', 'r@test.dev', UserRole.RECRUITER))),
    ForbiddenException,
  );
});

test('opportunity applications enforce eligibility, portfolio ownership, concurrency, and privacy', async () => {
  const db = await createIsolatedDatabase();
  try {
    const service = new OpportunitiesService(db.prisma);

    const recruiterUser = await db.prisma.user.create({
      data: {
        id: 'user_recruiter_app_1',
        fullName: 'Recruiter Owner',
        email: 'recruiter_app@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.RECRUITER,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const talentA = await db.prisma.user.create({
      data: {
        id: 'user_talent_app_a',
        fullName: 'Talent Alpha',
        email: 'talent_a@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.TALENT,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const talentB = await db.prisma.user.create({
      data: {
        id: 'user_talent_app_b',
        fullName: 'Talent Beta',
        email: 'talent_b@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.TALENT,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });

    const authTalentA = makeAuthUser(talentA.id, talentA.email, UserRole.TALENT);
    const authTalentB = makeAuthUser(talentB.id, talentB.email, UserRole.TALENT);

    const verifiedOrg = await db.prisma.organization.create({
      data: {
        id: 'org_app_verified_1',
        name: 'Verified Sound Studio',
        slug: 'verified-sound-studio',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
        verificationStatus: OrganizationVerificationStatus.VERIFIED,
        verifiedAt: new Date('2026-12-01T00:00:00.000Z'),
        ownerId: recruiterUser.id,
        verificationContactEmail: 'private-contact@verified-sound.test',
        verificationEvidenceUrl: 'https://private.example.com/evidence.pdf',
      },
    });
    await db.prisma.organizationMember.create({
      data: {
        organizationId: verifiedOrg.id,
        userId: recruiterUser.id,
        role: OrganizationMemberRole.OWNER,
      },
    });

    const unverifiedOrg = await db.prisma.organization.create({
      data: {
        id: 'org_app_unverified_1',
        name: 'Unverified Studio',
        slug: 'unverified-studio',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
        verificationStatus: OrganizationVerificationStatus.PENDING,
        ownerId: recruiterUser.id,
      },
    });

    const futureDeadline = new Date('2027-06-01T00:00:00.000Z');
    const pastDeadline = new Date('2026-12-01T00:00:00.000Z');
    const now = new Date('2026-12-31T12:00:00.000Z');

    const openOpp1 = await db.prisma.opportunity.create({
      data: {
        id: 'opp_open_app_1',
        organizationId: verifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.JOB,
        title: 'Lead Audio Designer',
        description: 'Audio design role.',
        status: OpportunityStatus.OPEN,
        deadlineAt: futureDeadline,
        publishedAt: new Date('2026-12-10T00:00:00.000Z'),
      },
    });
    const openOpp2 = await db.prisma.opportunity.create({
      data: {
        id: 'opp_open_app_2',
        organizationId: verifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.FREELANCE,
        title: 'Foley Artist',
        description: 'Foley work.',
        status: OpportunityStatus.OPEN,
        deadlineAt: null,
        publishedAt: new Date('2026-12-11T00:00:00.000Z'),
      },
    });
    const draftOpp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_draft_app_1',
        organizationId: verifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.JOB,
        title: 'Draft Role',
        description: 'Draft.',
        status: OpportunityStatus.DRAFT,
      },
    });
    const pausedOpp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_paused_app_1',
        organizationId: verifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.JOB,
        title: 'Paused Role',
        description: 'Paused.',
        status: OpportunityStatus.PAUSED,
      },
    });
    const closedOpp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_closed_app_1',
        organizationId: verifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.JOB,
        title: 'Closed Role',
        description: 'Closed.',
        status: OpportunityStatus.CLOSED,
      },
    });
    const expiredOpp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_expired_app_1',
        organizationId: verifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.JOB,
        title: 'Expired Role',
        description: 'Expired.',
        status: OpportunityStatus.OPEN,
        deadlineAt: pastDeadline,
      },
    });
    const unverifiedOpp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_unverified_app_1',
        organizationId: unverifiedOrg.id,
        createdById: recruiterUser.id,
        type: OpportunityType.JOB,
        title: 'Unverified Org Role',
        description: 'Unverified.',
        status: OpportunityStatus.OPEN,
      },
    });

    // Portfolio assets
    const readyMediaA = await db.prisma.mediaAsset.create({
      data: {
        id: 'media_ready_a_1',
        ownerId: talentA.id,
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        providerAssetId: 'prov_ready_a_1',
        secureUrl: 'https://cdn.talenthunt.test/a1.jpg',
        thumbnailUrl: 'https://cdn.talenthunt.test/a1-thumb.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });
    const deletedMediaA = await db.prisma.mediaAsset.create({
      data: {
        id: 'media_deleted_a_1',
        ownerId: talentA.id,
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        providerAssetId: 'prov_deleted_a_1',
        secureUrl: 'https://cdn.talenthunt.test/a-del.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
        deletedAt: new Date('2026-12-15T00:00:00.000Z'),
      },
    });
    const readyMediaB = await db.prisma.mediaAsset.create({
      data: {
        id: 'media_ready_b_1',
        ownerId: talentB.id,
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        providerAssetId: 'prov_ready_b_1',
        secureUrl: 'https://cdn.talenthunt.test/b1.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    const portfolioA1 = await db.prisma.portfolioItem.create({
      data: {
        id: 'port_item_a_ready',
        userId: talentA.id,
        mediaAssetId: readyMediaA.id,
        title: 'Spatial Mix Showcase',
        visibility: ProfileVisibility.PUBLIC,
      },
    });
    const portfolioADeleted = await db.prisma.portfolioItem.create({
      data: {
        id: 'port_item_a_del',
        userId: talentA.id,
        mediaAssetId: deletedMediaA.id,
        title: 'Deleted Mix',
        visibility: ProfileVisibility.PUBLIC,
      },
    });
    const portfolioB1 = await db.prisma.portfolioItem.create({
      data: {
        id: 'port_item_b_ready',
        userId: talentB.id,
        mediaAssetId: readyMediaB.id,
        title: 'Talent B Showcase',
        visibility: ProfileVisibility.PUBLIC,
      },
    });

    // 1. Ineligible opportunity rejections
    await assert.rejects(
      service.applyToOpportunity(authTalentA, 'bad', { coverNote: 'Hello' }, now),
      BadRequestException,
    );
    await assert.rejects(
      service.applyToOpportunity(authTalentA, draftOpp.id, { coverNote: 'Hello' }, now),
      NotFoundException,
    );
    await assert.rejects(
      service.applyToOpportunity(authTalentA, pausedOpp.id, { coverNote: 'Hello' }, now),
      ConflictException,
    );
    await assert.rejects(
      service.applyToOpportunity(authTalentA, closedOpp.id, { coverNote: 'Hello' }, now),
      ConflictException,
    );
    await assert.rejects(
      service.applyToOpportunity(authTalentA, expiredOpp.id, { coverNote: 'Hello' }, now),
      ConflictException,
    );
    await assert.rejects(
      service.applyToOpportunity(authTalentA, unverifiedOpp.id, { coverNote: 'Hello' }, now),
      ConflictException,
    );

    // 2. Portfolio ownership and active-media validation
    await assert.rejects(
      service.applyToOpportunity(
        authTalentA,
        openOpp1.id,
        { coverNote: 'Hello', portfolioItemIds: [portfolioB1.id] },
        now,
      ),
      ForbiddenException,
    );
    await assert.rejects(
      service.applyToOpportunity(
        authTalentA,
        openOpp1.id,
        { coverNote: 'Hello', portfolioItemIds: ['port_missing_999'] },
        now,
      ),
      BadRequestException,
    );
    await assert.rejects(
      service.applyToOpportunity(
        authTalentA,
        openOpp1.id,
        { coverNote: 'Hello', portfolioItemIds: [portfolioADeleted.id] },
        now,
      ),
      BadRequestException,
    );

    // 3. Successful application with deduplicated owned portfolio items
    const created1 = await service.applyToOpportunity(
      authTalentA,
      openOpp1.id,
      {
        coverNote: 'Applying with my spatial audio showcase.',
        portfolioItemIds: [portfolioA1.id, portfolioA1.id],
      },
      now,
    );
    assert.equal(created1.application.status, OpportunityApplicationStatus.SUBMITTED);
    assert.equal(created1.application.portfolioItems.length, 1);
    assert.equal(created1.application.portfolioItems[0].id, portfolioA1.id);
    assert.equal(
      created1.application.portfolioItems[0].mediaUrl,
      'https://cdn.talenthunt.test/a1.jpg',
    );
    assert.equal(
      'verificationContactEmail' in created1.application.opportunity.organization,
      false,
    );

    // 4. Duplicate rejection (409)
    await assert.rejects(
      service.applyToOpportunity(authTalentA, openOpp1.id, { coverNote: 'Second try' }, now),
      ConflictException,
    );

    // 5. Concurrent duplicate submission: 1 succeeds, 1 throws ConflictException
    const concurrentResults = await Promise.allSettled([
      service.applyToOpportunity(
        authTalentB,
        openOpp1.id,
        { coverNote: 'Concurrent B1', portfolioItemIds: [portfolioB1.id] },
        now,
      ),
      service.applyToOpportunity(
        authTalentB,
        openOpp1.id,
        { coverNote: 'Concurrent B2', portfolioItemIds: [portfolioB1.id] },
        now,
      ),
    ]);
    const fulfilled = concurrentResults.filter((r) => r.status === 'fulfilled');
    const rejected = concurrentResults.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof ConflictException);

    // 6. Application without portfolio items
    const created2 = await service.applyToOpportunity(
      authTalentA,
      openOpp2.id,
      { coverNote: 'Applying without portfolio attachments.' },
      now,
    );
    assert.equal(created2.application.portfolioItems.length, 0);

    // 7. Creator history & privacy isolation
    const listA = await service.listMyApplications(authTalentA, { page: 1, limit: 20 });
    assert.equal(listA.applications.length, 2);
    assert.equal(listA.pagination.total, 2);

    const listB = await service.listMyApplications(authTalentB, { page: 1, limit: 20 });
    assert.equal(listB.applications.length, 1);
    assert.equal(listB.applications[0].coverNote.startsWith('Concurrent B'), true);

    // 8. getMyOpportunityApplication returns null when not applied, and still works after close
    const notApplied = await service.getMyOpportunityApplication(authTalentB, openOpp2.id);
    assert.equal(notApplied.application, null);

    await db.prisma.opportunity.update({
      where: { id: openOpp1.id },
      data: { status: OpportunityStatus.CLOSED },
    });
    const afterClose = await service.getMyOpportunityApplication(authTalentA, openOpp1.id);
    assert.equal(afterClose.application?.id, created1.application.id);
    assert.equal(afterClose.application?.opportunity.status, OpportunityStatus.CLOSED);
  } finally {
    await db.cleanup();
  }
});
