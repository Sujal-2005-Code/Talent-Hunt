import { apiFetch } from '@/lib/api-client';
import type { OrganizationType, OrganizationVerificationStatus } from '@/lib/organizations-api';

export type OpportunityType = 'JOB' | 'INTERNSHIP' | 'AUDITION' | 'FREELANCE';

export type OpportunityStatus = 'DRAFT' | 'OPEN' | 'PAUSED' | 'CLOSED';

export const OPPORTUNITY_TYPE_OPTIONS: ReadonlyArray<{
  value: OpportunityType;
  label: string;
}> = [
  { value: 'JOB', label: 'Job' },
  { value: 'INTERNSHIP', label: 'Internship' },
  { value: 'AUDITION', label: 'Audition' },
  { value: 'FREELANCE', label: 'Freelance' },
];

export const OPPORTUNITY_STATUS_OPTIONS: ReadonlyArray<{
  value: OpportunityStatus;
  label: string;
}> = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'OPEN', label: 'Open' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'CLOSED', label: 'Closed' },
];

export const OPPORTUNITY_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export interface RecruiterOpportunity {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationVerificationStatus: OrganizationVerificationStatus;
  createdById: string;
  createdByFullName: string;
  type: OpportunityType;
  title: string;
  description: string;
  requirements: string | null;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  location: string | null;
  isRemote: boolean;
  compensationText: string | null;
  deadlineAt: string | null;
  status: OpportunityStatus;
  publishedAt: string | null;
  closedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RecruiterOpportunitiesListResponse {
  opportunities: RecruiterOpportunity[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ListRecruiterOpportunitiesParams {
  organizationId: string;
  status?: OpportunityStatus;
  type?: OpportunityType;
  page?: number;
  limit?: number;
}

export interface CreateOpportunityPayload {
  organizationId: string;
  type: OpportunityType;
  title: string;
  description: string;
  requirements?: string;
  categoryId?: string;
  location?: string;
  isRemote?: boolean;
  compensationText?: string;
  deadlineAt?: string;
}

export interface UpdateOpportunityPayload {
  type?: OpportunityType;
  title?: string;
  description?: string;
  requirements?: string | null;
  categoryId?: string | null;
  location?: string | null;
  isRemote?: boolean;
  compensationText?: string | null;
  deadlineAt?: string | null;
  expectedVersion?: number;
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export function formatOpportunityType(type: OpportunityType): string {
  return OPPORTUNITY_TYPE_OPTIONS.find((item) => item.value === type)?.label ?? type;
}

export async function listRecruiterOpportunities(
  params: ListRecruiterOpportunitiesParams,
): Promise<RecruiterOpportunitiesListResponse> {
  const search = new URLSearchParams();
  search.set('organizationId', params.organizationId);
  if (params.status) {
    search.set('status', params.status);
  }
  if (params.type) {
    search.set('type', params.type);
  }
  if (params.page !== undefined) {
    search.set('page', String(params.page));
  }
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }

  const response = await apiFetch<ApiSuccessEnvelope<RecruiterOpportunitiesListResponse>>(
    `/api/recruiter/opportunities?${search.toString()}`,
    { method: 'GET' },
  );
  return response.data;
}

export async function getRecruiterOpportunity(
  opportunityId: string,
): Promise<{ opportunity: RecruiterOpportunity }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: RecruiterOpportunity }>>(
    `/api/recruiter/opportunities/${encodeURIComponent(opportunityId)}`,
    { method: 'GET' },
  );
  return response.data;
}

export async function createRecruiterOpportunity(
  payload: CreateOpportunityPayload,
): Promise<{ opportunity: RecruiterOpportunity }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: RecruiterOpportunity }>>(
    '/api/recruiter/opportunities',
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}

