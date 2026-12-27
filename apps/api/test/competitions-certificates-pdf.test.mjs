import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import 'regenerator-runtime/runtime.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { GUARDS_METADATA, HEADERS_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import fontkit from '@pdf-lib/fontkit';
import {
  AccountStatus,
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
  UserRole,
} from '@prisma/client';
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { CompetitionsCertificatesService } from '../dist/competitions/competitions-certificates.service.js';
import { CompetitionsPublicController } from '../dist/competitions/competitions-public.controller.js';

const require = createRequire(import.meta.url);
const latinBoldPath = path.join(
  path.dirname(require.resolve('@expo-google-fonts/noto-sans/package.json')),
  '700Bold',
  'NotoSans_700Bold.ttf',
);
const devaBoldPath = path.join(
  path.dirname(require.resolve('@expo-google-fonts/noto-sans-devanagari/package.json')),
  '700Bold',
  'NotoSansDevanagari_700Bold.ttf',
);
const latinBoldFont = fontkit.create(fs.readFileSync(latinBoldPath));
const devaBoldFont = fontkit.create(fs.readFileSync(devaBoldPath));

function extractPositionedGlyphs(decodedPdfOps) {
  const matches = [];
  const regex = /1 0 0 1 (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) tm\s*<([0-9a-f]+)> tj/gi;
  let match;
  while ((match = regex.exec(decodedPdfOps)) !== null) {
    matches.push({
      x: Number(match[1]),
      y: Number(match[2]),
      hex: match[3].toLowerCase(),
    });
  }
  return matches;
}

function expectedGlyphSequence(fkFont, text) {
  return fkFont.layout(text).glyphs.map((glyph) => glyph.id.toString(16).padStart(4, '0'));
}

