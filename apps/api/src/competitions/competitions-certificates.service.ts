import * as crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CertificateIssuanceScope,
  IssueCompetitionCertificatesDto,
} from './dto/issue-competition-certificates.dto';
import type { RevokeCompetitionCertificateDto } from './dto/revoke-competition-certificate.dto';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VERIFICATION_CODE_REGEX = /^TH-[A-F0-9]{12}$/;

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
  constructor(private readonly prisma: PrismaService) {}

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

      for (const candidate of candidates) {
        const key = `${candidate.resultId}::${candidate.recipientUserId}`;
        if (existingKeys.has(key)) {
          alreadyIssuedCount += 1;
          continue;
        }
        existingKeys.add(key);
        toCreate.push({
          verificationCode: this.generateVerificationCode(),
          competitionId: competition.id,
          resultId: candidate.resultId,
          recipientUserId: candidate.recipientUserId,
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
      recipientFullName: row.recipient.fullName,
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
