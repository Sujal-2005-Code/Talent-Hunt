import { apiFetch } from '@/lib/api-client';

export type OrganizationType =
  | 'STUDIO_OR_AGENCY'
  | 'BRAND_OR_COMPANY'
  | 'EDUCATIONAL_INSTITUTION'
  | 'EVENT_OR_COMPETITION_HOST'
  | 'INDEPENDENT_RECRUITER'
  | 'OTHER';

export type OrganizationVerificationStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';

export type OrganizationMemberRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export type AssignableOrganizationMemberRole = 'ADMIN' | 'MEMBER';

export const ORGANIZATION_TYPE_OPTIONS: ReadonlyArray<{
  value: OrganizationType;
  label: string;
}> = [
  { value: 'STUDIO_OR_AGENCY', label: 'Studio or Agency' },
  { value: 'BRAND_OR_COMPANY', label: 'Brand or Company' },
  { value: 'EDUCATIONAL_INSTITUTION', label: 'Educational Institution' },
  { value: 'EVENT_OR_COMPETITION_HOST', label: 'Event or Competition Host' },
  { value: 'INDEPENDENT_RECRUITER', label: 'Independent Recruiter' },
  { value: 'OTHER', label: 'Other' },
];

export const ORGANIZATION_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MEDIA_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
export const USER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export interface MyOrganization {
  id: string;
  slug: string;
  name: string;
  organizationType: OrganizationType;
  description: string | null;
  logoMediaId: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verifiedAt: string | null;
  verificationSubmittedAt: string | null;
  rejectionReason: string | null;
  ownerId: string;
  membershipRole: OrganizationMemberRole;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMemberSummary {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  fullName: string;
}

export interface OrganizationMemberAdded {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  fullName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrganizationPayload {
  name: string;
  slug: string;
  organizationType: OrganizationType;
  description?: string;
  websiteUrl?: string;
  logoMediaId?: string;
}

export interface UpdateOrganizationPayload {
  name?: string;
  organizationType?: OrganizationType;
  description?: string | null;
  websiteUrl?: string | null;
  logoMediaId?: string | null;
}

export interface AddOrganizationMemberPayload {
  userId?: string;
  email?: string;
  role: AssignableOrganizationMemberRole;
}

export interface SubmitOrganizationVerificationPayload {
  contactEmail: string;
  evidenceUrl: string;
  summary: string;
}

export interface SubmitOrganizationVerificationResult {
  organization: MyOrganization;
}

export interface PublicOrganization {
  slug: string;
  name: string;
  organizationType: OrganizationType;
  description: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  verificationStatus: OrganizationVerificationStatus;
  verifiedAt: string | null;
  isVerified: boolean;
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export function formatOrganizationType(type: OrganizationType): string {
  return ORGANIZATION_TYPE_OPTIONS.find((item) => item.value === type)?.label ?? type;
}

export async function listMyOrganizations(): Promise<{ organizations: MyOrganization[] }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ organizations: MyOrganization[] }>>(
    '/api/organizations/me',
    { method: 'GET' },
  );
  return response.data;
}

export async function createOrganization(
  payload: CreateOrganizationPayload,
): Promise<{ organization: MyOrganization }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ organization: MyOrganization }>>(
    '/api/organizations',
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}

export async function updateOrganization(
  organizationId: string,
  payload: UpdateOrganizationPayload,
): Promise<{ organization: MyOrganization }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ organization: MyOrganization }>>(
    `/api/organizations/${encodeURIComponent(organizationId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
  return response.data;
}

export async function listOrganizationMembers(
  organizationId: string,
): Promise<{ members: OrganizationMemberSummary[] }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ members: OrganizationMemberSummary[] }>>(
    `/api/organizations/${encodeURIComponent(organizationId)}/members`,
    { method: 'GET' },
  );
  return response.data;
}

export async function addOrganizationMember(
  organizationId: string,
  payload: AddOrganizationMemberPayload,
): Promise<{ member: OrganizationMemberAdded }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ member: OrganizationMemberAdded }>>(
    `/api/organizations/${encodeURIComponent(organizationId)}/members`,
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}

export async function removeOrganizationMember(
  organizationId: string,
  memberId: string,
): Promise<{ removedMemberId: string }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ removedMemberId: string }>>(
    `/api/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'DELETE' },
  );
  return response.data;
}

export async function submitOrganizationVerification(
  organizationId: string,
  payload: SubmitOrganizationVerificationPayload,
): Promise<SubmitOrganizationVerificationResult> {
  const response = await apiFetch<ApiSuccessEnvelope<SubmitOrganizationVerificationResult>>(
    `/api/organizations/${encodeURIComponent(organizationId)}/verification/submit`,
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data;
}

export async function getPublicOrganizationBySlug(slug: string): Promise<PublicOrganization> {
  const response = await apiFetch<ApiSuccessEnvelope<PublicOrganization>>(
    `/api/organizations/${encodeURIComponent(slug)}`,
    { method: 'GET' },
  );
  return response.data;
}
