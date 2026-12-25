import { apiFetch } from '@/lib/api-client';

export type CompetitionStatus = 'DRAFT' | 'PUBLISHED' | 'COMPLETED' | 'CANCELLED' | 'ARCHIVED';
export type CompetitionParticipationMode = 'INDIVIDUAL' | 'TEAM' | 'BOTH';

export type ResultsPublicationBlockerCode =
  | 'COMPETITION_NOT_PUBLISHED'
  | 'COMPETITION_ALREADY_COMPLETED'
  | 'JUDGING_NOT_ENDED'
  | 'NO_ELIGIBLE_SUBMISSIONS'
  | 'UNFINISHED_ASSIGNMENTS'
  | 'PENDING_CONFLICTS'
  | 'INSUFFICIENT_FINALIZED_SCORES'
  | 'MISSING_LOCKED_VERSION_SCORE';

export interface ResultsPublicationBlocker {
  code: ResultsPublicationBlockerCode;
  message: string;
  submissionId?: string;
}

export interface RankedResultSummary {
  submissionId: string;
  registrationId: string;
  lockedVersionId: string;
  rank: number;
  aggregatedScore: string;
  judgeCount: number;
  awardTitle: string | null;
}

export interface AdminResultsPreviewResponse {
  competitionId: string;
  status: CompetitionStatus;
  judgingEnd: string;
  canPublish: boolean;
  blockers: ResultsPublicationBlocker[];
  results: RankedResultSummary[];
}

export interface AdminResultsPublishResponse {
  competitionId: string;
  status: CompetitionStatus;
  publishedAt: string;
  resultCount: number;
  results: RankedResultSummary[];
}

export interface PublishResultAwardInput {
  submissionId: string;
  awardTitle: string;
}

export interface PublishCompetitionResultsInput {
  awards?: PublishResultAwardInput[];
}

export interface PublicCompetitionResultEntry {
  rank: number;
  aggregatedScore: string;
  awardTitle: string | null;
  submissionId: string;
  submissionTitle: string;
  participantType: 'INDIVIDUAL' | 'TEAM';
  participantDisplayName: string;
  participantUsername: string | null;
  publishedAt: string;
}

export interface PublicCompetitionResultsResponse {
  competition: {
    id: string;
    slug: string;
    title: string;
    participationMode: CompetitionParticipationMode;
    status: CompetitionStatus;
  };
  results: PublicCompetitionResultEntry[];
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export async function getPublicCompetitionResults(
  slug: string,
): Promise<PublicCompetitionResultsResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<PublicCompetitionResultsResponse>>(
    `/api/competitions/${encodeURIComponent(slug)}/results`,
    { method: 'GET' },
  );
  return response.data;
}

export async function previewAdminCompetitionResults(
  competitionId: string,
): Promise<AdminResultsPreviewResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<AdminResultsPreviewResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/results/preview`,
    { method: 'GET' },
  );
  return response.data;
}

export async function publishAdminCompetitionResults(
  competitionId: string,
  payload: PublishCompetitionResultsInput = {},
): Promise<AdminResultsPublishResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<AdminResultsPublishResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/results/publish`,
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}
