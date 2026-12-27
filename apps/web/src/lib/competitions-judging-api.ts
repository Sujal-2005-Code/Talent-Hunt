import { apiFetch } from '@/lib/api-client';

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export type SubmissionJudgeAssignmentStatus =
  'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'RECUSED' | 'REMOVED';

export type JudgeConflictDeclarationStatus = 'PENDING_REVIEW' | 'CONFIRMED_CONFLICT' | 'DISMISSED';

export interface JudgeCompetitionSummary {
  id: string;
  slug: string;
  title: string;
  judgingStart: string;
  judgingEnd: string;
}

export interface JudgeActiveCriterion {
  id: string;
  name: string;
  description: string | null;
  maxScore: number;
  weightBps: number;
  sortOrder: number;
  isRequired: boolean;
}

export interface JudgeLockedMediaItem {
  mediaAssetId: string;
  sortOrder: number;
  resourceType: string;
  category: string;
  secureUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface JudgeLockedVersion {
  id: string;
  versionNumber: number;
  title: string;
  summary: string;
  description: string | null;
  externalLinks: unknown[];
  media: JudgeLockedMediaItem[];
  submittedAt: string;
}

export interface JudgeScoreItem {
  criterionId: string;
  rawScore: number;
  comment: string | null;
}

export interface JudgeOwnScore {
  id: string;
  status: 'NONE' | 'DRAFT' | 'FINALIZED';
  hasDraft: boolean;
  isFinalized: boolean;
  weightedScore: string | null;
  revisionNumber: number | null;
  finalizedAt: string | null;
  overallComment: string | null;
  items: JudgeScoreItem[];
  updatedAt: string;
}

export interface JudgeFinalizedRevision {
  id: string;
  submissionScoreId: string;
  revisionNumber: number;
  revisionType: string;
  status: string;
  weightedScore: string;
  overallComment: string | null;
  createdAt: string;
}

export interface JudgeAssignedSubmission {
  submissionId: string;
  assignmentId: string;
  assignmentStatus: SubmissionJudgeAssignmentStatus;
  lockedVersion: JudgeLockedVersion;
  scoreStatus: 'NONE' | 'DRAFT' | 'FINALIZED';
  hasDraft: boolean;
  isFinalized: boolean;
  score: JudgeOwnScore | null;
}

export interface JudgeAssignedSubmissionsListResponse {
  competition: JudgeCompetitionSummary;
  criteria: JudgeActiveCriterion[];
  submissions: JudgeAssignedSubmission[];
}

export interface JudgeAssignedSubmissionDetailResponse {
  competition: JudgeCompetitionSummary;
  criteria: JudgeActiveCriterion[];
  submission: JudgeAssignedSubmission;
}

export interface JudgeFinalizeScoreResponse extends JudgeAssignedSubmissionDetailResponse {
  finalizedRevision: JudgeFinalizedRevision;
}

export interface JudgeConflictDeclaration {
  id: string;
  competitionId: string;
  submissionId: string;
  assignmentId: string;
  judgeId: string;
  judgeUserId: string;
  reason: string;
  status: JudgeConflictDeclarationStatus;
  reviewedById: string | null;
  resolutionNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertJudgeScoreDraftItemInput {
  criterionId: string;
  rawScore: number;
  comment?: string | null;
}

export interface UpsertJudgeScoreDraftInput {
  items?: UpsertJudgeScoreDraftItemInput[];
  overallComment?: string | null;
}

export interface DeclareJudgeConflictInput {
  submissionId: string;
  reason: string;
}

export async function listJudgeAssignedSubmissions(
  slug: string,
): Promise<JudgeAssignedSubmissionsListResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<JudgeAssignedSubmissionsListResponse>>(
    `/api/competitions/${encodeURIComponent(slug)}/judging/submissions`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function getJudgeAssignedSubmission(
  slug: string,
  submissionId: string,
): Promise<JudgeAssignedSubmissionDetailResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<JudgeAssignedSubmissionDetailResponse>>(
    `/api/competitions/${encodeURIComponent(slug)}/judging/submissions/${encodeURIComponent(submissionId)}`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function upsertJudgeScoreDraft(
  slug: string,
  submissionId: string,
  input: UpsertJudgeScoreDraftInput,
): Promise<JudgeAssignedSubmissionDetailResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<JudgeAssignedSubmissionDetailResponse>>(
    `/api/competitions/${encodeURIComponent(slug)}/judging/submissions/${encodeURIComponent(submissionId)}/score`,
    {
      method: 'PUT',
      body: input,
    },
  );
  return response.data;
}

export async function finalizeJudgeScore(
  slug: string,
  submissionId: string,
): Promise<JudgeFinalizeScoreResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<JudgeFinalizeScoreResponse>>(
    `/api/competitions/${encodeURIComponent(slug)}/judging/submissions/${encodeURIComponent(submissionId)}/score/finalize`,
    {
      method: 'POST',
    },
  );
  return response.data;
}

export async function listJudgeMyConflicts(
  slug: string,
): Promise<{ conflicts: JudgeConflictDeclaration[] }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ conflicts: JudgeConflictDeclaration[] }>>(
    `/api/competitions/${encodeURIComponent(slug)}/judging/conflicts`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function declareJudgeConflict(
  slug: string,
  input: DeclareJudgeConflictInput,
): Promise<{ conflict: JudgeConflictDeclaration }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ conflict: JudgeConflictDeclaration }>>(
    `/api/competitions/${encodeURIComponent(slug)}/judging/conflicts`,
    {
      method: 'POST',
      body: input,
    },
  );
  return response.data;
}
