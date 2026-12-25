import { apiFetch } from '@/lib/api-client';

export type CompetitionSubmissionStatus = 'DRAFT' | 'SUBMITTED' | 'LOCKED' | 'DISQUALIFIED';

export interface SubmissionMediaItemResponse {
  id: string;
  mediaAssetId: string;
  sortOrder: number;
  caption: string | null;
  resourceType: 'IMAGE' | 'VIDEO';
  category: string;
  secureUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface SubmissionDraftResponse {
  id: string;
  competitionId: string;
  registrationId: string;
  status: CompetitionSubmissionStatus;
  title: string;
  summary: string;
  description: string | null;
  externalLinks: string[];
  currentVersion: number;
  reopenUntil: string | null;
  submittedAt: string | null;
  lockedAt: string | null;
  createdAt: string;
  updatedAt: string;
  media: SubmissionMediaItemResponse[];
}

export interface SubmissionVersionResponse {
  id: string;
  submissionId: string;
  versionNumber: number;
  submittedByUserId: string | null;
  title: string;
  summary: string;
  description: string | null;
  externalLinks: string[];
  mediaSnapshot: unknown[];
  submittedAt: string;
}

export interface CreateSubmissionDraftInput {
  title: string;
  summary: string;
  description?: string | null;
  externalLinks?: string[];
}

export interface UpdateSubmissionDraftInput {
  title?: string;
  summary?: string;
  description?: string | null;
  externalLinks?: string[];
}

export interface AttachSubmissionMediaItemInput {
  mediaAssetId: string;
  caption?: string | null;
}

export interface AttachSubmissionMediaInput {
  items: AttachSubmissionMediaItemInput[];
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export async function getMySubmission(slug: string): Promise<SubmissionDraftResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ submission: SubmissionDraftResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/submission`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data.submission;
}

export async function createSubmissionDraft(
  slug: string,
  input: CreateSubmissionDraftInput,
): Promise<SubmissionDraftResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ submission: SubmissionDraftResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/submission/draft`,
    {
      method: 'POST',
      body: input,
    },
  );
  return response.data.submission;
}

export async function updateSubmissionDraft(
  slug: string,
  input: UpdateSubmissionDraftInput,
): Promise<SubmissionDraftResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ submission: SubmissionDraftResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/submission/draft`,
    {
      method: 'PATCH',
      body: input,
    },
  );
  return response.data.submission;
}

export async function submitSubmissionDraft(slug: string): Promise<{
  submission: SubmissionDraftResponse;
  version: SubmissionVersionResponse;
}> {
  const response = await apiFetch<
    ApiSuccessEnvelope<{
      submission: SubmissionDraftResponse;
      version: SubmissionVersionResponse;
    }>
  >(`/api/competitions/${encodeURIComponent(slug)}/submission/submit`, {
    method: 'POST',
    body: {},
  });
  return response.data;
}

export async function attachSubmissionMedia(
  slug: string,
  input: AttachSubmissionMediaInput,
): Promise<SubmissionDraftResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ submission: SubmissionDraftResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/submission/media`,
    {
      method: 'POST',
      body: input,
    },
  );
  return response.data.submission;
}

export async function detachSubmissionMedia(
  slug: string,
  submissionMediaId: string,
): Promise<SubmissionDraftResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ submission: SubmissionDraftResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/submission/media/${encodeURIComponent(submissionMediaId)}`,
    {
      method: 'DELETE',
    },
  );
  return response.data.submission;
}
