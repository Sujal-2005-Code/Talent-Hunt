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
