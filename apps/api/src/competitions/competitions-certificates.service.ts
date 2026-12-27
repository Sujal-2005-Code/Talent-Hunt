import 'regenerator-runtime/runtime';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CertificateStatus,
  CompetitionAuditAction,
  CompetitionRegistrationStatus,
  CompetitionRegistrationType,
  CompetitionStatus,
  CompetitionSubmissionStatus,
  CompetitionTeamMemberStatus,
  CompetitionTeamStatus,
  Prisma,
  ProfileVisibility,
} from '@prisma/client';
import fontkit from '@pdf-lib/fontkit';
import {
  PDFDocument,
  type PDFFont,
  PDFHexString,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingRgbColor,
  setFontAndSize,
  setTextMatrix,
  showText,
} from 'pdf-lib';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import type { EnvConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CertificateIssuanceScope,
  IssueCompetitionCertificatesDto,
} from './dto/issue-competition-certificates.dto';
import type { RevokeCompetitionCertificateDto } from './dto/revoke-competition-certificate.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VERIFICATION_CODE_REGEX = /^TH-[A-F0-9]{12}$/;

interface BundledCertificateFonts {
  latinRegular: Buffer;
  latinBold: Buffer;
  devanagariRegular: Buffer;
  devanagariBold: Buffer;
}

let cachedCertificateFonts: BundledCertificateFonts | null = null;

function getBundledCertificateFonts(): BundledCertificateFonts {
  if (cachedCertificateFonts) {
    return cachedCertificateFonts;
  }
  const latinDir = path.dirname(require.resolve('@expo-google-fonts/noto-sans/package.json'));
  const devaDir = path.dirname(
    require.resolve('@expo-google-fonts/noto-sans-devanagari/package.json'),
  );
  cachedCertificateFonts = {
    latinRegular: fs.readFileSync(path.join(latinDir, '400Regular', 'NotoSans_400Regular.ttf')),
    latinBold: fs.readFileSync(path.join(latinDir, '700Bold', 'NotoSans_700Bold.ttf')),
    devanagariRegular: fs.readFileSync(
      path.join(devaDir, '400Regular', 'NotoSansDevanagari_400Regular.ttf'),
    ),
    devanagariBold: fs.readFileSync(
      path.join(devaDir, '700Bold', 'NotoSansDevanagari_700Bold.ttf'),
    ),
  };
  return cachedCertificateFonts;
}

function isDevanagariCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0900 && cp <= 0x097f) ||
    (cp >= 0x1cd0 && cp <= 0x1cff) ||
    (cp >= 0xa8e0 && cp <= 0xa8ff)
  );
}

export interface AdminCertificateResponse {
  id: string;
  verificationCode: string;
  competitionId: string;
  resultId: string;
  recipientUserId: string;
  recipientFullName: string;
  recipientUsername: string | null;
  participantType: CompetitionRegistrationType;
  teamId: string | null;
  teamName: string | null;
  competitionTitle: string;
  competitionSlug: string;
  rank: number;
  awardTitle: string | null;
  status: CertificateStatus;
  issuedById: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokedById: string | null;
  revokedReason: string | null;
}

export interface IssueCertificatesResponse {
  competitionId: string;
  scope: CertificateIssuanceScope;
  issuedCount: number;
  alreadyIssuedCount: number;
  skippedCount: number;
  certificates: AdminCertificateResponse[];
}

export interface ListAdminCertificatesResponse {
  competitionId: string;
  competitionTitle: string;
  competitionStatus: CompetitionStatus;
  certificates: AdminCertificateResponse[];
}

