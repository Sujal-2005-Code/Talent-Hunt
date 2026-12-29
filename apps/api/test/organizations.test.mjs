import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ValidationPipe } from '@nestjs/common';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { HEADERS_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  OrganizationMemberRole,
  OrganizationType,
  OrganizationVerificationStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { OrganizationsController } from '../dist/organizations/organizations.controller.js';
import { OrganizationsService } from '../dist/organizations/organizations.service.js';
import { AddOrganizationMemberDto } from '../dist/organizations/dto/add-organization-member.dto.js';
import { CreateOrganizationDto } from '../dist/organizations/dto/create-organization.dto.js';
import { UpdateOrganizationDto } from '../dist/organizations/dto/update-organization.dto.js';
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

  const dbName = `talent_hunt_test_orgs_${crypto.randomBytes(4).toString('hex')}`;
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

test('organization DTOs, controller metadata, and recruiter permissions enforce validation and RBAC', async () => {
  assert.deepEqual(ROLE_PERMISSION_MAP[UserRole.RECRUITER], [
    'profile:read_self',
    'profile:manage_self',
    'content:engage',
    'talent:discover',
    'recruiter:manage_org',
    'opportunity:manage_self',
  ]);

  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

  const validCreate = await pipe.transform(
    {
      name: '  Studio   Prism  ',
      slug: '  Studio-Prism  ',
      organizationType: OrganizationType.STUDIO_OR_AGENCY,
      websiteUrl: 'https://studioprism.example.org',
    },
    { type: 'body', metatype: CreateOrganizationDto },
  );
  assert.equal(validCreate.name, 'Studio Prism');
  assert.equal(validCreate.slug, 'studio-prism');

  await assert.rejects(() =>
    pipe.transform(
      {
        name: 'Studio Prism',
        slug: 'bad slug!',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
      },
      { type: 'body', metatype: CreateOrganizationDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform(
      {
        name: 'Updated',
        verificationStatus: OrganizationVerificationStatus.VERIFIED,
      },
      { type: 'body', metatype: UpdateOrganizationDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform(
      {
        email: 'target@example.test',
        role: OrganizationMemberRole.OWNER,
      },
      { type: 'body', metatype: AddOrganizationMemberDto },
    ),
  );

  const reflector = new Reflector();
  assert.equal(
    Reflect.getMetadata(PATH_METADATA, OrganizationsController.prototype.listMyOrganizations),
    'me',
  );
  assert.equal(
    Reflect.getMetadata(PATH_METADATA, OrganizationsController.prototype.listMembers),
    ':id/members',
  );
  assert.equal(
    Reflect.getMetadata(PATH_METADATA, OrganizationsController.prototype.getPublicOrganization),
    ':slug',
  );
  assert.deepEqual(reflector.get(ROLES_KEY, OrganizationsController.prototype.createOrganization), [
    UserRole.RECRUITER,
  ]);
  assert.deepEqual(
    reflector.get(PERMISSIONS_KEY, OrganizationsController.prototype.createOrganization),
    ['recruiter:manage_org'],
  );
  assert.deepEqual(reflector.get(ROLES_KEY, OrganizationsController.prototype.listMembers), [
    UserRole.RECRUITER,
  ]);
  assert.deepEqual(reflector.get(PERMISSIONS_KEY, OrganizationsController.prototype.listMembers), [
    'recruiter:manage_org',
  ]);

  const headers =
    Reflect.getMetadata(
      HEADERS_METADATA,
      OrganizationsController.prototype.getPublicOrganization,
    ) ?? [];
  assert.ok(
    headers.some(
      (header) =>
        header.name === 'Cache-Control' && header.value === 'no-store, max-age=0, must-revalidate',
    ),
  );
  const memberHeaders =
    Reflect.getMetadata(HEADERS_METADATA, OrganizationsController.prototype.listMembers) ?? [];
  assert.ok(
    memberHeaders.some(
      (header) =>
        header.name === 'Cache-Control' && header.value === 'no-store, max-age=0, must-revalidate',
    ),
  );

  const guard = new RbacGuard(reflector, new RbacService({}));
  assert.throws(
    () =>
      guard.canActivate({
        getClass: () => OrganizationsController,
        getHandler: () => OrganizationsController.prototype.createOrganization,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: makeAuthUser('u_talent', UserRole.TALENT, ['competition:participate']),
          }),
        }),
      }),
    ForbiddenException,
  );
});

test('organizations lifecycle: creation, slug uniqueness, membership authorization, logo validation, and public lookup', async () => {
  const db = await createIsolatedDatabase();
  try {
    const ownerId = 'recruiter_org_owner';
    const adminMemberId = 'recruiter_org_admin';
    const plainMemberId = 'recruiter_org_member';
    const outsiderId = 'recruiter_org_outsider';
    const superAdminId = 'super_admin_outsider';

    for (const [id, role, fullName, email] of [
      [ownerId, UserRole.RECRUITER, 'Org Owner', 'owner-org@example.test'],
      [adminMemberId, UserRole.RECRUITER, 'Org Admin', 'admin-org@example.test'],
      [plainMemberId, UserRole.RECRUITER, 'Org Member', 'member-org@example.test'],
      [outsiderId, UserRole.RECRUITER, 'Outsider Recruiter', 'outsider-org@example.test'],
      [superAdminId, UserRole.SUPER_ADMIN, 'Super Admin', 'super-org@example.test'],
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

    const readyLogo = await db.prisma.mediaAsset.create({
      data: {
        id: 'asset_org_logo_ready',
        ownerId,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        providerAssetId: 'prov_org_logo_1',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/org-logo.png',
        mimeType: 'image/png',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    const outsiderLogo = await db.prisma.mediaAsset.create({
      data: {
        id: 'asset_org_logo_outsider',
        ownerId: outsiderId,
        resourceType: MediaResourceType.IMAGE,
        category: MediaCategory.GENERAL_TALENT,
        providerAssetId: 'prov_org_logo_2',
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/other-logo.png',
        mimeType: 'image/png',
        sizeBytes: 1024,
        status: MediaProcessingStatus.READY,
      },
    });

    const videoAsset = await db.prisma.mediaAsset.create({
      data: {
        id: 'asset_org_video',
        ownerId,
        resourceType: MediaResourceType.VIDEO,
        category: MediaCategory.PORTFOLIO_VIDEO,
        providerAssetId: 'prov_org_video_1',
        secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 4096,
        status: MediaProcessingStatus.READY,
      },
    });

    const service = new OrganizationsService(db.prisma);
    const ownerUser = makeAuthUser(ownerId);
    const adminMemberUser = makeAuthUser(adminMemberId);
    const plainMemberUser = makeAuthUser(plainMemberId);
    const outsiderUser = makeAuthUser(outsiderId);
    const superAdminUser = makeAuthUser(superAdminId, UserRole.SUPER_ADMIN, [
      'recruiter:manage_org',
      'system:super_admin',
    ]);

    // Reserved slug rejected
    await assert.rejects(
      () =>
        service.createOrganization(ownerUser, {
          name: 'Reserved Me',
          slug: 'me',
          organizationType: OrganizationType.BRAND_OR_COMPANY,
        }),
      BadRequestException,
    );

    // Create organization atomically sets OWNER membership and UNVERIFIED status
    const created = await service.createOrganization(ownerUser, {
      name: 'Prism Acoustic Collective',
      slug: 'prism-acoustic',
      organizationType: OrganizationType.STUDIO_OR_AGENCY,
      description: 'Independent acoustic talent collective.',
      websiteUrl: 'https://prism.example.org',
      logoMediaId: readyLogo.id,
    });
    assert.equal(created.organization.slug, 'prism-acoustic');
    assert.equal(
      created.organization.verificationStatus,
      OrganizationVerificationStatus.UNVERIFIED,
    );
    assert.equal(created.organization.membershipRole, OrganizationMemberRole.OWNER);
    assert.equal(created.organization.ownerId, ownerId);
    assert.equal(created.organization.logoUrl, readyLogo.secureUrl);

    // Duplicate slug rejected
    await assert.rejects(
      () =>
        service.createOrganization(outsiderUser, {
          name: 'Duplicate Prism',
          slug: 'prism-acoustic',
          organizationType: OrganizationType.BRAND_OR_COMPANY,
        }),
      ConflictException,
    );

    // listMyOrganizations scoped to member only
    const ownerList = await service.listMyOrganizations(ownerUser);
    assert.equal(ownerList.organizations.length, 1);
    assert.equal(ownerList.organizations[0].membershipRole, OrganizationMemberRole.OWNER);

    const outsiderList = await service.listMyOrganizations(outsiderUser);
    assert.equal(outsiderList.organizations.length, 0);

    // Add ADMIN and MEMBER by owner
    const addedAdmin = await service.addMember(ownerUser, created.organization.id, {
      email: 'admin-org@example.test',
      role: OrganizationMemberRole.ADMIN,
    });
    assert.equal(addedAdmin.member.role, OrganizationMemberRole.ADMIN);

    const addedPlain = await service.addMember(ownerUser, created.organization.id, {
      userId: plainMemberId,
      role: OrganizationMemberRole.MEMBER,
    });
    assert.equal(addedPlain.member.role, OrganizationMemberRole.MEMBER);

    // Duplicate membership rejected
    await assert.rejects(
      () =>
        service.addMember(ownerUser, created.organization.id, {
          userId: plainMemberId,
          role: OrganizationMemberRole.MEMBER,
        }),
      ConflictException,
    );

    // Cannot assign OWNER via addMember
    await assert.rejects(
      () =>
        service.addMember(ownerUser, created.organization.id, {
          userId: outsiderId,
          role: OrganizationMemberRole.OWNER,
        }),
      BadRequestException,
    );

    // Non-owner cannot add members
    await assert.rejects(
      () =>
        service.addMember(adminMemberUser, created.organization.id, {
          userId: outsiderId,
          role: OrganizationMemberRole.MEMBER,
        }),
      ForbiddenException,
    );

    // OWNER and ADMIN can update; MEMBER, non-member, and SUPER_ADMIN non-member receive 403
    const ownerUpdated = await service.updateOrganization(ownerUser, created.organization.id, {
      description: 'Updated by owner.',
    });
    assert.equal(ownerUpdated.organization.description, 'Updated by owner.');

    const adminUpdated = await service.updateOrganization(
      adminMemberUser,
      created.organization.id,
      { name: 'Prism Acoustic Studio' },
    );
    assert.equal(adminUpdated.organization.name, 'Prism Acoustic Studio');

    await assert.rejects(
      () =>
        service.updateOrganization(plainMemberUser, created.organization.id, {
          name: 'Blocked Member Edit',
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.updateOrganization(outsiderUser, created.organization.id, {
          name: 'Blocked Outsider Edit',
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.updateOrganization(superAdminUser, created.organization.id, {
          name: 'Blocked SuperAdmin Bypass',
        }),
      ForbiddenException,
    );

    // Invalid logo media ownership / type rejected
    await assert.rejects(
      () =>
        service.updateOrganization(ownerUser, created.organization.id, {
          logoMediaId: outsiderLogo.id,
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () =>
        service.updateOrganization(ownerUser, created.organization.id, {
          logoMediaId: videoAsset.id,
        }),
      BadRequestException,
    );

    // Sole OWNER cannot be removed; non-owner cannot remove; owner can remove member
    const ownerMembership = await db.prisma.organizationMember.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: created.organization.id,
          userId: ownerId,
        },
      },
    });
    await assert.rejects(
      () => service.removeMember(ownerUser, created.organization.id, ownerMembership.id),
      ConflictException,
    );
    await assert.rejects(
      () => service.removeMember(adminMemberUser, created.organization.id, addedPlain.member.id),
      ForbiddenException,
    );

    const removed = await service.removeMember(
      ownerUser,
      created.organization.id,
      addedPlain.member.id,
    );
    assert.equal(removed.removedMemberId, addedPlain.member.id);

    // Active organization members can list members without exposing emails; outsiders and invalid/missing IDs are rejected
    const membersList = await service.listMembers(adminMemberUser, created.organization.id);
    assert.equal(membersList.members.length, 2);
    for (const member of membersList.members) {
      assert.deepEqual(Object.keys(member).sort(), [
        'fullName',
        'id',
        'organizationId',
        'role',
        'userId',
      ]);
    }
    assert.equal(JSON.stringify(membersList).includes('@example.test'), false);

    await assert.rejects(
      () => service.listMembers(outsiderUser, created.organization.id),
      ForbiddenException,
    );
    await assert.rejects(() => service.listMembers(ownerUser, 'invalid id!'), BadRequestException);
    await assert.rejects(
      () => service.listMembers(ownerUser, 'org_does_not_exist'),
      NotFoundException,
    );

    // Public organization lookup returns strictly allowlisted fields and omits internal IDs/members
    const publicOrg = await service.getPublicOrganizationBySlug('PRISM-ACOUSTIC');
    assert.equal(publicOrg.slug, 'prism-acoustic');
    assert.equal(publicOrg.name, 'Prism Acoustic Studio');
    assert.equal(publicOrg.verificationStatus, OrganizationVerificationStatus.UNVERIFIED);
    assert.equal(publicOrg.isVerified, false);
    assert.equal(publicOrg.logoUrl, readyLogo.secureUrl);

    const serializedPublic = JSON.stringify(publicOrg);
    for (const forbidden of [
      created.organization.id,
      ownerId,
      readyLogo.id,
      adminMemberId,
      'admin-org@example.test',
    ]) {
      assert.equal(serializedPublic.includes(forbidden), false);
    }

    // Missing organization returns 404
    await assert.rejects(
      () => service.getPublicOrganizationBySlug('missing-org'),
      NotFoundException,
    );
    await assert.rejects(
      () => service.updateOrganization(ownerUser, 'org_does_not_exist', { name: 'X' }),
      NotFoundException,
    );
  } finally {
    await db.cleanup();
  }
});
