import { apiFetch } from '@/lib/api-client';
import type {
  CompetitionParticipationMode,
  CompetitionStatus,
} from '@/lib/competitions-results-api';
import type { SubmissionDraftResponse } from '@/lib/competitions-submissions-api';

export interface AdminCompetitionSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: CompetitionStatus;
  participationMode: CompetitionParticipationMode;
  minTeamSize: number;
  maxTeamSize: number;
  maxParticipants: number | null;
  registrationStart: string;
  registrationEnd: string;
  competitionStart: string;
  submissionEnd: string;
  competitionEnd: string;
  judgingStart: string;
  judgingEnd: string;
  publishedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
}

export interface AdminCompetitionsListResponse {
  competitions: AdminCompetitionSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ListAdminCompetitionsParams {
  page?: number;
  limit?: number;
  status?: CompetitionStatus;
  category?: string;
  search?: string;
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export type AdminSubmissionStatus = 'DRAFT' | 'SUBMITTED' | 'LOCKED' | 'DISQUALIFIED';

export interface AdminCompetitionSubmissionListItem {
  id: string;
  title: string;
  status: AdminSubmissionStatus;
  currentVersion: number;
  submittedAt: string | null;
  reopenUntil: string | null;
  registration: {
    id: string;
    registrationType: 'INDIVIDUAL' | 'TEAM';
    status: 'REGISTERED' | 'WITHDRAWN' | 'DISQUALIFIED';
    participant: {
      userId: string;
      username: string | null;
      displayName: string;
    } | null;
    team: {
      id: string;
      name: string;
      status: string;
    } | null;
  };
}

export interface AdminCompetitionSubmissionsListResponse {
  competition: {
    id: string;
    status: CompetitionStatus;
    judgingStart: string;
  };
  submissions: AdminCompetitionSubmissionListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ListAdminSubmissionsParams {
  status?: AdminSubmissionStatus;
  page?: number;
  limit?: number;
}

export interface LockCompetitionSubmissionsResponse {
  competitionId: string;
  lockedCount: number;
  skippedAlreadyLockedCount: number;
  unsubmittedDraftCount: number;
  excludedCount: number;
  lockedAt: string;
}

export interface ReopenSubmissionInput {
  reason: string;
  reopenUntil: string;
}

export interface ReopenSubmissionResponse {
  submission: SubmissionDraftResponse;
}

export async function reopenAdminCompetitionSubmission(
  competitionId: string,
  submissionId: string,
  input: ReopenSubmissionInput,
): Promise<ReopenSubmissionResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<ReopenSubmissionResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/reopen`,
    {
      method: 'POST',
      body: input,
    },
  );
  return response.data;
}

export async function lockAdminCompetitionSubmissions(
  competitionId: string,
): Promise<LockCompetitionSubmissionsResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<LockCompetitionSubmissionsResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/lock`,
    {
      method: 'POST',
    },
  );
  return response.data;
}

export interface EvaluationCriterionItem {
  id: string;
  competitionId: string;
  name: string;
  description: string | null;
  maxScore: number;
  weightBps: number;
  sortOrder: number;
  isRequired: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitionRubricListResponse {
  competitionId: string;
  criteria: EvaluationCriterionItem[];
  totalActiveWeightBps: number;
  isFrozen: boolean;
}

export interface CompetitionRubricMutationResponse {
  criterion: EvaluationCriterionItem;
  totalActiveWeightBps: number;
}

export interface CreateEvaluationCriterionInput {
  name: string;
  description?: string | null;
  maxScore: number;
  weightBps: number;
  sortOrder?: number;
  isRequired?: boolean;
}

export interface UpdateEvaluationCriterionInput {
  name?: string;
  description?: string | null;
  maxScore?: number;
  weightBps?: number;
  sortOrder?: number;
  isRequired?: boolean;
}

export type CompetitionJudgeStatus = 'ACTIVE' | 'REMOVED';

export interface CompetitionJudgeItem {
  id: string;
  competitionId: string;
  userId: string;
  fullName: string;
  email: string;
  status: CompetitionJudgeStatus;
  assignedById: string | null;
  removedAt: string | null;
  removedById: string | null;
  removedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EligibleJudgeCandidate {
  userId: string;
  fullName: string;
  email: string;
  username: string | null;
}

export interface ListEligibleJudgesResponse {
  judges: EligibleJudgeCandidate[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ListEligibleJudgesParams {
  search?: string;
  page?: number;
  limit?: number;
}

export async function getAdminCompetitionById(
  competitionId: string,
): Promise<AdminCompetitionSummary> {
  const response = await apiFetch<ApiSuccessEnvelope<{ competition: AdminCompetitionSummary }>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data.competition;
}

export async function listAdminCompetitionJudges(
  competitionId: string,
): Promise<{ judges: CompetitionJudgeItem[] }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ judges: CompetitionJudgeItem[] }>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/judges`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function listEligibleAdminJudges(
  competitionId: string,
  params?: ListEligibleJudgesParams,
): Promise<ListEligibleJudgesResponse> {
  const searchParams = new URLSearchParams();
  if (params?.search !== undefined && params.search.trim().length > 0) {
    searchParams.set('search', params.search.trim());
  }
  if (params?.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params?.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }

  const query = searchParams.toString();
  const basePath = `/api/admin/competitions/${encodeURIComponent(competitionId)}/judges/eligible`;
  const path = query.length > 0 ? `${basePath}?${query}` : basePath;
  const response = await apiFetch<ApiSuccessEnvelope<ListEligibleJudgesResponse>>(path, {
    method: 'GET',
    cache: 'no-store',
  });
  return response.data;
}

export async function addAdminCompetitionJudge(
  competitionId: string,
  userId: string,
): Promise<{ judge: CompetitionJudgeItem }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ judge: CompetitionJudgeItem }>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/judges`,
    {
      method: 'POST',
      body: { userId },
    },
  );
  return response.data;
}

export async function removeAdminCompetitionJudge(
  competitionId: string,
  judgeUserId: string,
  reason?: string,
): Promise<{ judge: CompetitionJudgeItem }> {
  const trimmedReason = reason?.trim();
  const response = await apiFetch<ApiSuccessEnvelope<{ judge: CompetitionJudgeItem }>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/judges/${encodeURIComponent(judgeUserId)}`,
    {
      method: 'DELETE',
      ...(trimmedReason ? { body: { reason: trimmedReason } } : {}),
    },
  );
  return response.data;
}

export type SubmissionJudgeAssignmentStatus =
  'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'RECUSED' | 'REMOVED';

export interface AdminSubmissionJudgeAssignmentItem {
  id: string;
  competitionId: string;
  submissionId: string;
  competitionJudgeId: string;
  judgeUserId: string;
  judgeFullName: string;
  judgeEmail: string;
  status: SubmissionJudgeAssignmentStatus;
  assignedById: string | null;
  removedAt: string | null;
  removedById: string | null;
  removedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListSubmissionJudgeAssignmentsResponse {
  submissionId: string;
  assignments: AdminSubmissionJudgeAssignmentItem[];
  activeJudgeCount: number;
  minimumRequiredJudges: number;
  meetsMinimumJudges: boolean;
}

export interface SubmissionJudgeAssignmentResponse {
  id: string;
  competitionId: string;
  submissionId: string;
  competitionJudgeId: string;
  judgeUserId: string;
  status: SubmissionJudgeAssignmentStatus;
  assignedById: string | null;
  removedAt: string | null;
  removedById: string | null;
  removedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmissionAssignmentMutationResponse {
  assignment: SubmissionJudgeAssignmentResponse;
  replacementAssignment?: SubmissionJudgeAssignmentResponse;
  activeJudgeCount: number;
  minimumRequiredJudges: number;
  meetsMinimumJudges: boolean;
}

export interface RemoveSubmissionJudgeInput {
  reason?: string;
  replacementJudgeUserId?: string;
}

export async function listAdminSubmissionJudgeAssignments(
  competitionId: string,
  submissionId: string,
): Promise<ListSubmissionJudgeAssignmentsResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<ListSubmissionJudgeAssignmentsResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/judges`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function assignAdminSubmissionJudge(
  competitionId: string,
  submissionId: string,
  judgeUserId: string,
): Promise<SubmissionAssignmentMutationResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<SubmissionAssignmentMutationResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/judges`,
    {
      method: 'POST',
      body: { judgeUserId },
    },
  );
  return response.data;
}

export async function removeAdminSubmissionJudge(
  competitionId: string,
  submissionId: string,
  judgeUserId: string,
  input?: RemoveSubmissionJudgeInput,
): Promise<SubmissionAssignmentMutationResponse> {
  const trimmedReason = input?.reason?.trim();
  const trimmedReplacement = input?.replacementJudgeUserId?.trim();
  const body: RemoveSubmissionJudgeInput = {
    ...(trimmedReason ? { reason: trimmedReason } : {}),
    ...(trimmedReplacement ? { replacementJudgeUserId: trimmedReplacement } : {}),
  };

  const response = await apiFetch<ApiSuccessEnvelope<SubmissionAssignmentMutationResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/judges/${encodeURIComponent(judgeUserId)}`,
    {
      method: 'DELETE',
      ...(Object.keys(body).length > 0 ? { body } : {}),
    },
  );
  return response.data;
}

export type AdminJudgeConflictStatus = 'PENDING_REVIEW' | 'CONFIRMED_CONFLICT' | 'CLEARED';
export type AdminConflictResolutionDecision = 'CONFIRMED_CONFLICT' | 'CLEARED';

export interface AdminJudgeConflictDeclaration {
  id: string;
  competitionId: string;
  submissionId: string;
  assignmentId: string;
  judgeId: string;
  judgeUserId: string;
  reason: string;
  status: AdminJudgeConflictStatus;
  reviewedById: string | null;
  resolutionNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResolveAdminJudgeConflictInput {
  decision: AdminConflictResolutionDecision;
  resolutionNote: string;
}

export interface ResolveAdminJudgeConflictResponse {
  conflict: AdminJudgeConflictDeclaration;
  assignmentStatus: SubmissionJudgeAssignmentStatus;
  accessRestored: boolean;
}

export async function listAdminCompetitionConflicts(
  competitionId: string,
): Promise<{ conflicts: AdminJudgeConflictDeclaration[] }> {
  const response = await apiFetch<
    ApiSuccessEnvelope<{ conflicts: AdminJudgeConflictDeclaration[] }>
  >(`/api/admin/competitions/${encodeURIComponent(competitionId)}/judging/conflicts`, {
    method: 'GET',
    cache: 'no-store',
  });
  return response.data;
}

export async function resolveAdminCompetitionConflict(
  competitionId: string,
  conflictId: string,
  input: ResolveAdminJudgeConflictInput,
): Promise<ResolveAdminJudgeConflictResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<ResolveAdminJudgeConflictResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/judging/conflicts/${encodeURIComponent(conflictId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );
  return response.data;
}

export type SubmissionScoreRevisionType = 'JUDGE_FINALIZATION' | 'ADMIN_CORRECTION';
export type SubmissionScoreRevisionStatus = 'FINALIZED' | 'SUPERSEDED';

export interface AdminScoreRevisionSummary {
  id: string;
  revisionNumber: number;
  revisionType: SubmissionScoreRevisionType;
  status: SubmissionScoreRevisionStatus;
  previousRevisionId: string | null;
  weightedScore: string;
  overallComment: string | null;
  correctionReason: string | null;
  createdAt: string;
}

export interface CorrectedCriterionScoreItem {
  id: string;
  criterionId: string;
  criterionName: string;
  criterionMaxScore: number;
  criterionWeightBps: number;
  rawScore: string;
  comment: string | null;
}

export interface AdminSubmissionFinalizedScoreItem {
  submissionScoreId: string;
  assignmentId: string;
  assignmentStatus: SubmissionJudgeAssignmentStatus;
  judgeLabel: string;
  currentRevision: AdminScoreRevisionSummary;
  criterionScores: CorrectedCriterionScoreItem[];
}

export interface ListAdminSubmissionScoresResponse {
  competitionId: string;
  submissionId: string;
  competitionStatus: CompetitionStatus;
  judgingStart: string;
  submissionStatus: AdminSubmissionStatus;
  scores: AdminSubmissionFinalizedScoreItem[];
}

export interface CorrectSubmissionCriterionItemInput {
  criterionId: string;
  rawScore: string;
  comment?: string | null;
}

export interface CorrectSubmissionScoreInput {
  expectedRevisionNumber: number;
  reason: string;
  overallComment?: string | null;
  items?: CorrectSubmissionCriterionItemInput[];
}

export interface ScoreRevisionSummaryContract extends AdminScoreRevisionSummary {
  createdById: string | null;
}

export interface CorrectSubmissionScoreResponse {
  competitionId: string;
  submissionId: string;
  submissionScoreId: string;
  previousRevision: ScoreRevisionSummaryContract;
  currentRevision: ScoreRevisionSummaryContract;
  criterionScores: CorrectedCriterionScoreItem[];
}

export async function listAdminSubmissionFinalizedScores(
  competitionId: string,
  submissionId: string,
): Promise<ListAdminSubmissionScoresResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<ListAdminSubmissionScoresResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/scores`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function correctAdminSubmissionScore(
  competitionId: string,
  submissionId: string,
  submissionScoreId: string,
  input: CorrectSubmissionScoreInput,
): Promise<CorrectSubmissionScoreResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<CorrectSubmissionScoreResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/scores/${encodeURIComponent(submissionScoreId)}/corrections`,
    {
      method: 'POST',
      body: input,
    },
  );
  return response.data;
}

