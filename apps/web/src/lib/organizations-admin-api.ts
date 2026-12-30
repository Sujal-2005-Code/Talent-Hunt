import { apiFetch } from '@/lib/api-client';
import type { OrganizationType, OrganizationVerificationStatus } from '@/lib/organizations-api';

export type OrganizationVerificationAuditAction =
  'SUBMITTED' | 'RESUBMITTED' | 'APPROVED' | 'REJECTED';

export interface AdminOrganizationSummary {
  id: string;
  slug: string;
  name: string;
  organizationType: OrganizationType;
  websiteUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  ownerId: string;
  ownerFullName: string;
  createdAt: string;
}

export interface AdminOrganizationsListResponse {
  organizations: AdminOrganizationSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminOrganizationAuditItem {
  id: string;
  action: OrganizationVerificationAuditAction;
  previousStatus: OrganizationVerificationStatus;
  newStatus: OrganizationVerificationStatus;
  actorUserId: string;
  actorFullName: string;
  reason: string | null;
  evidenceReference: string | null;
  createdAt: string;
}

export interface AdminOrganizationDetail {
  id: string;
  slug: string;
  name: string;
  organizationType: OrganizationType;
  description: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verificationContactEmail: string | null;
  verificationEvidenceUrl: string | null;
  verificationSummary: string | null;
  verificationSubmittedAt: string | null;
  verificationSubmittedById: string | null;
  verifiedAt: string | null;
  verifiedById: string | null;
  rejectionReason: string | null;
  ownerId: string;
  ownerFullName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrganizationDetailResponse {
  organization: AdminOrganizationDetail;
  audits: AdminOrganizationAuditItem[];
}

export interface ListAdminOrganizationsParams {
  status?: OrganizationVerificationStatus;
  page?: number;
  limit?: number;
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export async function listAdminOrganizations(
  params: ListAdminOrganizationsParams = {},
): Promise<AdminOrganizationsListResponse> {
  const search = new URLSearchParams();
  if (params.status) {
    search.set('status', params.status);
  }
  if (params.page !== undefined) {
    search.set('page', String(params.page));
  }
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  const query = search.toString();
  const path = query ? `/api/admin/organizations?${query}` : '/api/admin/organizations';

  const response = await apiFetch<ApiSuccessEnvelope<AdminOrganizationsListResponse>>(path, {
    method: 'GET',
  });
  return response.data;
}

export async function getAdminOrganizationDetail(
  organizationId: string,
): Promise<AdminOrganizationDetailResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<AdminOrganizationDetailResponse>>(
    `/api/admin/organizations/${encodeURIComponent(organizationId)}`,
    { method: 'GET' },
  );
  return response.data;
}

export async function approveAdminOrganizationVerification(
  organizationId: string,
  payload: { note?: string } = {},
): Promise<AdminOrganizationDetailResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<AdminOrganizationDetailResponse>>(
    `/api/admin/organizations/${encodeURIComponent(organizationId)}/verification/approve`,
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}

export async function rejectAdminOrganizationVerification(
  organizationId: string,
  payload: { reason: string },
): Promise<AdminOrganizationDetailResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<AdminOrganizationDetailResponse>>(
    `/api/admin/organizations/${encodeURIComponent(organizationId)}/verification/reject`,
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}
