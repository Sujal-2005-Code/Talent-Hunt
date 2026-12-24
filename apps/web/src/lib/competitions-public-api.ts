import { apiFetch } from '@/lib/api-client';
import type {
  CompetitionParticipationMode,
  CompetitionStatus,
} from '@/lib/competitions-results-api';

export interface PublicCompetitionSummary {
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
  phase: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  bannerMedia: {
    id: string;
    secureUrl: string | null;
    thumbnailUrl: string | null;
    width: number | null;
    height: number | null;
  } | null;
  eligibleSkills: Array<{
    id: string;
    slug: string;
    name: string;
  }>;
}

export interface PublicCompetitionDetails extends PublicCompetitionSummary {
  rules: string;
}

export interface PublicCompetitionsListResponse {
  competitions: PublicCompetitionSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export async function listPublicCompetitions(params?: {
  page?: number;
  limit?: number;
}): Promise<PublicCompetitionsListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params?.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  const query = searchParams.toString();
  const path = query.length > 0 ? `/api/competitions?${query}` : '/api/competitions';
  const response = await apiFetch<ApiSuccessEnvelope<PublicCompetitionsListResponse>>(path, {
    method: 'GET',
  });
  return response.data;
}

export async function getPublicCompetitionBySlug(slug: string): Promise<PublicCompetitionDetails> {
  const response = await apiFetch<ApiSuccessEnvelope<{ competition: PublicCompetitionDetails }>>(
    `/api/competitions/${encodeURIComponent(slug)}`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data.competition;
}