export async function listAdminCompetitionCriteria(
  competitionId: string,
): Promise<CompetitionRubricListResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<CompetitionRubricListResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/criteria`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function createAdminCompetitionCriterion(
  competitionId: string,
  input: CreateEvaluationCriterionInput,
): Promise<CompetitionRubricMutationResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<CompetitionRubricMutationResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/criteria`,
    {
      method: 'POST',
      body: input,
    },
  );
  return response.data;
}

export async function updateAdminCompetitionCriterion(
  competitionId: string,
  criterionId: string,
  input: UpdateEvaluationCriterionInput,
): Promise<CompetitionRubricMutationResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<CompetitionRubricMutationResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/criteria/${encodeURIComponent(criterionId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );
  return response.data;
}

export async function deactivateAdminCompetitionCriterion(
  competitionId: string,
  criterionId: string,
): Promise<CompetitionRubricMutationResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<CompetitionRubricMutationResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/criteria/${encodeURIComponent(criterionId)}`,
    {
      method: 'DELETE',
    },
  );
  return response.data;
}

export async function listAdminCompetitionSubmissions(
  competitionId: string,
  params?: ListAdminSubmissionsParams,
): Promise<AdminCompetitionSubmissionsListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.status !== undefined) {
    searchParams.set('status', params.status);
  }
  if (params?.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params?.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }

  const query = searchParams.toString();
  const basePath = `/api/admin/competitions/${encodeURIComponent(competitionId)}/submissions`;
  const path = query.length > 0 ? `${basePath}?${query}` : basePath;
  const response = await apiFetch<ApiSuccessEnvelope<AdminCompetitionSubmissionsListResponse>>(
    path,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function listAdminCompetitions(
  params?: ListAdminCompetitionsParams,
): Promise<AdminCompetitionsListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params?.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  if (params?.status !== undefined) {
    searchParams.set('status', params.status);
  }
  if (params?.category !== undefined && params.category.trim().length > 0) {
    searchParams.set('category', params.category.trim());
  }
  if (params?.search !== undefined && params.search.trim().length > 0) {
    searchParams.set('search', params.search.trim());
  }

  const query = searchParams.toString();
  const path = query.length > 0 ? `/api/admin/competitions?${query}` : '/api/admin/competitions';
  const response = await apiFetch<ApiSuccessEnvelope<AdminCompetitionsListResponse>>(path, {
    method: 'GET',
    cache: 'no-store',
  });
  return response.data;
}

export type CertificateIssuanceScope = 'AWARDED' | 'TOP_3' | 'ALL_RANKED';
export type CertificateStatus = 'ISSUED' | 'REVOKED';

export interface AdminCertificateItem {
  id: string;
  verificationCode: string;
  competitionId: string;
  resultId: string;
  recipientUserId: string;
  recipientFullName: string;
  recipientUsername: string | null;
  participantType: 'INDIVIDUAL' | 'TEAM';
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

export interface ListAdminCertificatesResponse {
  competitionId: string;
  competitionTitle: string;
  competitionStatus: CompetitionStatus;
  certificates: AdminCertificateItem[];
}

export interface IssueCertificatesResponse {
  competitionId: string;
  scope: CertificateIssuanceScope;
  issuedCount: number;
  alreadyIssuedCount: number;
  skippedCount: number;
  certificates: AdminCertificateItem[];
}

export interface RevokeCertificateResponse {
  certificate: AdminCertificateItem;
}

export async function listAdminCompetitionCertificates(
  competitionId: string,
): Promise<ListAdminCertificatesResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<ListAdminCertificatesResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/certificates`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function issueAdminCompetitionCertificates(
  competitionId: string,
  scope: CertificateIssuanceScope,
): Promise<IssueCertificatesResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<IssueCertificatesResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/certificates/issue`,
    {
      method: 'POST',
      body: { scope },
    },
  );
  return response.data;
}

export async function revokeAdminCompetitionCertificate(
  competitionId: string,
  certificateId: string,
  reason: string,
): Promise<RevokeCertificateResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<RevokeCertificateResponse>>(
    `/api/admin/competitions/${encodeURIComponent(competitionId)}/certificates/${encodeURIComponent(certificateId)}/revoke`,
    {
      method: 'POST',
      body: { reason },
    },
  );
  return response.data;
}