function containsGlyphSubsequence(positionedGlyphs, expectedHexes) {
  if (expectedHexes.length === 0 || positionedGlyphs.length < expectedHexes.length) {
    return false;
  }
  for (let start = 0; start <= positionedGlyphs.length - expectedHexes.length; start++) {
    let matched = true;
    for (let offset = 0; offset < expectedHexes.length; offset++) {
      if (positionedGlyphs[start + offset].hex !== expectedHexes[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return start;
    }
  }
  return -1;
}

async function decodePdfContentOperators(pdfBuffer) {
  const loadedDoc = await PDFDocument.load(pdfBuffer);
  const pageContentsRef = loadedDoc.getPage(0).node.get(PDFName.of('Contents'));
  const contentsEntry = loadedDoc.context.lookup(pageContentsRef);
  const contentStreams =
    contentsEntry instanceof PDFArray
      ? contentsEntry.asArray().map((ref) => loadedDoc.context.lookup(ref))
      : [contentsEntry];
  return contentStreams
    .map((stream) => {
      assert.ok(stream instanceof PDFRawStream);
      return zlib.inflateSync(stream.getContents()).toString('latin1');
    })
    .join('\n')
    .toLowerCase();
}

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

  const dbName = `talent_hunt_test_cert_pdf_${crypto.randomBytes(4).toString('hex')}`;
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

function makeAuthUser(id, role = UserRole.TALENT, extraPermissions = []) {
  return {
    id,
    fullName: `User ${id}`,
    email: `${id}@example.test`,
    role,
    roles: [role],
    permissions: extraPermissions,
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    onboardingComplete: true,
    onboardingState: OnboardingProgressState.COMPLETED,
    sessionId: `sess_${id}`,
  };
}

async function seedPdfFixture(prisma) {
  const adminId = 'admin_pdf_owner';
  const soloWinnerId = 'talent_pdf_solo';
  const teamMemberId = 'talent_pdf_team';
  const outsiderId = 'talent_pdf_outsider';

  for (const [id, role, fullName, email] of [
    [adminId, UserRole.ADMIN, 'Admin Owner', 'admin-pdf@example.test'],
    [soloWinnerId, UserRole.TALENT, 'Aarav Kulkarni', 'solo-pdf@example.test'],
    [teamMemberId, UserRole.TALENT, 'Meera Nair', 'team-pdf@example.test'],
    [outsiderId, UserRole.TALENT, 'Rohan Verma', 'outsider-pdf@example.test'],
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

  const now = Date.now();
  const competition = await prisma.competition.create({
    data: {
      id: 'comp_pdf_1',
      slug: 'comp-pdf-1',
      title: 'National Acoustic Showcase 2026',
      description: 'Showcase competition',
      rules: 'Standard competition rules',
      participationMode: CompetitionParticipationMode.BOTH,
      status: CompetitionStatus.PUBLISHED,
      registrationStart: new Date(now - 20 * 86_400_000),
      registrationEnd: new Date(now - 15 * 86_400_000),
      competitionStart: new Date(now - 14 * 86_400_000),
      submissionEnd: new Date(now - 10 * 86_400_000),
      competitionEnd: new Date(now - 1 * 86_400_000),
      judgingStart: new Date(now - 9 * 86_400_000),
      judgingEnd: new Date(now - 2 * 86_400_000),
      createdById: adminId,
    },
  });

  // Rank 1: Individual
  await prisma.competitionRegistration.create({
    data: {
      id: 'reg_pdf_solo',
      competitionId: competition.id,
      userId: soloWinnerId,
      registrationType: CompetitionRegistrationType.INDIVIDUAL,
      status: CompetitionRegistrationStatus.REGISTERED,
    },
  });
  await prisma.competitionSubmission.create({
    data: {
      id: 'sub_pdf_solo',
      competitionId: competition.id,
      registrationId: 'reg_pdf_solo',
      createdById: soloWinnerId,
      submittedById: soloWinnerId,
      title: 'Solo Entry',
      summary: 'Summary',
      status: CompetitionSubmissionStatus.SUBMITTED,
      currentVersion: 1,
      submittedAt: new Date(now - 11 * 86_400_000),
    },
  });
  await prisma.competitionSubmissionVersion.create({
    data: {
      id: 'ver_pdf_solo',
      submissionId: 'sub_pdf_solo',
      versionNumber: 1,
      title: 'Solo Entry',
      summary: 'Summary',
      submittedByUserId: soloWinnerId,
      submittedAt: new Date(now - 11 * 86_400_000),
      mediaSnapshotJson: [],
    },
  });
  await prisma.competitionSubmission.update({
    where: { id: 'sub_pdf_solo' },
    data: {
      status: CompetitionSubmissionStatus.LOCKED,
      lockedVersionId: 'ver_pdf_solo',
      lockedAt: new Date(now - 9 * 86_400_000),
    },
  });
  await prisma.competitionResult.create({
    data: {
      id: 'res_pdf_solo',
      competitionId: competition.id,
      submissionId: 'sub_pdf_solo',
      registrationId: 'reg_pdf_solo',
      lockedVersionId: 'ver_pdf_solo',
      rank: 1,
      aggregatedScore: '97.5000',
      judgeCount: 2,
      awardTitle: 'Gold Medalist',
      publishedById: adminId,
    },
  });

  // Rank 2: Team
  const team = await prisma.competitionTeam.create({
    data: {
      id: 'team_pdf_2',
      competitionId: competition.id,
      name: 'Prism Ensemble',
      normalizedName: 'prism ensemble',
      leaderId: teamMemberId,
      status: CompetitionTeamStatus.REGISTERED,
      registeredAt: new Date(now - 16 * 86_400_000),
    },
  });
  await prisma.competitionTeamMember.create({
    data: {
      id: 'tm_pdf_2',
      teamId: team.id,
      competitionId: competition.id,
      userId: teamMemberId,
      role: CompetitionTeamMemberRole.LEADER,
      status: CompetitionTeamMemberStatus.ACCEPTED,
    },
  });
  await prisma.competitionRegistration.create({
    data: {
      id: 'reg_pdf_team',
      competitionId: competition.id,
      teamId: team.id,
      registrationType: CompetitionRegistrationType.TEAM,
      status: CompetitionRegistrationStatus.REGISTERED,
    },
  });
  await prisma.competitionSubmission.create({
    data: {
      id: 'sub_pdf_team',
      competitionId: competition.id,
      registrationId: 'reg_pdf_team',
      createdById: teamMemberId,
      submittedById: teamMemberId,
      title: 'Ensemble Entry',
      summary: 'Summary',
      status: CompetitionSubmissionStatus.SUBMITTED,
      currentVersion: 1,
      submittedAt: new Date(now - 11 * 86_400_000),
    },
  });
  await prisma.competitionSubmissionVersion.create({
    data: {
      id: 'ver_pdf_team',
      submissionId: 'sub_pdf_team',
      versionNumber: 1,
      title: 'Ensemble Entry',
      summary: 'Summary',
      submittedByUserId: teamMemberId,
      submittedAt: new Date(now - 11 * 86_400_000),
      mediaSnapshotJson: [],
    },
  });
  await prisma.competitionSubmission.update({
    where: { id: 'sub_pdf_team' },
    data: {
      status: CompetitionSubmissionStatus.LOCKED,
      lockedVersionId: 'ver_pdf_team',
      lockedAt: new Date(now - 9 * 86_400_000),
    },
  });
  await prisma.competitionResult.create({
    data: {
      id: 'res_pdf_team',
      competitionId: competition.id,
      submissionId: 'sub_pdf_team',
      registrationId: 'reg_pdf_team',
      lockedVersionId: 'ver_pdf_team',
      rank: 2,
      aggregatedScore: '93.2500',
      judgeCount: 2,
      awardTitle: null,
      publishedById: adminId,
    },
  });

  await prisma.competition.update({
    where: { id: competition.id },
    data: { status: CompetitionStatus.COMPLETED },
  });

  return {
    adminId,
    soloWinnerId,
    teamMemberId,
    outsiderId,
    competitionId: competition.id,
    teamId: team.id,
  };
}

test('PDF download route enforces SessionAuthGuard, route path, and no-store headers', async () => {
  const handler = CompetitionsPublicController.prototype.downloadMyCertificatePdf;
  assert.equal(Reflect.getMetadata(PATH_METADATA, handler), 'me/certificates/:certificateId/pdf');

  const guards = Reflect.getMetadata(GUARDS_METADATA, handler) ?? [];
  assert.ok(guards.includes(SessionAuthGuard));

  const headers = Reflect.getMetadata(HEADERS_METADATA, handler) ?? [];
  assert.ok(
    headers.some(
      (header) =>
        header.name === 'Cache-Control' && header.value === 'no-store, max-age=0, must-revalidate',
    ),
  );

  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async () => null,
  });

  await assert.rejects(
    () =>
      sessionGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ headers: {} }),
          getResponse: () => ({ clearCookie: () => {} }),
        }),
      }),
    UnauthorizedException,
  );
});