export interface PublicCertificateVerificationResponse {
  verificationStatus: 'VALID' | 'REVOKED';
  verificationCode: string;
  competitionTitle: string;
  competitionSlug: string;
  rank: number;
  awardTitle: string | null;
  participantType: CompetitionRegistrationType;
  teamName: string | null;
  recipientDisplayName: string;
  recipientUsername: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface RecipientCertificateItem {
  id: string;
  verificationCode: string;
  status: CertificateStatus;
  competitionId: string;
  competitionTitle: string;
  competitionSlug: string;
  participantType: CompetitionRegistrationType;
  teamName: string | null;
  rank: number;
  awardTitle: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
}

@Injectable()
export class CompetitionsCertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService<EnvConfig, true>,
  ) {}

  async issueCertificates(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    dto: IssueCompetitionCertificatesDto,
  ): Promise<IssueCertificatesResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          slug: string;
          title: string;
          status: CompetitionStatus;
          createdById: string;
        }>
      >`
        SELECT id, slug, title, status, created_by_id AS "createdById"
        FROM competitions
        WHERE id = ${competitionId}
        FOR UPDATE
      `;

      const competition = locked[0];
      if (!competition) {
        throw new NotFoundException('Competition not found.');
      }

      this.assertCanManageCompetition(authUser, competition.createdById);

      if (competition.status !== CompetitionStatus.COMPLETED) {
        throw new ConflictException(
          `Certificates can only be issued for COMPLETED competitions (current status: ${competition.status}).`,
        );
      }

      const results = await tx.competitionResult.findMany({
        where: { competitionId: competition.id },
        orderBy: [{ rank: 'asc' }, { submissionId: 'asc' }],
        select: {
          id: true,
          rank: true,
          awardTitle: true,
          submission: {
            select: {
              id: true,
              status: true,
              createdById: true,
              submittedById: true,
            },
          },
          registration: {
            select: {
              id: true,
              registrationType: true,
              status: true,
              userId: true,
              teamId: true,
              team: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                  leaderId: true,
                  members: {
                    where: { status: CompetitionTeamMemberStatus.ACCEPTED },
                    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                    select: { userId: true },
                  },
                },
              },
            },
          },
        },
      });

      if (results.length === 0) {
        throw new ConflictException(
          'No officially published competition results exist to issue certificates.',
        );
      }

      for (const result of results) {
        const reg = result.registration;
        const sub = result.submission;
        const isPersonalCoi =
          sub.createdById === authUser.id ||
          sub.submittedById === authUser.id ||
          reg.userId === authUser.id ||
          reg.team?.leaderId === authUser.id ||
          (reg.team?.members.some((m) => m.userId === authUser.id) ?? false);
        if (isPersonalCoi) {
          throw new ConflictException(
            'Conflict of interest: administrators cannot issue certificates for competitions where they have a personal entry.',
          );
        }
      }

      const scopedResults = results.filter((result) => {
        if (dto.scope === 'AWARDED') {
          return result.awardTitle !== null && result.awardTitle.trim().length > 0;
        }
        if (dto.scope === 'TOP_3') {
          return (
            result.rank <= 3 || (result.awardTitle !== null && result.awardTitle.trim().length > 0)
          );
        }
        return true;
      });

      const candidates: Array<{
        resultId: string;
        recipientUserId: string;
        participantType: CompetitionRegistrationType;
        teamId: string | null;
        teamNameSnapshot: string | null;
        rankSnapshot: number;
        awardTitleSnapshot: string | null;
      }> = [];
      let skippedCount = 0;

      for (const result of scopedResults) {
        const sub = result.submission;
        const reg = result.registration;

        if (
          sub.status !== CompetitionSubmissionStatus.LOCKED ||
          reg.status !== CompetitionRegistrationStatus.REGISTERED
        ) {
          skippedCount += 1;
          continue;
        }

        if (reg.registrationType === CompetitionRegistrationType.INDIVIDUAL) {
          if (!reg.userId) {
            skippedCount += 1;
            continue;
          }
          candidates.push({
            resultId: result.id,
            recipientUserId: reg.userId,
            participantType: CompetitionRegistrationType.INDIVIDUAL,
            teamId: null,
            teamNameSnapshot: null,
            rankSnapshot: result.rank,
            awardTitleSnapshot: result.awardTitle,
          });
          continue;
        }

        if (!reg.team || reg.team.status !== CompetitionTeamStatus.REGISTERED) {
          skippedCount += 1;
          continue;
        }

        const acceptedUserIds = Array.from(new Set(reg.team.members.map((m) => m.userId)));
        if (acceptedUserIds.length === 0) {
          skippedCount += 1;
          continue;
        }

        for (const memberUserId of acceptedUserIds) {
          candidates.push({
            resultId: result.id,
            recipientUserId: memberUserId,
            participantType: CompetitionRegistrationType.TEAM,
            teamId: reg.team.id,
            teamNameSnapshot: reg.team.name,
            rankSnapshot: result.rank,
            awardTitleSnapshot: result.awardTitle,
          });
        }
      }

      const existingCerts = await tx.competitionCertificate.findMany({
        where: { competitionId: competition.id },
        select: { resultId: true, recipientUserId: true },
      });
      const existingKeys = new Set(
        existingCerts.map((item) => `${item.resultId}::${item.recipientUserId}`),
      );

      let issuedCount = 0;
      let alreadyIssuedCount = 0;
      const toCreate: Prisma.CompetitionCertificateCreateManyInput[] = [];
      const pendingCandidates = candidates.filter((candidate) => {
        const key = `${candidate.resultId}::${candidate.recipientUserId}`;
        if (existingKeys.has(key)) {
          alreadyIssuedCount += 1;
          return false;
        }
        existingKeys.add(key);
        return true;
      });

      const recipientUsers =
        pendingCandidates.length > 0
          ? await tx.user.findMany({
              where: {
                id: { in: Array.from(new Set(pendingCandidates.map((c) => c.recipientUserId))) },
              },
              select: { id: true, fullName: true },
            })
          : [];
      const recipientNameById = new Map(recipientUsers.map((u) => [u.id, u.fullName]));

      for (const candidate of pendingCandidates) {
        const recipientNameSnapshot = recipientNameById.get(candidate.recipientUserId);
        if (!recipientNameSnapshot) {
          skippedCount += 1;
          continue;
        }
        toCreate.push({
          verificationCode: this.generateVerificationCode(),
          competitionId: competition.id,
          resultId: candidate.resultId,
          recipientUserId: candidate.recipientUserId,
          recipientNameSnapshot,
          participantType: candidate.participantType,
          teamId: candidate.teamId,
          teamNameSnapshot: candidate.teamNameSnapshot,
          competitionTitleSnapshot: competition.title,
          competitionSlugSnapshot: competition.slug,
          rankSnapshot: candidate.rankSnapshot,
          awardTitleSnapshot: candidate.awardTitleSnapshot,
          status: CertificateStatus.ISSUED,
          issuedById: authUser.id,
        });
      }

      if (toCreate.length > 0) {
        const insertResult = await tx.competitionCertificate.createMany({
          data: toCreate,
          skipDuplicates: true,
        });
        issuedCount = insertResult.count;
        alreadyIssuedCount += toCreate.length - insertResult.count;
      }

      await tx.competitionAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: CompetitionAuditAction.CERTIFICATES_ISSUED,
          metadata: {
            scope: dto.scope,
            issuedCount,
            alreadyIssuedCount,
            skippedCount,
          },
        },
      });

      const certificates = await this.queryAdminCertificates(tx, competition.id);

      return {
        competitionId: competition.id,
        scope: dto.scope,
        issuedCount,
        alreadyIssuedCount,
        skippedCount,
        certificates,
      };
    });
  }

  async listAdminCertificates(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
  ): Promise<ListAdminCertificatesResponse> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');

    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      select: { id: true, title: true, status: true, createdById: true },
    });

    if (!competition) {
      throw new NotFoundException('Competition not found.');
    }

    this.assertCanManageCompetition(authUser, competition.createdById);

    const certificates = await this.queryAdminCertificates(this.prisma, competition.id);

    return {
      competitionId: competition.id,
      competitionTitle: competition.title,
      competitionStatus: competition.status,
      certificates,
    };
  }

  async revokeCertificate(
    authUser: SessionAuthenticatedUser,
    rawCompetitionId: string,
    rawCertificateId: string,
    dto: RevokeCompetitionCertificateDto,
  ): Promise<{ certificate: AdminCertificateResponse }> {
    const competitionId = this.validateId(rawCompetitionId, 'competition');
    const certificateId = this.validateId(rawCertificateId, 'certificate');

    return this.prisma.$transaction(async (tx) => {
      const lockedComp = await tx.$queryRaw<Array<{ id: string; createdById: string }>>`
        SELECT id, created_by_id AS "createdById"
        FROM competitions
        WHERE id = ${competitionId}
        FOR UPDATE
      `;

      const competition = lockedComp[0];
      if (!competition) {
        throw new NotFoundException('Competition not found.');
      }

      this.assertCanManageCompetition(authUser, competition.createdById);

      const lockedCerts = await tx.$queryRaw<
        Array<{
          id: string;
          status: CertificateStatus;
          verificationCode: string;
          resultId: string;
          recipientUserId: string;
        }>
      >`
        SELECT
          id,
          status,
          verification_code AS "verificationCode",
          result_id AS "resultId",
          recipient_user_id AS "recipientUserId"
        FROM competition_certificates
        WHERE id = ${certificateId}
          AND competition_id = ${competition.id}
        FOR UPDATE
      `;

      const target = lockedCerts[0];
      if (!target) {
        throw new NotFoundException('Certificate not found.');
      }

      if (target.status === CertificateStatus.REVOKED) {
        throw new ConflictException('Certificate has already been revoked.');
      }

      const revokedAt = new Date();
      const updated = await tx.competitionCertificate.update({
        where: { id: target.id },
        data: {
          status: CertificateStatus.REVOKED,
          revokedAt,
          revokedById: authUser.id,
          revokedReason: dto.reason,
        },
        include: {
          recipient: {
            select: {
              fullName: true,
              userProfile: { select: { username: true } },
            },
          },
        },
      });

      await tx.competitionAuditLog.create({
        data: {
          competitionId: competition.id,
          actorUserId: authUser.id,
          action: CompetitionAuditAction.CERTIFICATE_REVOKED,
          reason: dto.reason,
          metadata: {
            certificateId: target.id,
            verificationCode: target.verificationCode,
            resultId: target.resultId,
            recipientUserId: target.recipientUserId,
          },
        },
      });

      return { certificate: this.toAdminCertificateResponse(updated) };
    });
  }

  async verifyPublicCertificate(rawCode: string): Promise<PublicCertificateVerificationResponse> {
    const normalizedCode = rawCode.trim().toUpperCase();
    if (!VERIFICATION_CODE_REGEX.test(normalizedCode)) {
      throw new NotFoundException('Certificate not found.');
    }

    const certificate = await this.prisma.competitionCertificate.findUnique({
      where: { verificationCode: normalizedCode },
      select: {
        verificationCode: true,
        competitionTitleSnapshot: true,
        competitionSlugSnapshot: true,
        rankSnapshot: true,
        awardTitleSnapshot: true,
        participantType: true,
        teamNameSnapshot: true,
        status: true,
        issuedAt: true,
        revokedAt: true,
        revokedReason: true,
        recipient: {
          select: {
            fullName: true,
            userProfile: {
              select: {
                displayName: true,
                username: true,
                visibility: true,
              },
            },
          },
        },
      },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found.');
    }

    const profile = certificate.recipient.userProfile;
    const isPublic = profile?.visibility === ProfileVisibility.PUBLIC;

    return {
      verificationStatus: certificate.status === CertificateStatus.REVOKED ? 'REVOKED' : 'VALID',
      verificationCode: certificate.verificationCode,
      competitionTitle: certificate.competitionTitleSnapshot,
      competitionSlug: certificate.competitionSlugSnapshot,
      rank: certificate.rankSnapshot,
      awardTitle: certificate.awardTitleSnapshot,
      participantType: certificate.participantType,
      teamName: certificate.teamNameSnapshot,
      recipientDisplayName: isPublic
        ? (profile?.displayName ?? certificate.recipient.fullName)
        : 'Private Participant',
      recipientUsername: isPublic ? (profile?.username ?? null) : null,
      issuedAt: certificate.issuedAt.toISOString(),
      revokedAt: certificate.revokedAt ? certificate.revokedAt.toISOString() : null,
      revokedReason: certificate.revokedReason,
    };
  }

  async listMyCertificates(
    authUser: SessionAuthenticatedUser,
  ): Promise<{ certificates: RecipientCertificateItem[] }> {
    const rows = await this.prisma.competitionCertificate.findMany({
      where: { recipientUserId: authUser.id },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        verificationCode: true,
        status: true,
        competitionId: true,
        competitionTitleSnapshot: true,
        competitionSlugSnapshot: true,
        participantType: true,
        teamNameSnapshot: true,
        rankSnapshot: true,
        awardTitleSnapshot: true,
        issuedAt: true,
        revokedAt: true,
        revokedReason: true,
      },
    });

    return {
      certificates: rows.map((row) => ({
        id: row.id,
        verificationCode: row.verificationCode,
        status: row.status,
        competitionId: row.competitionId,
        competitionTitle: row.competitionTitleSnapshot,
        competitionSlug: row.competitionSlugSnapshot,
        participantType: row.participantType,
        teamName: row.teamNameSnapshot,
        rank: row.rankSnapshot,
        awardTitle: row.awardTitleSnapshot,
        issuedAt: row.issuedAt.toISOString(),
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
        revokedReason: row.revokedReason,
      })),
    };
  }

  async generateRecipientCertificatePdf(
    authUser: SessionAuthenticatedUser,
    rawCertificateId: string,
  ): Promise<{ buffer: Buffer; filename: string; verificationCode: string }> {
    const certificateId = this.validateId(rawCertificateId, 'certificate');

    const certificate = await this.prisma.competitionCertificate.findUnique({
      where: { id: certificateId },
      select: {
        id: true,
        verificationCode: true,
        recipientUserId: true,
        recipientNameSnapshot: true,
        participantType: true,
        teamNameSnapshot: true,
        competitionTitleSnapshot: true,
        rankSnapshot: true,
        awardTitleSnapshot: true,
        status: true,
        issuedAt: true,
      },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found.');
    }

    if (certificate.recipientUserId !== authUser.id) {
      throw new ForbiddenException('You do not have permission to download this certificate.');
    }

    if (certificate.status === CertificateStatus.REVOKED) {
      throw new ConflictException('Revoked certificates cannot be downloaded.');
    }

    const frontendOrigin = (
      this.configService?.get('FRONTEND_ORIGIN', { infer: true }) ?? 'http://localhost:3000'
    ).replace(/\/+$/, '');
    const verificationUrl = `${frontendOrigin}/certificates/${encodeURIComponent(certificate.verificationCode)}`;

    const pdfDoc = await PDFDocument.create();
    pdfDoc.registerFontkit(fontkit);
    pdfDoc.setTitle(`Talent Hunt Certificate ${certificate.verificationCode}`);
    pdfDoc.setAuthor('Talent Hunt');
    pdfDoc.setSubject('Official Competition Certificate');

    // Landscape A4 in points (841.89 x 595.28)
    const pageWidth = 841.89;
    const pageHeight = 595.28;
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    const bundledFonts = getBundledCertificateFonts();
    const fontRegular = await pdfDoc.embedFont(bundledFonts.latinRegular);
    const fontBold = await pdfDoc.embedFont(bundledFonts.latinBold);

    const headline =
      certificate.awardTitleSnapshot && certificate.awardTitleSnapshot.trim().length > 0
        ? certificate.awardTitleSnapshot.trim()
        : `Rank #${certificate.rankSnapshot} Recognition`;
    const teamLine =
      certificate.participantType === CompetitionRegistrationType.TEAM &&
      certificate.teamNameSnapshot
        ? `Team: ${certificate.teamNameSnapshot}`
        : null;

    const allTexts = [
      headline,
      certificate.recipientNameSnapshot,
      teamLine ?? '',
      certificate.competitionTitleSnapshot,
      verificationUrl,
    ];
    const needsDevanagari = allTexts.some((value) =>
      Array.from(value).some((ch) => isDevanagariCodePoint(ch.codePointAt(0) ?? 0)),
    );
    const devaRegular = needsDevanagari
      ? await pdfDoc.embedFont(bundledFonts.devanagariRegular)
      : null;
    const devaBold = needsDevanagari ? await pdfDoc.embedFont(bundledFonts.devanagariBold) : null;

    const black = rgb(0.08, 0.08, 0.08);
    const muted = rgb(0.38, 0.38, 0.38);
    const borderLight = rgb(0.75, 0.75, 0.75);

    page.drawRectangle({
      x: 28,
      y: 28,
      width: pageWidth - 56,
      height: pageHeight - 56,
      borderColor: black,
      borderWidth: 2,
    });

    page.drawRectangle({
      x: 38,
      y: 38,
      width: pageWidth - 76,
      height: pageHeight - 76,
      borderColor: borderLight,
      borderWidth: 0.75,
    });

    const drawCentered = (
      rawText: string,
      y: number,
      size: number,
      weight: 'regular' | 'bold',
      color = black,
    ) => {
      const normalized = this.normalizePdfText(rawText);
      const runs = this.splitScriptRuns(normalized);
      const latinFont = weight === 'bold' ? fontBold : fontRegular;
      const devaFont = weight === 'bold' ? (devaBold ?? fontBold) : (devaRegular ?? fontRegular);

      const resolvedRuns = runs.map((run) => {
        const font = run.script === 'devanagari' ? devaFont : latinFont;
        this.assertSupportedFontGlyphs(font, run.text);
        const shaped = this.layoutShapedRun(font, run.text, size);
        return {
          font,
          shaped,
        };
      });

      const totalWidth = resolvedRuns.reduce((sum, run) => sum + run.shaped.width, 0);
      let cursorX = Math.max(56, (pageWidth - totalWidth) / 2);
      for (const run of resolvedRuns) {
        this.drawShapedGlyphs(page, run.font, run.shaped.glyphs, cursorX, y, size, color);
        cursorX += run.shaped.width;
      }
    };

    drawCentered('TALENT HUNT  ·  OFFICIAL CERTIFICATE', pageHeight - 96, 12, 'bold', muted);
    drawCentered(headline, pageHeight - 156, 26, 'bold', black);

    drawCentered('Awarded to', pageHeight - 210, 12, 'regular', muted);
    drawCentered(certificate.recipientNameSnapshot, pageHeight - 248, 28, 'bold', black);

    if (teamLine) {
      drawCentered(teamLine, pageHeight - 280, 13, 'regular', muted);
    }

    drawCentered('For achievement in', pageHeight - 332, 12, 'regular', muted);
    drawCentered(certificate.competitionTitleSnapshot, pageHeight - 364, 18, 'bold', black);
    drawCentered(
      `Official Rank: #${certificate.rankSnapshot}`,
      pageHeight - 394,
      13,
      'regular',
      black,
    );

    page.drawLine({
      start: { x: 80, y: 122 },
      end: { x: pageWidth - 80, y: 122 },
      thickness: 0.75,
      color: borderLight,
    });

    const issuedDateStr = `${certificate.issuedAt.toISOString().slice(0, 10)} UTC`;
    page.drawText(this.normalizePdfText(`Issued: ${issuedDateStr}`), {
      x: 64,
      y: 92,
      size: 10,
      font: fontRegular,
      color: muted,
    });

    const codeLabel = this.normalizePdfText(`Verification Code: ${certificate.verificationCode}`);
    const codeWidth = fontBold.widthOfTextAtSize(codeLabel, 10);
    page.drawText(codeLabel, {
      x: pageWidth - 64 - codeWidth,
      y: 92,
      size: 10,
      font: fontBold,
      color: black,
    });

    drawCentered(`Verify online: ${verificationUrl}`, 66, 9, 'regular', muted);

    const pdfBytes = await pdfDoc.save();
    const safeCode = certificate.verificationCode.toLowerCase().replace(/[^a-z0-9-]/g, '');
    return {
      buffer: Buffer.from(pdfBytes),
      filename: `talent-hunt-certificate-${safeCode}.pdf`,
      verificationCode: certificate.verificationCode,
    };
  }

  private normalizePdfText(input: string): string {
    return input.replace(/[\r\n\t]+/g, ' ').trim();
  }

  private splitScriptRuns(text: string): Array<{ script: 'latin' | 'devanagari'; text: string }> {
    const runs: Array<{ script: 'latin' | 'devanagari'; text: string }> = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      const last = runs[runs.length - 1];
      let script: 'latin' | 'devanagari';
      if (isDevanagariCodePoint(cp)) {
        script = 'devanagari';
      } else if ((cp === 0x200c || cp === 0x200d || ch === ' ') && last?.script === 'devanagari') {
        script = 'devanagari';
      } else {
        script = 'latin';
      }

      if (last && last.script === script) {
        last.text += ch;
      } else {
        runs.push({ script, text: ch });
      }
    }
    return runs;
  }

  private layoutShapedRun(
    font: PDFFont,
    text: string,
    size: number,
  ): {
    width: number;
    glyphs: Array<{
      id: number;
      xOffset: number;
      yOffset: number;
      xAdvance: number;
      yAdvance: number;
    }>;
  } {
    const customFont = (
      font as unknown as {
        embedder?: {
          font?: {
            unitsPerEm: number;
            layout: (value: string) => {
              glyphs: Array<{ id: number }>;
              positions: Array<{
                xAdvance: number;
                yAdvance: number;
                xOffset: number;
                yOffset: number;
              }>;
            };
          };
        };
      }
    ).embedder?.font;

    if (!customFont) {
      return { width: font.widthOfTextAtSize(text, size), glyphs: [] };
    }

    const run = customFont.layout(text);
    const scale = size / customFont.unitsPerEm;
    let width = 0;
    const glyphs = run.glyphs.map((glyph, index) => {
      const pos = run.positions[index];
      const xAdvance = (pos?.xAdvance ?? 0) * scale;
      const yAdvance = (pos?.yAdvance ?? 0) * scale;
      const xOffset = (pos?.xOffset ?? 0) * scale;
      const yOffset = (pos?.yOffset ?? 0) * scale;
      width += xAdvance;
      return {
        id: glyph.id,
        xOffset,
        yOffset,
        xAdvance,
        yAdvance,
      };
    });

    return { width, glyphs };
  }

  private drawShapedGlyphs(
    page: ReturnType<PDFDocument['addPage']>,
    font: PDFFont,
    glyphs: Array<{
      id: number;
      xOffset: number;
      yOffset: number;
      xAdvance: number;
      yAdvance: number;
    }>,
    startX: number,
    startY: number,
    size: number,
    color: ReturnType<typeof rgb>,
  ): void {
    if (glyphs.length === 0) {
      return;
    }

    page.setFont(font);
    const fontKey = (page as unknown as { fontKey?: string }).fontKey ?? font.name;

    const ops = [
      pushGraphicsState(),
      setFillingRgbColor(color.red, color.green, color.blue),
      beginText(),
      setFontAndSize(fontKey, size),
    ];

    let cursorX = startX;
    let cursorY = startY;
    for (const glyph of glyphs) {
      const hex = glyph.id.toString(16).padStart(4, '0');
      ops.push(setTextMatrix(1, 0, 0, 1, cursorX + glyph.xOffset, cursorY + glyph.yOffset));
      ops.push(showText(PDFHexString.of(hex)));
      cursorX += glyph.xAdvance;
      cursorY += glyph.yAdvance;
    }

    ops.push(endText(), popGraphicsState());
    page.pushOperators(...ops);
  }

  private assertSupportedFontGlyphs(font: PDFFont, text: string): void {
    const customFont = (
      font as unknown as {
        embedder?: { font?: { hasGlyphForCodePoint?: (cp: number) => boolean } };
      }
    ).embedder?.font;
    if (!customFont?.hasGlyphForCodePoint) {
      return;
    }

    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp === 0x20 || cp === 0x200c || cp === 0x200d) {
        continue;
      }
      if (!customFont.hasGlyphForCodePoint(cp)) {
        throw new UnprocessableEntityException(
          'Certificate PDF cannot be generated because the text contains characters outside the supported Latin and Devanagari scripts.',
        );
      }
    }
  }

  private async queryAdminCertificates(
    db: Prisma.TransactionClient | PrismaService,
    competitionId: string,
  ): Promise<AdminCertificateResponse[]> {
    const rows = await db.competitionCertificate.findMany({
      where: { competitionId },
      orderBy: [{ rankSnapshot: 'asc' }, { issuedAt: 'asc' }, { id: 'asc' }],
      include: {
        recipient: {
          select: {
            fullName: true,
            userProfile: { select: { username: true } },
          },
        },
      },
    });

    return rows.map((row) => this.toAdminCertificateResponse(row));
  }

  private toAdminCertificateResponse(row: {
    id: string;
    verificationCode: string;
    competitionId: string;
    resultId: string;
    recipientUserId: string;
    recipientNameSnapshot: string;
    participantType: CompetitionRegistrationType;
    teamId: string | null;
    teamNameSnapshot: string | null;
    competitionTitleSnapshot: string;
    competitionSlugSnapshot: string;
    rankSnapshot: number;
    awardTitleSnapshot: string | null;
    status: CertificateStatus;
    issuedById: string | null;
    issuedAt: Date;
    revokedAt: Date | null;
    revokedById: string | null;
    revokedReason: string | null;
    recipient: {
      fullName: string;
      userProfile: { username: string | null } | null;
    };
  }): AdminCertificateResponse {
    return {
      id: row.id,
      verificationCode: row.verificationCode,
      competitionId: row.competitionId,
      resultId: row.resultId,
      recipientUserId: row.recipientUserId,
      recipientFullName: row.recipientNameSnapshot,
      recipientUsername: row.recipient.userProfile?.username ?? null,
      participantType: row.participantType,
      teamId: row.teamId,
      teamName: row.teamNameSnapshot,
      competitionTitle: row.competitionTitleSnapshot,
      competitionSlug: row.competitionSlugSnapshot,
      rank: row.rankSnapshot,
      awardTitle: row.awardTitleSnapshot,
      status: row.status,
      issuedById: row.issuedById,
      issuedAt: row.issuedAt.toISOString(),
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      revokedById: row.revokedById,
      revokedReason: row.revokedReason,
    };
  }

  private generateVerificationCode(): string {
    return `TH-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  }

  private validateId(rawId: string, label: string): string {
    const trimmed = rawId.trim();
    if (!ID_FORMAT_REGEX.test(trimmed)) {
      throw new BadRequestException(`Invalid ${label} identifier.`);
    }
    return trimmed;
  }

  private assertCanManageCompetition(
    authUser: SessionAuthenticatedUser,
    competitionCreatedById: string,
  ): void {
    const hasGlobalManage = authUser.permissions.includes('competition:manage_all');
    if (competitionCreatedById !== authUser.id && !hasGlobalManage) {
      throw new ForbiddenException('You do not have permission to manage this competition.');
    }
  }
}
