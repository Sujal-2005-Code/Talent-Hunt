import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { HEADERS_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import {
  AccountStatus,
  OpportunityStatus,
  OpportunityType,
  OrganizationType,
  OrganizationVerificationStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { OpportunitiesPublicController } from '../dist/opportunities/opportunities-public.controller.js';
import { OpportunitiesService } from '../dist/opportunities/opportunities.service.js';
import { ListPublicOpportunitiesQueryDto } from '../dist/opportunities/dto/list-public-opportunities-query.dto.js';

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
  const schema = `test_opps_pub_${crypto.randomBytes(4).toString('hex')}`;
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

test('public opportunities DTO validation and unauthenticated controller metadata', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const validQuery = await pipe.transform(
    {
      type: OpportunityType.AUDITION,
      category: '  Audio-Production ',
      remote: 'false',
      q: '  acoustic  ',
      page: '2',
      limit: '50',
    },
    { type: 'query', metatype: ListPublicOpportunitiesQueryDto },
  );
  assert.equal(validQuery.type, OpportunityType.AUDITION);
  assert.equal(validQuery.category, 'audio-production');
  assert.equal(validQuery.remote, false);
  assert.equal(validQuery.q, 'acoustic');
  assert.equal(validQuery.page, 2);
  assert.equal(validQuery.limit, 50);

  const remoteTrue = await pipe.transform(
    { remote: 'true' },
    { type: 'query', metatype: ListPublicOpportunitiesQueryDto },
  );
  assert.equal(remoteTrue.remote, true);

  for (const invalid of [
    { page: '0' },
    { limit: '51' },
    { type: 'UNKNOWN' },
    { remote: 'maybe' },
  ]) {
    await assert.rejects(() =>
      pipe.transform(invalid, { type: 'query', metatype: ListPublicOpportunitiesQueryDto }),
    );
  }

  assert.equal(Reflect.getMetadata(PATH_METADATA, OpportunitiesPublicController), 'opportunities');
  assert.equal(Reflect.getMetadata(GUARDS_METADATA, OpportunitiesPublicController), undefined);
  assert.equal(
    Reflect.getMetadata(
      GUARDS_METADATA,
      OpportunitiesPublicController.prototype.listPublicOpportunities,
    ),
    undefined,
  );
  assert.equal(
    Reflect.getMetadata(
      GUARDS_METADATA,
      OpportunitiesPublicController.prototype.getPublicOpportunity,
    ),
    undefined,
  );

  for (const handler of [
    OpportunitiesPublicController.prototype.listPublicOpportunities,
    OpportunitiesPublicController.prototype.getPublicOpportunity,
  ]) {
    const headers = Reflect.getMetadata(HEADERS_METADATA, handler) ?? [];
    assert.ok(
      headers.some(
        (header) =>
          header.name === 'Cache-Control' &&
          header.value === 'no-store, max-age=0, must-revalidate',
      ),
    );
  }
});

test('public opportunities browse and detail enforce visibility, filters, search, deadlines, and privacy', async () => {
  const db = await createIsolatedDatabase();
  try {
    const ownerId = 'pub_opp_owner_1';
    await db.prisma.user.create({
      data: {
        id: ownerId,
        email: 'pub-owner@opp.test',
        passwordHash: 'hash',
        fullName: 'Public Opp Owner',
        role: UserRole.RECRUITER,
        status: AccountStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const catAudio = await db.prisma.talentCategory.create({
      data: { id: 'cat_pub_audio', slug: 'audio-design', name: 'Audio Design', isActive: true },
    });
    const catVisual = await db.prisma.talentCategory.create({
      data: { id: 'cat_pub_visual', slug: 'visual-arts', name: 'Visual Arts', isActive: true },
    });

    const verifiedOrg = await db.prisma.organization.create({
      data: {
        id: 'org_pub_verified',
        slug: 'aurora-sound-house',
        name: 'Aurora Sound House',
        organizationType: OrganizationType.STUDIO_OR_AGENCY,
        verificationStatus: OrganizationVerificationStatus.VERIFIED,
        verifiedAt: new Date(),
        verificationContactEmail: 'secret-contact@aurora.test',
        verificationEvidenceUrl: 'https://secret.aurora.test/evidence.pdf',
        ownerId,
      },
    });

    const unverifiedOrg = await db.prisma.organization.create({
      data: {
        id: 'org_pub_unverified',
        slug: 'unverified-house',
        name: 'Unverified House',
        organizationType: OrganizationType.BRAND_OR_COMPANY,
        verificationStatus: OrganizationVerificationStatus.UNVERIFIED,
        ownerId,
      },
    });

    const now = new Date('2026-12-31T12:00:00.000Z');
    const future = new Date('2027-01-15T12:00:00.000Z');
    const past = new Date('2026-12-30T12:00:00.000Z');

    await db.prisma.opportunity.createMany({
      data: [
        {
          id: 'opp_open_1',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.AUDITION,
          title: 'Acoustic Lead Vocalist',
          description: 'Perform studio acoustic sessions for indie soundtrack.',
          requirements: 'Strong live vocal control.',
          categoryId: catAudio.id,
          location: 'Mumbai, IN',
          isRemote: false,
          compensationText: 'INR 40,000',
          deadlineAt: future,
          status: OpportunityStatus.OPEN,
          publishedAt: new Date('2026-12-28T10:00:00.000Z'),
          createdAt: new Date('2026-12-28T10:00:00.000Z'),
        },
        {
          id: 'opp_open_null_deadline',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.FREELANCE,
          title: 'Concept Illustrator',
          description: 'Create key art and album covers for seasonal releases.',
          categoryId: catVisual.id,
          location: 'Bengaluru, IN',
          isRemote: true,
          deadlineAt: null,
          status: OpportunityStatus.OPEN,
          publishedAt: new Date('2026-12-29T10:00:00.000Z'),
          createdAt: new Date('2026-12-29T10:00:00.000Z'),
        },
        {
          id: 'opp_exact_boundary',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.JOB,
          title: 'Boundary Deadline Role',
          description: 'Expires at exact current timestamp.',
          status: OpportunityStatus.OPEN,
          deadlineAt: now,
          createdAt: new Date('2026-12-30T08:00:00.000Z'),
        },
        {
          id: 'opp_expired',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.JOB,
          title: 'Expired Role',
          description: 'Deadline already passed.',
          status: OpportunityStatus.OPEN,
          deadlineAt: past,
          createdAt: new Date('2026-12-30T09:00:00.000Z'),
        },
        {
          id: 'opp_draft',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.JOB,
          title: 'Draft Role',
          description: 'Must not be publicly visible.',
          status: OpportunityStatus.DRAFT,
          createdAt: new Date('2026-12-30T10:00:00.000Z'),
        },
        {
          id: 'opp_paused',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.JOB,
          title: 'Paused Role',
          description: 'Paused opportunities must not appear publicly.',
          status: OpportunityStatus.PAUSED,
          createdAt: new Date('2026-12-30T11:00:00.000Z'),
        },
        {
          id: 'opp_closed',
          organizationId: verifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.JOB,
          title: 'Closed Role',
          description: 'Closed opportunities must not appear publicly.',
          status: OpportunityStatus.CLOSED,
          closedAt: new Date('2026-12-30T11:30:00.000Z'),
          createdAt: new Date('2026-12-30T11:15:00.000Z'),
        },
        {
          id: 'opp_unverified_org',
          organizationId: unverifiedOrg.id,
          createdById: ownerId,
          type: OpportunityType.JOB,
          title: 'Unverified Org Open Role',
          description: 'Even if OPEN in DB, unverified orgs are hidden.',
          status: OpportunityStatus.OPEN,
          createdAt: new Date('2026-12-30T11:45:00.000Z'),
        },
      ],
    });

    const service = new OpportunitiesService(db.prisma);

    // Default browse returns only the 2 eligible OPEN opportunities in createdAt DESC order
    const allPublic = await service.listPublicOpportunities({}, now);
    assert.equal(allPublic.pagination.total, 2);
    assert.deepEqual(
      allPublic.opportunities.map((item) => item.id),
      ['opp_open_null_deadline', 'opp_open_1'],
    );

    // Privacy: no internal/private fields leaked
    const serialized = JSON.stringify(allPublic);
    for (const forbidden of [
      ownerId,
      verifiedOrg.id,
      'secret-contact@aurora.test',
      'evidence.pdf',
      '"version"',
      '"createdById"',
    ]) {
      assert.equal(serialized.includes(forbidden), false);
    }

    // Filters: type, category, remote
    const byType = await service.listPublicOpportunities({ type: OpportunityType.AUDITION }, now);
    assert.deepEqual(
      byType.opportunities.map((o) => o.id),
      ['opp_open_1'],
    );

    const byCategory = await service.listPublicOpportunities({ category: 'visual-arts' }, now);
    assert.deepEqual(
      byCategory.opportunities.map((o) => o.id),
      ['opp_open_null_deadline'],
    );

    const byRemoteTrue = await service.listPublicOpportunities({ remote: true }, now);
    assert.deepEqual(
      byRemoteTrue.opportunities.map((o) => o.id),
      ['opp_open_null_deadline'],
    );

    const byRemoteFalse = await service.listPublicOpportunities({ remote: false }, now);
    assert.deepEqual(
      byRemoteFalse.opportunities.map((o) => o.id),
      ['opp_open_1'],
    );

    // Keyword q matching across title, description, location, and organization name
    assert.equal(
      (await service.listPublicOpportunities({ q: 'vocalist' }, now)).opportunities[0].id,
      'opp_open_1',
    );
    assert.equal(
      (await service.listPublicOpportunities({ q: 'album covers' }, now)).opportunities[0].id,
      'opp_open_null_deadline',
    );
    assert.equal(
      (await service.listPublicOpportunities({ q: 'mumbai' }, now)).opportunities[0].id,
      'opp_open_1',
    );
    assert.equal(
      (await service.listPublicOpportunities({ q: 'aurora sound' }, now)).opportunities.length,
      2,
    );

    // Pagination
    const page2 = await service.listPublicOpportunities({ page: 2, limit: 1 }, now);
    assert.equal(page2.pagination.total, 2);
    assert.equal(page2.pagination.totalPages, 2);
    assert.equal(page2.opportunities[0].id, 'opp_open_1');

    // Public detail succeeds for eligible OPEN opportunity
    const detail = await service.getPublicOpportunityById('opp_open_1', now);
    assert.equal(detail.opportunity.id, 'opp_open_1');
    assert.equal(detail.opportunity.organization.slug, 'aurora-sound-house');
    assert.equal(detail.opportunity.organization.isVerified, true);

    // Public detail returns 404 for DRAFT, PAUSED, CLOSED, expired, exact-boundary, unverified org, and missing
    for (const hiddenId of [
      'opp_draft',
      'opp_paused',
      'opp_closed',
      'opp_expired',
      'opp_exact_boundary',
      'opp_unverified_org',
      'opp_missing_1234',
    ]) {
      await assert.rejects(
        () => service.getPublicOpportunityById(hiddenId, now),
        NotFoundException,
      );
    }

    await assert.rejects(
      () => service.getPublicOpportunityById('bad id!', now),
      BadRequestException,
    );
  } finally {
    await db.cleanup();
  }
});
