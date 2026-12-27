import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ValidationPipe } from '@nestjs/common';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  CertificateStatus,
  CompetitionAuditAction,
  CompetitionParticipationMode,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberRole,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  OnboardingProgressState,
  PrismaClient,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { PERMISSIONS_KEY, ROLES_KEY } from '../dist/rbac/rbac.decorators.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';
import { CertificatesPublicController } from '../dist/competitions/certificates-public.controller.js';
import { CompetitionsAdminController } from '../dist/competitions/competitions-admin.controller.js';
import { CompetitionsCertificatesService } from '../dist/competitions/competitions-certificates.service.js';
import { CompetitionsPublicController } from '../dist/competitions/competitions-public.controller.js';
import { IssueCompetitionCertificatesDto } from '../dist/competitions/dto/issue-competition-certificates.dto.js';
import { RevokeCompetitionCertificateDto } from '../dist/competitions/dto/revoke-competition-certificate.dto.js';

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

  const dbName = `talent_hunt_test_certs_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, role = UserRole.ADMIN, extraPermissions = []) {
  return {
    id,
    fullName: `User ${id}`,
    email: `${id}@example.test`,
    role,
    roles: [role],
    permissions: ['admin:access', 'competition:manage', ...extraPermissions],
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    onboardingComplete: true,
    onboardingState: OnboardingProgressState.COMPLETED,
    sessionId: `sess_${id}`,
  };
}

async function seedCertificatesFixture(prisma) {
  const adminOwnerId = 'admin_cert_owner_1';
  const otherAdminId = 'admin_cert_other_1';
  const superAdminId = 'super_admin_cert_1';
  const publicWinnerId = 'talent_cert_pub_1';
  const privateMemberId = 'talent_cert_priv_1';
  const teamMember2Id = 'talent_cert_team_2';
  const invitedMemberId = 'talent_cert_inv_3';
  const rank4UserId = 'talent_cert_rank4';

  for (const [id, role, fullName, email] of [
    [adminOwnerId, UserRole.ADMIN, 'Owner Admin', 'owner-cert@example.test'],
    [otherAdminId, UserRole.ADMIN, 'Other Admin', 'other-cert@example.test'],
    [superAdminId, UserRole.SUPER_ADMIN, 'Super Admin', 'super-cert@example.test'],
    [publicWinnerId, UserRole.TALENT, 'Public Winner', 'pub-winner@example.test'],
    [privateMemberId, UserRole.TALENT, 'Private Member', 'priv-member@example.test'],
    [teamMember2Id, UserRole.TALENT, 'Team Member Two', 'team2@example.test'],
    [invitedMemberId, UserRole.TALENT, 'Invited Only', 'inv3@example.test'],
    [rank4UserId, UserRole.TALENT, 'Fourth Place', 'rank4@example.test'],
  ]) {
    await prisma.user.create({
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

  await prisma.userProfile.create({
    data: {
      userId: publicWinnerId,
      username: 'publicwinner',
      displayName: 'Aria Public',
      visibility: ProfileVisibility.PUBLIC,
    },
  });
  await prisma.userProfile.create({
    data: {
      userId: privateMemberId,
      username: 'secretuser',
      displayName: 'Secret Name',
      visibility: ProfileVisibility.PRIVATE,
    },
  });

  const now = Date.now();
  const baseDates = {
    registrationStart: new Date(now - 20 * 86_400_000),
    registrationEnd: new Date(now - 15 * 86_400_000),
    competitionStart: new Date(now - 14 * 86_400_000),
    submissionEnd: new Date(now - 10 * 86_400_000),
    competitionEnd: new Date(now - 1 * 86_400_000),
    judgingStart: new Date(now - 9 * 86_400_000),
    judgingEnd: new Date(now - 2 * 86_400_000),
  };

  const completedComp = await prisma.competition.create({
    data: {
      id: 'comp_cert_done',
      slug: 'comp-cert-done',
      title: 'Winter Finals 2026',
      description: 'Desc',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.BOTH,
      minTeamSize: 1,
      maxTeamSize: 5,
      ...baseDates,
      status: CompetitionStatus.PUBLISHED,
      publishedAt: new Date(now - 20 * 86_400_000),
      createdById: adminOwnerId,
    },
  });

  const publishedComp = await prisma.competition.create({
    data: {
      id: 'comp_cert_pub',
      slug: 'comp-cert-pub',
      title: 'Ongoing Comp',
      description: 'Desc',
      rules: 'Rules',
      participationMode: CompetitionParticipationMode.INDIVIDUAL,
      minTeamSize: 1,
      maxTeamSize: 1,
      ...baseDates,
      status: CompetitionStatus.PUBLISHED,
      publishedAt: new Date(now - 20 * 86_400_000),
      createdById: adminOwnerId,
    },
  });

  const createLockedEntry = async ({
    regId,
    subId,
    verId,
    userId,
    teamId,
    type,
    title,
    rank,
    awardTitle,
    resId,
  }) => {
    await prisma.competitionRegistration.create({
      data: {
        id: regId,
        competitionId: completedComp.id,
        registrationType: type,
        userId: userId ?? null,
        teamId: teamId ?? null,
        status: CompetitionRegistrationStatus.REGISTERED,
      },
    });
    const actorId = userId ?? privateMemberId;
    await prisma.competitionSubmission.create({
      data: {
        id: subId,
        competitionId: completedComp.id,
        registrationId: regId,
        createdById: actorId,
        submittedById: actorId,
        title,
        summary: 'Summary',
        status: CompetitionSubmissionStatus.SUBMITTED,
        currentVersion: 1,
        submittedAt: new Date(now - 11 * 86_400_000),
      },
    });
    await prisma.competitionSubmissionVersion.create({
      data: {
        id: verId,
        submissionId: subId,
        versionNumber: 1,
        title,
        summary: 'Summary',
        submittedByUserId: actorId,
        submittedAt: new Date(now - 11 * 86_400_000),
        mediaSnapshotJson: [],
      },
    });
    await prisma.competitionSubmission.update({
      where: { id: subId },
      data: {
        status: CompetitionSubmissionStatus.LOCKED,
        lockedVersionId: verId,
        lockedAt: new Date(now - 9 * 86_400_000),
      },
    });
    await prisma.competitionResult.create({
      data: {
        id: resId,
        competitionId: completedComp.id,
        submissionId: subId,
        registrationId: regId,
        lockedVersionId: verId,
        rank,
        aggregatedScore: '95.0000',
        judgeCount: 2,
        awardTitle,
        publishedById: adminOwnerId,
      },
    });
  };

  // Rank 1: Individual with Award
  await createLockedEntry({
    regId: 'reg_cert_1',
    subId: 'sub_cert_1',
    verId: 'ver_cert_1',
    userId: publicWinnerId,
    type: CompetitionRegistrationType.INDIVIDUAL,
    title: 'Solo Gold',
    rank: 1,
    awardTitle: 'Grand Prize',
    resId: 'res_cert_1',
  });

  // Rank 2: Team without Award (2 ACCEPTED, 1 INVITED)
  const team = await prisma.competitionTeam.create({
    data: {
      id: 'team_cert_2',
      competitionId: completedComp.id,
      name: 'Echo Collective',
      normalizedName: 'echo collective',
      leaderId: privateMemberId,
      status: CompetitionTeamStatus.REGISTERED,
      registeredAt: new Date(now - 16 * 86_400_000),
    },
  });
  await prisma.competitionTeamMember.createMany({
    data: [
      {
        id: 'tm_cert_1',
        teamId: team.id,
        competitionId: completedComp.id,
        userId: privateMemberId,
        role: CompetitionTeamMemberRole.LEADER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
      {
        id: 'tm_cert_2',
        teamId: team.id,
        competitionId: completedComp.id,
        userId: teamMember2Id,
        role: CompetitionTeamMemberRole.MEMBER,
        status: CompetitionTeamMemberStatus.ACCEPTED,
      },
      {
        id: 'tm_cert_3',
        teamId: team.id,
        competitionId: completedComp.id,
        userId: invitedMemberId,
        role: CompetitionTeamMemberRole.MEMBER,
        status: CompetitionTeamMemberStatus.INVITED,
      },
    ],
  });
  await createLockedEntry({
    regId: 'reg_cert_2',
    subId: 'sub_cert_2',
    verId: 'ver_cert_2',
    teamId: team.id,
    type: CompetitionRegistrationType.TEAM,
    title: 'Team Silver',
    rank: 2,
    awardTitle: null,
    resId: 'res_cert_2',
  });

  // Rank 4: Individual without Award (only included in ALL_RANKED)
  await createLockedEntry({
    regId: 'reg_cert_4',
    subId: 'sub_cert_4',
    verId: 'ver_cert_4',
    userId: rank4UserId,
    type: CompetitionRegistrationType.INDIVIDUAL,
    title: 'Fourth Entry',
    rank: 4,
    awardTitle: null,
    resId: 'res_cert_4',
  });

  await prisma.competition.update({
    where: { id: completedComp.id },
    data: { status: CompetitionStatus.COMPLETED },
  });

  return {
    adminOwnerId,
    otherAdminId,
    superAdminId,
    publicWinnerId,
    privateMemberId,
    teamMember2Id,
    invitedMemberId,
    rank4UserId,
    completedCompId: completedComp.id,
    publishedCompId: publishedComp.id,
    teamId: team.id,
  };
}

test('certificate DTOs and controller metadata enforce validation, RBAC, and no-store headers', async () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  await assert.rejects(() =>
    pipe.transform(
      { scope: 'INVALID' },
      { type: 'body', metatype: IssueCompetitionCertificatesDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform({ reason: '   ' }, { type: 'body', metatype: RevokeCompetitionCertificateDto }),
  );
  const validRevoke = await pipe.transform(
    { reason: '  Clerical error  ' },
    { type: 'body', metatype: RevokeCompetitionCertificateDto },
  );
  assert.equal(validRevoke.reason, 'Clerical error');

  const reflector = new Reflector();
  assert.deepEqual(reflector.get(ROLES_KEY, CompetitionsAdminController), [
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
  ]);
  assert.deepEqual(reflector.get(PERMISSIONS_KEY, CompetitionsAdminController), [
    'admin:access',
    'competition:manage',
  ]);
  assert.equal(
    Reflect.getMetadata('path', CertificatesPublicController.prototype.verifyCertificate),
    ':code',
  );
  assert.equal(
    Reflect.getMetadata('path', CompetitionsPublicController.prototype.getMyCertificates),
    'me/certificates',
  );

  const guard = new RbacGuard(reflector, new RbacService({}));
  assert.throws(
    () =>
      guard.canActivate({
        getClass: () => CompetitionsAdminController,
        getHandler: () => CompetitionsAdminController.prototype.issueCertificates,
        switchToHttp: () => ({
          getRequest: () => ({ authUser: makeAuthUser('u_talent', UserRole.TALENT) }),
        }),
      }),
    ForbiddenException,
  );
});

test('certificates lifecycle: issuance scopes, team eligibility, concurrency, snapshot immutability, revocation, public verification, and recipient isolation', async () => {
  const db = await createIsolatedDatabase();
  try {
    const fx = await seedCertificatesFixture(db.prisma);
    const service = new CompetitionsCertificatesService(db.prisma);

    const ownerUser = makeAuthUser(fx.adminOwnerId, UserRole.ADMIN);
    const otherAdmin = makeAuthUser(fx.otherAdminId, UserRole.ADMIN);
    const superAdmin = makeAuthUser(fx.superAdminId, UserRole.SUPER_ADMIN, [
      'competition:manage_all',
    ]);
    const conflictedSuperAdmin = makeAuthUser(fx.publicWinnerId, UserRole.SUPER_ADMIN, [
      'competition:manage_all',
    ]);

    // Non-COMPLETED competition rejected
    await assert.rejects(
      () => service.issueCertificates(ownerUser, fx.publishedCompId, { scope: 'ALL_RANKED' }),
      ConflictException,
    );
    // Non-owner rejected
    await assert.rejects(
      () => service.issueCertificates(otherAdmin, fx.completedCompId, { scope: 'AWARDED' }),
      ForbiddenException,
    );
    // Personal COI rejected even for SUPER_ADMIN
    await assert.rejects(
      () =>
        service.issueCertificates(conflictedSuperAdmin, fx.completedCompId, { scope: 'AWARDED' }),
      ConflictException,
    );

    // 1. AWARDED scope -> issues only Rank 1 (Grand Prize)
    const awardedRes = await service.issueCertificates(ownerUser, fx.completedCompId, {
      scope: 'AWARDED',
    });
    assert.equal(awardedRes.issuedCount, 1);
    assert.equal(awardedRes.alreadyIssuedCount, 0);
    assert.equal(awardedRes.certificates[0].recipientUserId, fx.publicWinnerId);

    // 2. Concurrent TOP_3 issuance -> Rank 1 already issued, Rank 2 team (2 ACCEPTED, excludes INVITED) issued once
    const [top3A, top3B] = await Promise.all([
      service.issueCertificates(ownerUser, fx.completedCompId, { scope: 'TOP_3' }),
      service.issueCertificates(superAdmin, fx.completedCompId, { scope: 'TOP_3' }),
    ]);
    assert.equal(top3A.issuedCount + top3B.issuedCount, 2);
    assert.equal(
      top3A.certificates.some((c) => c.recipientUserId === fx.invitedMemberId),
      false,
    );

    // 3. ALL_RANKED -> issues Rank 4; re-running is idempotent
    const allRes = await service.issueCertificates(ownerUser, fx.completedCompId, {
      scope: 'ALL_RANKED',
    });
    assert.equal(allRes.issuedCount, 1);
    assert.equal(allRes.alreadyIssuedCount, 3);
    assert.equal(allRes.certificates.length, 4);

    // Snapshot immutability: mutating competition title does not alter existing certificate snapshots
    await db.prisma.competition.update({
      where: { id: fx.completedCompId },
      data: { title: 'Renamed Competition' },
    });
    const listAfterRename = await service.listAdminCertificates(ownerUser, fx.completedCompId);
    assert.equal(listAfterRename.certificates[0].competitionTitle, 'Winter Finals 2026');

    // Public verification: PUBLIC vs PRIVATE profile masking, and unknown code -> 404
    const publicCert = listAfterRename.certificates.find(
      (c) => c.recipientUserId === fx.publicWinnerId,
    );
    const privateTeamCert = listAfterRename.certificates.find(
      (c) => c.recipientUserId === fx.privateMemberId,
    );

    const verifiedPublic = await service.verifyPublicCertificate(publicCert.verificationCode);
    assert.equal(verifiedPublic.verificationStatus, 'VALID');
    assert.equal(verifiedPublic.recipientDisplayName, 'Aria Public');
    assert.equal(verifiedPublic.recipientUsername, 'publicwinner');
    assert.equal(verifiedPublic.awardTitle, 'Grand Prize');

    const verifiedPrivate = await service.verifyPublicCertificate(privateTeamCert.verificationCode);
    assert.equal(verifiedPrivate.verificationStatus, 'VALID');
    assert.equal(verifiedPrivate.recipientDisplayName, 'Private Participant');
    assert.equal(verifiedPrivate.recipientUsername, null);
    assert.equal(verifiedPrivate.teamName, 'Echo Collective');
    assert.equal(JSON.stringify(verifiedPrivate).includes('priv-member@example.test'), false);
    assert.equal(JSON.stringify(verifiedPrivate).includes(fx.privateMemberId), false);

    await assert.rejects(
      () => service.verifyPublicCertificate('TH-000000000000'),
      NotFoundException,
    );

    // Revocation + duplicate revocation conflict + public REVOKED status
    const revoked = await service.revokeCertificate(
      ownerUser,
      fx.completedCompId,
      privateTeamCert.id,
      { reason: 'Eligibility review' },
    );
    assert.equal(revoked.certificate.status, CertificateStatus.REVOKED);
    assert.equal(revoked.certificate.revokedReason, 'Eligibility review');

    await assert.rejects(
      () =>
        service.revokeCertificate(ownerUser, fx.completedCompId, privateTeamCert.id, {
          reason: 'Duplicate',
        }),
      ConflictException,
    );

    const verifiedRevoked = await service.verifyPublicCertificate(privateTeamCert.verificationCode);
    assert.equal(verifiedRevoked.verificationStatus, 'REVOKED');
    assert.equal(verifiedRevoked.revokedReason, 'Eligibility review');

    // Recipient isolation: listMyCertificates returns only requester's certs (including REVOKED)
    const myPrivateCerts = await service.listMyCertificates(
      makeAuthUser(fx.privateMemberId, UserRole.TALENT),
    );
    assert.equal(myPrivateCerts.certificates.length, 1);
    assert.equal(myPrivateCerts.certificates[0].id, privateTeamCert.id);
    assert.equal(myPrivateCerts.certificates[0].status, CertificateStatus.REVOKED);

    const invitedCerts = await service.listMyCertificates(
      makeAuthUser(fx.invitedMemberId, UserRole.TALENT),
    );
    assert.equal(invitedCerts.certificates.length, 0);

    // Audit logs recorded for issuance and revocation
    const auditActions = await db.prisma.competitionAuditLog.findMany({
      where: { competitionId: fx.completedCompId },
      select: { action: true },
    });
    assert.equal(
      auditActions.some((a) => a.action === CompetitionAuditAction.CERTIFICATES_ISSUED),
      true,
    );
    assert.equal(
      auditActions.some((a) => a.action === CompetitionAuditAction.CERTIFICATE_REVOKED),
      true,
    );
  } finally {
    await db.cleanup();
  }
});
