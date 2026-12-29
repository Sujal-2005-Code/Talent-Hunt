import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ValidationPipe } from '@nestjs/common';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod } from '@nestjs/common/enums/request-method.enum.js';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  OnboardingProgressState,
  OrganizationMemberRole,
  OrganizationType,
  OrganizationVerificationAuditAction,
  OrganizationVerificationStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { OrganizationsAdminController } from '../dist/organizations/organizations-admin.controller.js';
import { OrganizationsController } from '../dist/organizations/organizations.controller.js';
import { OrganizationsService } from '../dist/organizations/organizations.service.js';
import {
  ApproveOrganizationVerificationDto,
  RejectOrganizationVerificationDto,
} from '../dist/organizations/dto/review-organization-verification.dto.js';
import { SubmitOrganizationVerificationDto } from '../dist/organizations/dto/submit-organization-verification.dto.js';
import { PERMISSION_KEYS, ROLE_PERMISSION_MAP } from '../dist/rbac/rbac.catalog.js';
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

  const dbName = `talent_hunt_test_org_ver_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, role = UserRole.RECRUITER, permissions = ['recruiter:manage_org']) {
  return {
    id,
    fullName: `User ${id}`,
    email: `${id}@example.test`,
    role,
    roles: [role],
    permissions,
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    onboardingComplete: true,
    onboardingState: OnboardingProgressState.COMPLETED,
    sessionId: `sess_${id}`,
  };
}

test('organization verification DTOs, dedicated permission, RBAC, and audit immutability checks', async () => {
  assert.equal(PERMISSION_KEYS.includes('organization:verify'), true);
  assert.equal(ROLE_PERMISSION_MAP[UserRole.ADMIN].includes('organization:verify'), false);
  assert.equal(ROLE_PERMISSION_MAP[UserRole.SUPER_ADMIN].includes('organization:verify'), true);

  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

  const validSubmit = await pipe.transform(
    {
      contactEmail: '  Verify@StudioPrism.example.org ',
      evidenceUrl: ' https://studioprism.example.org/about ',
      summary: '  Registered acoustic studio operating since 2020.  ',
    },
    { type: 'body', metatype: SubmitOrganizationVerificationDto },
  );
  assert.equal(validSubmit.contactEmail, 'verify@studioprism.example.org');

  // Invalid evidence URL / email / short summary
  await assert.rejects(() =>
    pipe.transform(
      {
        contactEmail: 'not-an-email',
        evidenceUrl: 'https://studioprism.example.org/about',
        summary: 'Valid summary text here.',
      },
      { type: 'body', metatype: SubmitOrganizationVerificationDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      {
        contactEmail: 'verify@studioprism.example.org',
        evidenceUrl: 'ftp://invalid.example.org',
        summary: 'Valid summary text here.',
      },
      { type: 'body', metatype: SubmitOrganizationVerificationDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      {
        contactEmail: 'verify@studioprism.example.org',
        evidenceUrl: 'https://studioprism.example.org',
        summary: 'Too short',
      },
      { type: 'body', metatype: SubmitOrganizationVerificationDto },
    ),
  );

  // Rejection requires non-empty reason
  await assert.rejects(() =>
    pipe.transform(
      { reason: '   ' },
      { type: 'body', metatype: RejectOrganizationVerificationDto },
    ),
  );
  const validReject = await pipe.transform(
    { reason: '  Domain mismatch  ' },
    { type: 'body', metatype: RejectOrganizationVerificationDto },
  );
  assert.equal(validReject.reason, 'Domain mismatch');

  const validApprove = await pipe.transform(
    { note: '  Verified domain  ' },
    { type: 'body', metatype: ApproveOrganizationVerificationDto },
  );
  assert.equal(validApprove.note, 'Verified domain');

  const reflector = new Reflector();
  assert.deepEqual(reflector.get(ROLES_KEY, OrganizationsAdminController), [
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
  ]);
  assert.deepEqual(reflector.get(PERMISSIONS_KEY, OrganizationsAdminController), [
    'admin:access',
    'organization:verify',
  ]);

  const listHeaders =
    Reflect.getMetadata(
      HEADERS_METADATA,
      OrganizationsAdminController.prototype.listOrganizations,
    ) ?? [];
  assert.ok(
    listHeaders.some(
      (header) =>
        header.name === 'Cache-Control' && header.value === 'no-store, max-age=0, must-revalidate',
    ),
  );

  // Audit records have no PATCH/DELETE endpoints on admin or org controllers
  for (const proto of [OrganizationsAdminController.prototype, OrganizationsController.prototype]) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key === 'constructor') continue;
      const routePath = Reflect.getMetadata(PATH_METADATA, proto[key]) ?? '';
      const method = Reflect.getMetadata(METHOD_METADATA, proto[key]);
      if (String(routePath).includes('audit')) {
        assert.notEqual(method, RequestMethod.PATCH);
        assert.notEqual(method, RequestMethod.DELETE);
      }
    }
  }

  const guard = new RbacGuard(reflector, new RbacService({}));
  // Standard ADMIN without organization:verify is rejected
  assert.throws(
    () =>
      guard.canActivate({
        getClass: () => OrganizationsAdminController,
        getHandler: () => OrganizationsAdminController.prototype.approveVerification,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: makeAuthUser('u_admin_no_perm', UserRole.ADMIN, ['admin:access']),
          }),
        }),
      }),
    ForbiddenException,
  );
  // ADMIN with organization:verify is allowed
  assert.equal(
    guard.canActivate({
      getClass: () => OrganizationsAdminController,
      getHandler: () => OrganizationsAdminController.prototype.approveVerification,
      switchToHttp: () => ({
        getRequest: () => ({
          authUser: makeAuthUser('u_admin_ok', UserRole.ADMIN, [
            'admin:access',
            'organization:verify',
          ]),
        }),
      }),
    }),
    true,
  );
});

test('organization verification workflow: submit, reject, resubmit, approve, self-review block, concurrency, audit trail, and public privacy', async () => {
  const db = await createIsolatedDatabase();
  try {
    const ownerId = 'org_ver_owner';
    const adminMemberId = 'org_ver_admin_member';
    const plainMemberId = 'org_ver_plain_member';
    const outsiderId = 'org_ver_outsider';
    const reviewerId = 'org_ver_reviewer';

    for (const [id, role, fullName, email] of [
      [ownerId, UserRole.RECRUITER, 'Owner User', 'owner-ver@example.test'],
      [adminMemberId, UserRole.RECRUITER, 'Admin Member User', 'adminmem-ver@example.test'],
      [plainMemberId, UserRole.RECRUITER, 'Plain Member User', 'plainmem-ver@example.test'],
      [outsiderId, UserRole.RECRUITER, 'Outsider User', 'outsider-ver@example.test'],
      [reviewerId, UserRole.ADMIN, 'Reviewer Admin', 'reviewer-ver@example.test'],
    ]) {
      await db.prisma.user.create({
        data: {
          id,
          fullName,
          email,
          passwordHash: 'hash',
          role,
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        },
      });
    }

    const service = new OrganizationsService(db.prisma);
    const ownerUser = makeAuthUser(ownerId);
    const adminMemberUser = makeAuthUser(adminMemberId);
    const plainMemberUser = makeAuthUser(plainMemberId);
    const outsiderUser = makeAuthUser(outsiderId);
    const reviewerUser = makeAuthUser(reviewerId, UserRole.ADMIN, [
      'admin:access',
      'organization:verify',
    ]);

    const created = await service.createOrganization(ownerUser, {
      name: 'Veritas Talent Group',
      slug: 'veritas-talent',
      organizationType: OrganizationType.STUDIO_OR_AGENCY,
      description: 'Boutique music & film agency.',
      websiteUrl: 'https://veritas.example.org',
    });
    const orgId = created.organization.id;

    await service.addMember(ownerUser, orgId, {
      userId: adminMemberId,
      role: OrganizationMemberRole.ADMIN,
    });
    await service.addMember(ownerUser, orgId, {
      userId: plainMemberId,
      role: OrganizationMemberRole.MEMBER,
    });

    // Cannot approve/reject UNVERIFIED org
    await assert.rejects(() => service.approveVerification(reviewerUser, orgId), ConflictException);
    await assert.rejects(
      () => service.rejectVerification(reviewerUser, orgId, { reason: 'Not submitted' }),
      ConflictException,
    );

    // Non-member and MEMBER cannot submit verification
    await assert.rejects(
      () =>
        service.submitVerification(outsiderUser, orgId, {
          contactEmail: 'ops@veritas.example.org',
          evidenceUrl: 'https://veritas.example.org/registry',
          summary: 'Official studio registration details.',
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.submitVerification(plainMemberUser, orgId, {
          contactEmail: 'ops@veritas.example.org',
          evidenceUrl: 'https://veritas.example.org/registry',
          summary: 'Official studio registration details.',
        }),
      ForbiddenException,
    );

    // OWNER submits verification -> PENDING
    const submitted = await service.submitVerification(ownerUser, orgId, {
      contactEmail: 'legal@veritas.example.org',
      evidenceUrl: 'https://veritas.example.org/registry-1',
      summary: 'Registered studio entity #12345 with public domain.',
    });
    assert.equal(submitted.organization.verificationStatus, OrganizationVerificationStatus.PENDING);

    // Duplicate pending submission rejected
    await assert.rejects(
      () =>
        service.submitVerification(adminMemberUser, orgId, {
          contactEmail: 'ops@veritas.example.org',
          evidenceUrl: 'https://veritas.example.org/registry-2',
          summary: 'Duplicate submission attempt.',
        }),
      ConflictException,
    );

    // Admin list & detail show PENDING org + verification evidence
    const pendingList = await service.listAdminOrganizations({
      status: OrganizationVerificationStatus.PENDING,
    });
    assert.equal(pendingList.organizations.length, 1);
    assert.equal(pendingList.organizations[0].id, orgId);

    // Self-approval / self-review prevented for owner and org member
    await assert.rejects(
      () =>
        service.approveVerification(
          makeAuthUser(ownerId, UserRole.SUPER_ADMIN, ['admin:access', 'organization:verify']),
          orgId,
        ),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.rejectVerification(
          makeAuthUser(adminMemberId, UserRole.ADMIN, ['admin:access', 'organization:verify']),
          orgId,
          { reason: 'Self reject' },
        ),
      ForbiddenException,
    );

    // Reviewer rejects with reason -> REJECTED
    const rejected = await service.rejectVerification(reviewerUser, orgId, {
      reason: 'Registry URL returned 404',
    });
    assert.equal(rejected.organization.verificationStatus, OrganizationVerificationStatus.REJECTED);
    assert.equal(rejected.organization.rejectionReason, 'Registry URL returned 404');
    assert.equal(rejected.organization.verifiedAt, null);

    // OWNER and ADMIN receive rejectionReason and verificationSubmittedAt; MEMBER receives null
    const ownerViewAfterReject = await service.listMyOrganizations(ownerUser);
    assert.equal(
      ownerViewAfterReject.organizations[0].rejectionReason,
      'Registry URL returned 404',
    );
    assert.ok(ownerViewAfterReject.organizations[0].verificationSubmittedAt);
    assert.equal(JSON.stringify(ownerViewAfterReject).includes('legal@veritas.example.org'), false);
    assert.equal(JSON.stringify(ownerViewAfterReject).includes('registry-1'), false);

    const adminViewAfterReject = await service.listMyOrganizations(adminMemberUser);
    assert.equal(
      adminViewAfterReject.organizations[0].rejectionReason,
      'Registry URL returned 404',
    );
    assert.ok(adminViewAfterReject.organizations[0].verificationSubmittedAt);

    const memberViewAfterReject = await service.listMyOrganizations(plainMemberUser);
    assert.equal(memberViewAfterReject.organizations[0].rejectionReason, null);
    assert.equal(memberViewAfterReject.organizations[0].verificationSubmittedAt, null);

    // Public profile still masks reviewer-only rejectionReason & evidence
    const publicRejected = await service.getPublicOrganizationBySlug('veritas-talent');
    assert.equal(publicRejected.verificationStatus, OrganizationVerificationStatus.REJECTED);
    assert.equal(publicRejected.isVerified, false);
    assert.equal(JSON.stringify(publicRejected).includes('Registry URL returned 404'), false);
    assert.equal(JSON.stringify(publicRejected).includes('legal@veritas.example.org'), false);

    // ADMIN member resubmits -> PENDING
    const resubmitted = await service.submitVerification(adminMemberUser, orgId, {
      contactEmail: 'verify@veritas.example.org',
      evidenceUrl: 'https://veritas.example.org/registry-verified',
      summary: 'Updated official company registration link and domain contact.',
    });
    assert.equal(
      resubmitted.organization.verificationStatus,
      OrganizationVerificationStatus.PENDING,
    );

    // Concurrent approve vs reject: exactly one succeeds, the other gets ConflictException
    const [approveAttempt, rejectAttempt] = await Promise.allSettled([
      service.approveVerification(reviewerUser, orgId, { note: 'Confirmed registry match' }),
      service.rejectVerification(reviewerUser, orgId, { reason: 'Concurrent reject' }),
    ]);
    const fulfilledCount = [approveAttempt, rejectAttempt].filter(
      (r) => r.status === 'fulfilled',
    ).length;
    const rejectedAttempt = [approveAttempt, rejectAttempt].find((r) => r.status === 'rejected');
    assert.equal(fulfilledCount, 1);
    assert.ok(rejectedAttempt && rejectedAttempt.reason instanceof ConflictException);

    // Ensure final state is VERIFIED (if reject won the race, resubmit and approve)
    const detailAfterRace = await service.getAdminOrganizationDetail(orgId);
    if (
      detailAfterRace.organization.verificationStatus === OrganizationVerificationStatus.REJECTED
    ) {
      await service.submitVerification(ownerUser, orgId, {
        contactEmail: 'verify@veritas.example.org',
        evidenceUrl: 'https://veritas.example.org/registry-verified',
        summary: 'Resubmitted after concurrent test.',
      });
      await service.approveVerification(reviewerUser, orgId, { note: 'Confirmed registry match' });
    }

    const verifiedDetail = await service.getAdminOrganizationDetail(orgId);
    assert.equal(
      verifiedDetail.organization.verificationStatus,
      OrganizationVerificationStatus.VERIFIED,
    );
    assert.ok(verifiedDetail.organization.verifiedAt);
    assert.equal(verifiedDetail.organization.verifiedById, reviewerId);
    assert.equal(verifiedDetail.organization.rejectionReason, null);

    // Cannot resubmit when already VERIFIED
    await assert.rejects(
      () =>
        service.submitVerification(ownerUser, orgId, {
          contactEmail: 'verify@veritas.example.org',
          evidenceUrl: 'https://veritas.example.org/registry-verified',
          summary: 'Already verified org submission attempt.',
        }),
      ConflictException,
    );

    // Audit trail contains SUBMITTED, REJECTED, RESUBMITTED, APPROVED in chronological history
    const actions = verifiedDetail.audits.map((a) => a.action);
    assert.ok(actions.includes(OrganizationVerificationAuditAction.SUBMITTED));
    assert.ok(actions.includes(OrganizationVerificationAuditAction.REJECTED));
    assert.ok(actions.includes(OrganizationVerificationAuditAction.RESUBMITTED));
    assert.ok(actions.includes(OrganizationVerificationAuditAction.APPROVED));

    // Public organization response shows VERIFIED without private evidence/audit/reviewer fields
    const publicVerified = await service.getPublicOrganizationBySlug('veritas-talent');
    assert.equal(publicVerified.verificationStatus, OrganizationVerificationStatus.VERIFIED);
    assert.equal(publicVerified.isVerified, true);
    assert.ok(publicVerified.verifiedAt);

    const serializedPublic = JSON.stringify(publicVerified);
    for (const forbidden of [
      orgId,
      ownerId,
      reviewerId,
      'verify@veritas.example.org',
      'registry-verified',
      'Confirmed registry match',
      'Updated official company registration',
    ]) {
      assert.equal(serializedPublic.includes(forbidden), false);
    }
  } finally {
    await db.cleanup();
  }
});
