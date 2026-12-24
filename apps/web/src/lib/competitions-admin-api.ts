import { apiFetch } from '@/lib/api-client';
import type {
  CompetitionParticipationMode,
  CompetitionStatus,
} from '@/lib/competitions-results-api';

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