export async function updateRecruiterOpportunity(
  opportunityId: string,
  payload: UpdateOpportunityPayload,
): Promise<{ opportunity: RecruiterOpportunity }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: RecruiterOpportunity }>>(
    `/api/recruiter/opportunities/${encodeURIComponent(opportunityId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
  return response.data;
}

export async function publishRecruiterOpportunity(
  opportunityId: string,
): Promise<{ opportunity: RecruiterOpportunity }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: RecruiterOpportunity }>>(
    `/api/recruiter/opportunities/${encodeURIComponent(opportunityId)}/publish`,
    { method: 'POST' },
  );
  return response.data;
}

export async function pauseRecruiterOpportunity(
  opportunityId: string,
): Promise<{ opportunity: RecruiterOpportunity }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: RecruiterOpportunity }>>(
    `/api/recruiter/opportunities/${encodeURIComponent(opportunityId)}/pause`,
    { method: 'POST' },
  );
  return response.data;
}

export async function closeRecruiterOpportunity(
  opportunityId: string,
): Promise<{ opportunity: RecruiterOpportunity }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: RecruiterOpportunity }>>(
    `/api/recruiter/opportunities/${encodeURIComponent(opportunityId)}/close`,
    { method: 'POST' },
  );
  return response.data;
}

export interface PublicOpportunityOrganization {
  name: string;
  slug: string;
  organizationType: OrganizationType;
  logoUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  isVerified: boolean;
}

export interface PublicOpportunityItem {
  id: string;
  type: OpportunityType;
  title: string;
  description: string;
  requirements: string | null;
  category: {
    slug: string;
    name: string;
  } | null;
  location: string | null;
  isRemote: boolean;
  compensationText: string | null;
  deadlineAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  organization: PublicOpportunityOrganization;
}

export interface PublicOpportunitiesListResponse {
  opportunities: PublicOpportunityItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ListPublicOpportunitiesParams {
  type?: OpportunityType;
  category?: string;
  remote?: boolean;
  q?: string;
  page?: number;
  limit?: number;
}

export async function listPublicOpportunities(
  params?: ListPublicOpportunitiesParams,
  signal?: AbortSignal,
): Promise<PublicOpportunitiesListResponse> {
  const search = new URLSearchParams();
  if (params?.type) {
    search.set('type', params.type);
  }
  if (params?.category) {
    search.set('category', params.category);
  }
  if (params?.remote !== undefined) {
    search.set('remote', String(params.remote));
  }
  const trimmedQ = params?.q?.trim();
  if (trimmedQ) {
    search.set('q', trimmedQ);
  }
  if (params?.page !== undefined) {
    search.set('page', String(params.page));
  }
  if (params?.limit !== undefined) {
    search.set('limit', String(params.limit));
  }

  const queryString = search.toString();
  const path = queryString ? `/api/opportunities?${queryString}` : '/api/opportunities';
  const response = await apiFetch<ApiSuccessEnvelope<PublicOpportunitiesListResponse>>(path, {
    method: 'GET',
    signal,
  });
  return response.data;
}

export async function getPublicOpportunity(
  opportunityId: string,
  signal?: AbortSignal,
): Promise<{ opportunity: PublicOpportunityItem }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ opportunity: PublicOpportunityItem }>>(
    `/api/opportunities/${encodeURIComponent(opportunityId)}`,
    {
      method: 'GET',
      signal,
    },
  );
  return response.data;
}

export type OpportunityApplicationStatus =
  'SUBMITTED' | 'REVIEWING' | 'SHORTLISTED' | 'ACCEPTED' | 'REJECTED';

export interface CreatorApplicationPortfolioItem {
  id: string;
  title: string;
  resourceType: 'IMAGE' | 'VIDEO';
  mediaUrl: string;
  thumbnailUrl: string | null;
}

export interface CreatorOpportunityApplicationItem {
  id: string;
  opportunityId: string;
  status: OpportunityApplicationStatus;
  coverNote: string;
  portfolioItems: CreatorApplicationPortfolioItem[];
  createdAt: string;
  updatedAt: string;
  opportunity: {
    id: string;
    type: OpportunityType;
    title: string;
    status: OpportunityStatus;
    location: string | null;
    isRemote: boolean;
    deadlineAt: string | null;
    organization: PublicOpportunityOrganization;
  };
}

export interface CreatorApplicationsListResponse {
  applications: CreatorOpportunityApplicationItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateOpportunityApplicationPayload {
  coverNote: string;
  portfolioItemIds?: string[];
}

export async function applyToOpportunity(
  opportunityId: string,
  payload: CreateOpportunityApplicationPayload,
): Promise<{ application: CreatorOpportunityApplicationItem }> {
  const response = await apiFetch<
    ApiSuccessEnvelope<{ application: CreatorOpportunityApplicationItem }>
  >(`/api/opportunities/${encodeURIComponent(opportunityId)}/apply`, {
    method: 'POST',
    body: payload,
  });
  return response.data;
}

export async function getMyOpportunityApplication(
  opportunityId: string,
  signal?: AbortSignal,
): Promise<{ application: CreatorOpportunityApplicationItem | null }> {
  const response = await apiFetch<
    ApiSuccessEnvelope<{ application: CreatorOpportunityApplicationItem | null }>
  >(`/api/opportunities/${encodeURIComponent(opportunityId)}/my-application`, {
    method: 'GET',
    signal,
  });
  return response.data;
}

export async function listMyApplications(
  params?: { page?: number; limit?: number },
  signal?: AbortSignal,
): Promise<CreatorApplicationsListResponse> {
  const search = new URLSearchParams();
  if (params?.page !== undefined) {
    search.set('page', String(params.page));
  }
  if (params?.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  const qs = search.toString();
  const path = qs ? `/api/applications/me?${qs}` : '/api/applications/me';
  const response = await apiFetch<ApiSuccessEnvelope<CreatorApplicationsListResponse>>(path, {
    method: 'GET',
    signal,
  });
  return response.data;
}