test('recipient PDF download generates valid monochrome PDF from immutable snapshot and enforces ownership and revocation', async () => {
  const db = await createIsolatedDatabase();
  try {
    const fx = await seedPdfFixture(db.prisma);
    const mockConfig = {
      get: (key) => (key === 'FRONTEND_ORIGIN' ? 'https://talenthunt.example.org' : undefined),
    };
    const service = new CompetitionsCertificatesService(db.prisma, mockConfig);
    const controller = new CompetitionsPublicController({}, {}, service);

    const adminUser = makeAuthUser(fx.adminId, UserRole.ADMIN, [
      'admin:access',
      'competition:manage',
    ]);
    await service.issueCertificates(adminUser, fx.competitionId, { scope: 'TOP_3' });

    const soloUser = makeAuthUser(fx.soloWinnerId);
    const teamUser = makeAuthUser(fx.teamMemberId);
    const outsiderUser = makeAuthUser(fx.outsiderId);

    const soloList = await service.listMyCertificates(soloUser);
    assert.equal(soloList.certificates.length, 1);
    const soloCert = soloList.certificates[0];

    const teamList = await service.listMyCertificates(teamUser);
    assert.equal(teamList.certificates.length, 1);
    const teamCert = teamList.certificates[0];

    // Mutate competition, team, and recipient profile/user names after issuance to verify snapshot immutability
    await db.prisma.competition.update({
      where: { id: fx.competitionId },
      data: { title: 'Mutated Competition Title Should Not Break Snapshot' },
    });
    await db.prisma.competitionTeam.update({
      where: { id: fx.teamId },
      data: { name: 'Mutated Team Name' },
    });
    await db.prisma.user.update({
      where: { id: fx.soloWinnerId },
      data: { fullName: 'Renamed Winner Name' },
    });

    const persistedSoloCert = await db.prisma.competitionCertificate.findUnique({
      where: { id: soloCert.id },
      select: { recipientNameSnapshot: true },
    });
    assert.equal(persistedSoloCert?.recipientNameSnapshot, 'Aarav Kulkarni');

    // Valid download via controller sets headers and returns a valid PDF
    const capturedHeaders = {};
    let capturedStatus = null;
    let pdfBuffer = null;
    const mockRes = {
      status(code) {
        capturedStatus = code;
        return this;
      },
      setHeader(name, value) {
        capturedHeaders[name] = value;
      },
      send(body) {
        pdfBuffer = body;
        return this;
      },
    };
    await controller.downloadMyCertificatePdf(soloUser, soloCert.id, mockRes);

    assert.equal(capturedStatus, 200);
    assert.ok(Buffer.isBuffer(pdfBuffer));
    assert.equal(capturedHeaders['Content-Type'], 'application/pdf');
    assert.equal(
      capturedHeaders['Content-Disposition'],
      `attachment; filename="talent-hunt-certificate-${soloCert.verificationCode.toLowerCase()}.pdf"`,
    );
    assert.equal(capturedHeaders['X-Content-Type-Options'], 'nosniff');
    assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(pdfBuffer.toString('ascii').includes('%%EOF'));

    const loadedDoc = await PDFDocument.load(pdfBuffer);
    assert.equal(loadedDoc.getPageCount(), 1);

    const decodedPdfOps = await decodePdfContentOperators(pdfBuffer);
    const positionedGlyphs = extractPositionedGlyphs(decodedPdfOps);
    assert.notEqual(
      containsGlyphSubsequence(
        positionedGlyphs,
        expectedGlyphSequence(latinBoldFont, 'Aarav Kulkarni'),
      ),
      -1,
    );
    assert.equal(
      containsGlyphSubsequence(
        positionedGlyphs,
        expectedGlyphSequence(latinBoldFont, 'Renamed Winner Name'),
      ),
      -1,
    );

    // Team recipient can also download their team certificate PDF
    const teamHeaders = {};
    let teamStatus = null;
    let teamPdfBuffer = null;
    await controller.downloadMyCertificatePdf(teamUser, teamCert.id, {
      status(code) {
        teamStatus = code;
        return this;
      },
      setHeader(name, value) {
        teamHeaders[name] = value;
      },
      send(body) {
        teamPdfBuffer = body;
        return this;
      },
    });
    assert.equal(teamStatus, 200);
    assert.ok(Buffer.isBuffer(teamPdfBuffer));
    assert.equal(teamHeaders['Content-Type'], 'application/pdf');
    const teamDoc = await PDFDocument.load(teamPdfBuffer);
    assert.equal(teamDoc.getPageCount(), 1);

    // Another user cannot download someone else's certificate
    await assert.rejects(
      () => service.generateRecipientCertificatePdf(outsiderUser, soloCert.id),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.generateRecipientCertificatePdf(soloUser, teamCert.id),
      ForbiddenException,
    );

    // Missing certificate returns NotFoundException
    await assert.rejects(
      () => service.generateRecipientCertificatePdf(soloUser, 'cert_does_not_exist'),
      NotFoundException,
    );

    // Blank certificate identifier returns BadRequestException
    await assert.rejects(
      () => service.generateRecipientCertificatePdf(soloUser, '   '),
      BadRequestException,
    );

    // Revoked certificate cannot be downloaded
    await service.revokeCertificate(adminUser, fx.competitionId, soloCert.id, {
      reason: 'Correction required',
    });
    await assert.rejects(
      () => service.generateRecipientCertificatePdf(soloUser, soloCert.id),
      ConflictException,
    );
  } finally {
    await db.cleanup();
  }
});

