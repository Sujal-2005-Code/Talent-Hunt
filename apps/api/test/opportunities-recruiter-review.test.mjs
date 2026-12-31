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
import { GUARDS_METADATA, HEADERS_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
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
import { OriginCsrfGuard } from '../dist/auth/origin-csrf.guard.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { ListRecruiterOpportunityApplicationsQueryDto } from '../dist/opportunities/dto/list-recruiter-opportunity-applications-query.dto.js';
import { UpdateOpportunityApplicationStatusDto } from '../dist/opportunities/dto/update-opportunity-application-status.dto.js';
import { OpportunitiesRecruiterApplicationsController } from '../dist/opportunities/opportunities-recruiter-applications.controller.js';
import { OpportunitiesRecruiterController } from '../dist/opportunities/opportunities-recruiter.controller.js';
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
  const schema = `test_opps_rev_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, email, role = UserRole.RECRUITER) {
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

test('recruiter application review DTOs, guards, RBAC, and cache-control metadata', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const validQuery = await pipe.transform(
    { status: OpportunityApplicationStatus.SHORTLISTED, page: '2', limit: '50' },
    { type: 'query', metatype: ListRecruiterOpportunityApplicationsQueryDto },
  );
  assert.equal(validQuery.status, OpportunityApplicationStatus.SHORTLISTED);
  assert.equal(validQuery.page, 2);
  assert.equal(validQuery.limit, 50);

  await assert.rejects(
    pipe.transform(
      { limit: '51' },
      { type: 'query', metatype: ListRecruiterOpportunityApplicationsQueryDto },
    ),
    BadRequestException,
  );

  const validBody = await pipe.transform(
    {
      status: OpportunityApplicationStatus.REVIEWING,
      expectedVersion: '1',
      note: '  Strong reel  ',
    },
    { type: 'body', metatype: UpdateOpportunityApplicationStatusDto },
  );
  assert.equal(validBody.status, OpportunityApplicationStatus.REVIEWING);
  assert.equal(validBody.expectedVersion, 1);
  assert.equal(validBody.note, 'Strong reel');

  // expectedVersion required and positive
  await assert.rejects(
    pipe.transform(
      { status: OpportunityApplicationStatus.REVIEWING },
      { type: 'body', metatype: UpdateOpportunityApplicationStatusDto },
    ),
    BadRequestException,
  );
  await assert.rejects(
    pipe.transform(
      { status: OpportunityApplicationStatus.REVIEWING, expectedVersion: 0 },
      { type: 'body', metatype: UpdateOpportunityApplicationStatusDto },
    ),
    BadRequestException,
  );
  await assert.rejects(
    pipe.transform(
      { status: OpportunityApplicationStatus.REVIEWING, expectedVersion: 1, note: 'a'.repeat(501) },
      { type: 'body', metatype: UpdateOpportunityApplicationStatusDto },
    ),
    BadRequestException,
  );

  // Guard & RBAC metadata checks
  for (const ControllerClass of [
    OpportunitiesRecruiterController,
    OpportunitiesRecruiterApplicationsController,
  ]) {
    assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, ControllerClass), [
      SessionAuthGuard,
      RbacGuard,
    ]);
    assert.deepEqual(Reflect.getMetadata(ROLES_KEY, ControllerClass), [UserRole.RECRUITER]);
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, ControllerClass), [
      'opportunity:manage_self',
    ]);
  }

  assert.deepEqual(
    Reflect.getMetadata(
      GUARDS_METADATA,
      OpportunitiesRecruiterApplicationsController.prototype.updateApplicationStatus,
    ),
    [OriginCsrfGuard],
  );

  for (const [proto, method] of [
    [OpportunitiesRecruiterController.prototype, 'listOpportunityApplications'],
    [OpportunitiesRecruiterApplicationsController.prototype, 'getApplication'],
    [OpportunitiesRecruiterApplicationsController.prototype, 'updateApplicationStatus'],
  ]) {
    const headers = Reflect.getMetadata(HEADERS_METADATA, proto[method]);
    assert.ok(
      headers?.some(
        (h) => h.name === 'Cache-Control' && h.value === 'no-store, max-age=0, must-revalidate',
      ),
    );
  }

  const guard = new RbacGuard(new Reflector(), new RbacService(undefined));
  const makeCtx = (authUser) => ({
    getHandler: () =>
      OpportunitiesRecruiterApplicationsController.prototype.updateApplicationStatus,
    getClass: () => OpportunitiesRecruiterApplicationsController,
    switchToHttp: () => ({ getRequest: () => ({ authUser }) }),
  });

  assert.throws(() => guard.canActivate(makeCtx(undefined)), UnauthorizedException);
  assert.throws(
    () => guard.canActivate(makeCtx(makeAuthUser('u_tal', 'tal@test.dev', UserRole.TALENT))),
    ForbiddenException,
  );
  assert.equal(
    guard.canActivate(makeCtx(makeAuthUser('u_rec', 'rec@test.dev', UserRole.RECRUITER))),
    true,
  );
});

test('recruiter application review enforces org roles, privacy, transitions, concurrency, and audit logs', async () => {
  const db = await createIsolatedDatabase();
  try {
    const service = new OpportunitiesService(db.prisma);

    const ownerUser = await db.prisma.user.create({
      data: {
        id: 'user_rev_owner',
        fullName: 'Org Owner',
        email: 'owner_rev@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.RECRUITER,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const adminUser = await db.prisma.user.create({
      data: {
        id: 'user_rev_admin',
        fullName: 'Org Admin',
        email: 'admin_rev@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.RECRUITER,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const memberUser = await db.prisma.user.create({
      data: {
        id: 'user_rev_member',
        fullName: 'Org Member',
        email: 'member_rev@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.RECRUITER,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const outsiderUser = await db.prisma.user.create({
      data: {
        id: 'user_rev_outsider',
        fullName: 'Outsider Recruiter',
        email: 'outsider_rev@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.RECRUITER,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const applicantPublic = await db.prisma.user.create({
      data: {
        id: 'user_rev_app_pub',
        fullName: 'Public Creator',
        email: 'secret-public@talenthunt.test',
        passwordHash: 'secret-hash',
        role: UserRole.TALENT,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        userProfile: {
          create: {
            displayName: 'Aria Public',
            username: 'aria-public',
            visibility: ProfileVisibility.PUBLIC,
            avatarUrl: 'https://cdn.talenthunt.test/aria.jpg',
          },
        },
      },
    });
    const applicantPrivate = await db.prisma.user.create({
      data: {
        id: 'user_rev_app_priv',
        fullName: 'Private Creator',
        email: 'secret-private@talenthunt.test',
        passwordHash: 'secret-hash',
        role: UserRole.TALENT,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        userProfile: {
          create: {
            displayName: 'Noah Private',
            username: 'noah-private',
            visibility: ProfileVisibility.PRIVATE,
          },
        },
      },
    });

    const org = await db.prisma.organization.create({
      data: {
        id: 'org_rev_main',
        name: 'Review Studio',
        slug: 'review-studio',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
        verificationStatus: OrganizationVerificationStatus.VERIFIED,
        ownerId: ownerUser.id,
      },
    });
    await db.prisma.organizationMember.createMany({
      data: [
        { organizationId: org.id, userId: ownerUser.id, role: OrganizationMemberRole.OWNER },
        { organizationId: org.id, userId: adminUser.id, role: OrganizationMemberRole.ADMIN },
        { organizationId: org.id, userId: memberUser.id, role: OrganizationMemberRole.MEMBER },
      ],
    });

    const opp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_rev_1',
        organizationId: org.id,
        createdById: ownerUser.id,
        type: OpportunityType.JOB,
        title: 'Sound Engineer',
        description: 'Reviewable opportunity.',
        status: OpportunityStatus.OPEN,
      },
    });

    const mediaReady = await db.prisma.mediaAsset.create({
      data: {
        id: 'media_rev_ready_1',
        ownerId: applicantPublic.id,
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        providerAssetId: 'prov_rev_ready_1',
        secureUrl: 'https://cdn.talenthunt.test/rev-ready.jpg',
        thumbnailUrl: 'https://cdn.talenthunt.test/rev-ready-thumb.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
        status: MediaProcessingStatus.READY,
      },
    });
    const mediaDeleted = await db.prisma.mediaAsset.create({
      data: {
        id: 'media_rev_del_1',
        ownerId: applicantPublic.id,
        category: MediaCategory.PORTFOLIO_PHOTO,
        resourceType: MediaResourceType.IMAGE,
        providerAssetId: 'prov_rev_del_1',
        secureUrl: 'https://cdn.talenthunt.test/rev-del.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
        status: MediaProcessingStatus.READY,
        deletedAt: new Date('2026-12-20T00:00:00.000Z'),
      },
    });

    const portAttached = await db.prisma.portfolioItem.create({
      data: {
        id: 'port_rev_attached',
        userId: applicantPublic.id,
        mediaAssetId: mediaReady.id,
        title: 'Attached Reel',
      },
    });
    const portUnattached = await db.prisma.portfolioItem.create({
      data: {
        id: 'port_rev_unattached',
        userId: applicantPublic.id,
        mediaAssetId: mediaReady.id,
        title: 'Unattached Reel',
      },
    });
    const portDeleted = await db.prisma.portfolioItem.create({
      data: {
        id: 'port_rev_deleted',
        userId: applicantPublic.id,
        mediaAssetId: mediaDeleted.id,
        title: 'Deleted Reel',
      },
    });

    const appPublic = await db.prisma.opportunityApplication.create({
      data: {
        id: 'app_rev_public',
        opportunityId: opp.id,
        applicantId: applicantPublic.id,
        coverNote: 'Public creator cover note.',
        portfolioItemIdsJson: [portAttached.id, portDeleted.id],
        status: OpportunityApplicationStatus.SUBMITTED,
      },
    });
    const appPrivate = await db.prisma.opportunityApplication.create({
      data: {
        id: 'app_rev_private',
        opportunityId: opp.id,
        applicantId: applicantPrivate.id,
        coverNote: 'Private creator cover note.',
        portfolioItemIdsJson: [],
        status: OpportunityApplicationStatus.SUBMITTED,
      },
    });

    const authOwner = makeAuthUser(ownerUser.id, ownerUser.email);
    const authAdmin = makeAuthUser(adminUser.id, adminUser.email);
    const authMember = makeAuthUser(memberUser.id, memberUser.email);
    const authOutsider = makeAuthUser(outsiderUser.id, outsiderUser.email);

    // 1. Cross-org outsider denied on list, detail, and status update
    await assert.rejects(
      service.listRecruiterOpportunityApplications(authOutsider, opp.id, {}),
      ForbiddenException,
    );
    await assert.rejects(
      service.getRecruiterApplicationById(authOutsider, appPublic.id),
      ForbiddenException,
    );
    await assert.rejects(
      service.updateRecruiterApplicationStatus(authOutsider, appPublic.id, {
        status: OpportunityApplicationStatus.REVIEWING,
        expectedVersion: 1,
      }),
      ForbiddenException,
    );

    // 2. OWNER, ADMIN, MEMBER read access; MEMBER write denied
    const memberList = await service.listRecruiterOpportunityApplications(authMember, opp.id, {
      page: 1,
      limit: 1,
    });
    assert.equal(memberList.applications.length, 1);
    assert.equal(memberList.pagination.total, 2);
    assert.equal(memberList.pagination.totalPages, 2);
    assert.equal(memberList.statusCounts.SUBMITTED, 2);
    assert.equal(memberList.statusCounts.REVIEWING, 0);

    const memberDetail = await service.getRecruiterApplicationById(authMember, appPublic.id);
    assert.equal(memberDetail.application.applicant.publicUsername, 'aria-public');
    assert.equal('email' in memberDetail.application.applicant, false);
    assert.equal(memberDetail.application.portfolioItems.length, 1);
    assert.equal(memberDetail.application.portfolioItems[0].id, portAttached.id);
    assert.notEqual(memberDetail.application.portfolioItems[0].id, portUnattached.id);

    const privateDetail = await service.getRecruiterApplicationById(authAdmin, appPrivate.id);
    assert.equal(privateDetail.application.applicant.publicUsername, null);

    await assert.rejects(
      service.updateRecruiterApplicationStatus(authMember, appPublic.id, {
        status: OpportunityApplicationStatus.REVIEWING,
        expectedVersion: 1,
      }),
      ForbiddenException,
    );

    // 3. Allowed transitions & audit logs: SUBMITTED -> REVIEWING -> SHORTLISTED -> ACCEPTED
    const step1 = await service.updateRecruiterApplicationStatus(authAdmin, appPublic.id, {
      status: OpportunityApplicationStatus.REVIEWING,
      expectedVersion: 1,
      note: 'Moving to review',
    });
    assert.equal(step1.application.status, OpportunityApplicationStatus.REVIEWING);
    assert.equal(step1.application.version, 2);
    assert.equal(step1.application.reviewedByName, 'Org Admin');
    assert.equal(step1.application.auditLogs.length, 1);
    assert.equal(
      step1.application.auditLogs[0].previousStatus,
      OpportunityApplicationStatus.SUBMITTED,
    );
    assert.equal(step1.application.auditLogs[0].newStatus, OpportunityApplicationStatus.REVIEWING);
    assert.equal(step1.application.auditLogs[0].note, 'Moving to review');

    // Filtered list still shows statusCounts across ALL applications
    const filteredReviewing = await service.listRecruiterOpportunityApplications(
      authOwner,
      opp.id,
      {
        status: OpportunityApplicationStatus.REVIEWING,
      },
    );
    assert.equal(filteredReviewing.applications.length, 1);
    assert.equal(filteredReviewing.statusCounts.SUBMITTED, 1);
    assert.equal(filteredReviewing.statusCounts.REVIEWING, 1);

    // Stale version returns 409
    await assert.rejects(
      service.updateRecruiterApplicationStatus(authOwner, appPublic.id, {
        status: OpportunityApplicationStatus.SHORTLISTED,
        expectedVersion: 1,
      }),
      ConflictException,
    );

    // Same-status no-op rejected
    await assert.rejects(
      service.updateRecruiterApplicationStatus(authOwner, appPublic.id, {
        status: OpportunityApplicationStatus.REVIEWING,
        expectedVersion: 2,
      }),
      ConflictException,
    );

    // Concurrent updates at version 2: 1 succeeds, 1 returns 409
    const concurrent = await Promise.allSettled([
      service.updateRecruiterApplicationStatus(authOwner, appPublic.id, {
        status: OpportunityApplicationStatus.SHORTLISTED,
        expectedVersion: 2,
      }),
      service.updateRecruiterApplicationStatus(authAdmin, appPublic.id, {
        status: OpportunityApplicationStatus.REJECTED,
        expectedVersion: 2,
      }),
    ]);
    assert.equal(concurrent.filter((r) => r.status === 'fulfilled').length, 1);
    const failedConcurrent = concurrent.find((r) => r.status === 'rejected');
    assert.ok(failedConcurrent?.reason instanceof ConflictException);

    // Review works when opportunity is CLOSED
    await db.prisma.opportunity.update({
      where: { id: opp.id },
      data: { status: OpportunityStatus.CLOSED },
    });

    // Direct SUBMITTED -> SHORTLISTED and forbidden SUBMITTED -> ACCEPTED on CLOSED opportunity
    await assert.rejects(
      service.updateRecruiterApplicationStatus(authOwner, appPrivate.id, {
        status: OpportunityApplicationStatus.ACCEPTED,
        expectedVersion: 1,
      }),
      ConflictException,
    );

    const directShortlist = await service.updateRecruiterApplicationStatus(
      authOwner,
      appPrivate.id,
      {
        status: OpportunityApplicationStatus.SHORTLISTED,
        expectedVersion: 1,
      },
    );
    assert.equal(directShortlist.application.status, OpportunityApplicationStatus.SHORTLISTED);
    assert.equal(directShortlist.application.version, 2);

    const rejected = await service.updateRecruiterApplicationStatus(authOwner, appPrivate.id, {
      status: OpportunityApplicationStatus.REJECTED,
      expectedVersion: 2,
    });
    assert.equal(rejected.application.status, OpportunityApplicationStatus.REJECTED);
    assert.equal(rejected.application.version, 3);
    assert.equal(rejected.application.auditLogs.length, 2);

    // Terminal REJECTED rejects all transitions and leaves state/version/audits unchanged
    for (const nextStatus of [
      OpportunityApplicationStatus.SUBMITTED,
      OpportunityApplicationStatus.REVIEWING,
      OpportunityApplicationStatus.SHORTLISTED,
      OpportunityApplicationStatus.ACCEPTED,
    ]) {
      await assert.rejects(
        service.updateRecruiterApplicationStatus(authOwner, appPrivate.id, {
          status: nextStatus,
          expectedVersion: 3,
        }),
        ConflictException,
      );
    }
    const afterRejectedCheck = await service.getRecruiterApplicationById(authOwner, appPrivate.id);
    assert.equal(afterRejectedCheck.application.status, OpportunityApplicationStatus.REJECTED);
    assert.equal(afterRejectedCheck.application.version, 3);
    assert.equal(afterRejectedCheck.application.auditLogs.length, 2);

    // Deterministic independent ACCEPTED terminal-state coverage
    const applicantAccepted = await db.prisma.user.create({
      data: {
        id: 'user_rev_app_acc',
        fullName: 'Accepted Creator',
        email: 'accepted@talenthunt.test',
        passwordHash: 'hash',
        role: UserRole.TALENT,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
      },
    });
    const appShortlisted = await db.prisma.opportunityApplication.create({
      data: {
        id: 'app_rev_shortlisted',
        opportunityId: opp.id,
        applicantId: applicantAccepted.id,
        coverNote: 'Shortlisted candidate note.',
        portfolioItemIdsJson: [],
        status: OpportunityApplicationStatus.SHORTLISTED,
      },
    });

    const accepted = await service.updateRecruiterApplicationStatus(authOwner, appShortlisted.id, {
      status: OpportunityApplicationStatus.ACCEPTED,
      expectedVersion: 1,
      note: 'Offer extended',
    });
    assert.equal(accepted.application.status, OpportunityApplicationStatus.ACCEPTED);
    assert.equal(accepted.application.version, 2);
    assert.equal(accepted.application.auditLogs.length, 1);

    for (const nextStatus of [
      OpportunityApplicationStatus.SUBMITTED,
      OpportunityApplicationStatus.REVIEWING,
      OpportunityApplicationStatus.SHORTLISTED,
      OpportunityApplicationStatus.REJECTED,
    ]) {
      await assert.rejects(
        service.updateRecruiterApplicationStatus(authOwner, appShortlisted.id, {
          status: nextStatus,
          expectedVersion: 2,
        }),
        ConflictException,
      );
    }
    const afterAcceptedCheck = await service.getRecruiterApplicationById(
      authOwner,
      appShortlisted.id,
    );
    assert.equal(afterAcceptedCheck.application.status, OpportunityApplicationStatus.ACCEPTED);
    assert.equal(afterAcceptedCheck.application.version, 2);
    assert.equal(afterAcceptedCheck.application.auditLogs.length, 1);

    // PAUSED opportunity behavioral test
    const pausedOpp = await db.prisma.opportunity.create({
      data: {
        id: 'opp_rev_paused',
        organizationId: org.id,
        createdById: ownerUser.id,
        type: OpportunityType.FREELANCE,
        title: 'Paused Sound Gig',
        description: 'Paused opportunity.',
        status: OpportunityStatus.PAUSED,
      },
    });
    const appPaused = await db.prisma.opportunityApplication.create({
      data: {
        id: 'app_rev_paused',
        opportunityId: pausedOpp.id,
        applicantId: applicantAccepted.id,
        coverNote: 'Applied before pause.',
        portfolioItemIdsJson: [],
        status: OpportunityApplicationStatus.SUBMITTED,
      },
    });

    const pausedTransition = await service.updateRecruiterApplicationStatus(
      authAdmin,
      appPaused.id,
      {
        status: OpportunityApplicationStatus.REVIEWING,
        expectedVersion: 1,
        note: 'Reviewing while paused',
      },
    );
    assert.equal(pausedTransition.application.status, OpportunityApplicationStatus.REVIEWING);
    assert.equal(pausedTransition.application.version, 2);
    assert.equal(pausedTransition.application.auditLogs.length, 1);
    const pausedOppRow = await db.prisma.opportunity.findUnique({
      where: { id: pausedOpp.id },
      select: { status: true },
    });
    assert.equal(pausedOppRow?.status, OpportunityStatus.PAUSED);
  } finally {
    await db.cleanup();
  }
});