test('certificate PDF preserves accented Latin and shaped Devanagari names and rejects unsupported scripts', async () => {
  const accentedName = 'José Álvarez';
  const devanagariName = 'प्रिया शर्मा';
  const unsupportedName = '田中太郎';

  // Verify fontkit produces shaped Devanagari glyphs (reordered i-matra before pra conjunct + reph)
  const devaLayout = devaBoldFont.layout(devanagariName);
  const devaGlyphNames = devaLayout.glyphs.map((glyph) => glyph.name);
  assert.ok(devaGlyphNames.some((name) => name.startsWith('uni093F')));
  assert.ok(devaGlyphNames.includes('uni092A094D0930'));
  assert.ok(devaGlyphNames.includes('uni0930094D'));
  assert.ok(
    devaGlyphNames.indexOf(devaGlyphNames.find((name) => name.startsWith('uni093F'))) <
      devaGlyphNames.indexOf('uni092A094D0930'),
  );

  const mockCerts = new Map([
    [
      'cert_latin_unicode',
      {
        id: 'cert_latin_unicode',
        verificationCode: 'TH-LATINUNICODE',
        recipientUserId: 'u_latin',
        recipientNameSnapshot: accentedName,
        participantType: CompetitionRegistrationType.INDIVIDUAL,
        teamNameSnapshot: null,
        competitionTitleSnapshot: 'Édition Spéciale 2026',
        rankSnapshot: 1,
        awardTitleSnapshot: 'Premier Prix',
        status: 'ISSUED',
        issuedAt: new Date('2026-12-27T12:00:00Z'),
      },
    ],
    [
      'cert_deva_unicode',
      {
        id: 'cert_deva_unicode',
        verificationCode: 'TH-DEVANAGARI01',
        recipientUserId: 'u_deva',
        recipientNameSnapshot: devanagariName,
        participantType: CompetitionRegistrationType.INDIVIDUAL,
        teamNameSnapshot: null,
        competitionTitleSnapshot: 'कृष्ण',
        rankSnapshot: 1,
        awardTitleSnapshot: 'Swarna Padak',
        status: 'ISSUED',
        issuedAt: new Date('2026-12-27T12:00:00Z'),
      },
    ],
    [
      'cert_unsupported_script',
      {
        id: 'cert_unsupported_script',
        verificationCode: 'TH-UNSUPPORTED1',
        recipientUserId: 'u_cjk',
        recipientNameSnapshot: unsupportedName,
        participantType: CompetitionRegistrationType.INDIVIDUAL,
        teamNameSnapshot: null,
        competitionTitleSnapshot: 'Global Showcase',
        rankSnapshot: 2,
        awardTitleSnapshot: null,
        status: 'ISSUED',
        issuedAt: new Date('2026-12-27T12:00:00Z'),
      },
    ],
  ]);

  const mockPrisma = {
    competitionCertificate: {
      findUnique: async ({ where }) => mockCerts.get(where.id) ?? null,
    },
  };
  const service = new CompetitionsCertificatesService(mockPrisma);

  // Accented Latin PDF preserves exact glyph sequence without '?' replacement
  const latinPdf = await service.generateRecipientCertificatePdf(
    makeAuthUser('u_latin'),
    'cert_latin_unicode',
  );
  const latinOps = await decodePdfContentOperators(latinPdf.buffer);
  const latinPositioned = extractPositionedGlyphs(latinOps);
  assert.notEqual(
    containsGlyphSubsequence(latinPositioned, expectedGlyphSequence(latinBoldFont, accentedName)),
    -1,
  );

  // Devanagari PDF preserves shaped Devanagari glyph sequence and applies GPOS xOffset/xAdvance
  const devaPdf = await service.generateRecipientCertificatePdf(
    makeAuthUser('u_deva'),
    'cert_deva_unicode',
  );
  const devaOps = await decodePdfContentOperators(devaPdf.buffer);
  const devaPositioned = extractPositionedGlyphs(devaOps);
  assert.notEqual(
    containsGlyphSubsequence(devaPositioned, expectedGlyphSequence(devaBoldFont, devanagariName)),
    -1,
  );

  const krishnaSeq = expectedGlyphSequence(devaBoldFont, 'कृष्ण');
  const krishnaIndex = containsGlyphSubsequence(devaPositioned, krishnaSeq);
  assert.notEqual(krishnaIndex, -1);
  const kaGlyph = devaPositioned[krishnaIndex];
  const riMatraGlyph = devaPositioned[krishnaIndex + 1];
  const ssaHalfGlyph = devaPositioned[krishnaIndex + 2];
  const nnaGlyph = devaPositioned[krishnaIndex + 3];
  const krishnaLayout = devaBoldFont.layout('कृष्ण');
  const scale18 = 18 / devaBoldFont.unitsPerEm;
  const expectedKaAdvance = krishnaLayout.positions[0].xAdvance * scale18;
  const expectedRiOffset = krishnaLayout.positions[1].xOffset * scale18;
  const expectedSsaAdvance = krishnaLayout.positions[2].xAdvance * scale18;

  // Verify vowel sign ृ (uni0943) receives negative GPOS xOffset relative to क advance
  assert.ok(expectedRiOffset < 0);
  assert.ok(Math.abs(riMatraGlyph.x - (kaGlyph.x + expectedKaAdvance + expectedRiOffset)) < 0.05);
  // Verify ण follows ष् by shaped xAdvance (not unshaped glyph.advanceWidth)
  assert.ok(Math.abs(nnaGlyph.x - (ssaHalfGlyph.x + expectedSsaAdvance)) < 0.05);

  // Unsupported script fails explicitly instead of silently corrupting with '?'
  await assert.rejects(
    () => service.generateRecipientCertificatePdf(makeAuthUser('u_cjk'), 'cert_unsupported_script'),
    UnprocessableEntityException,
  );
});
