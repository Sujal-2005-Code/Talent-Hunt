import { apiFetch } from '@/lib/api-client';

export type CompetitionTeamStatus = 'FORMING' | 'REGISTERED' | 'WITHDRAWN';
export type CompetitionTeamMemberRole = 'LEADER' | 'MEMBER';
export type CompetitionTeamMemberStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED' | 'LEFT' | 'REMOVED';

export interface CompetitionTeamSummaryResponse {
  id: string;
  competitionId: string;
  name: string;
  leaderId: string;
  status: CompetitionTeamStatus;
  registeredAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
}

export interface CompetitionTeamMemberResponse {
  id: string;
  teamId: string;
  competitionId: string;
  userId: string;
  role: CompetitionTeamMemberRole;
  status: CompetitionTeamMemberStatus;
  invitedAt: string;
  respondedAt: string | null;
  leftAt: string | null;
  removedAt: string | null;
  user?: {
    id: string;
    username: string | null;
    displayName: string | null;
  };
}

export interface CompetitionTeamDetailResponse {
  team: CompetitionTeamSummaryResponse & {
    competition: {
      id: string;
      slug: string;
      title: string;
      minTeamSize: number;
      maxTeamSize: number;
    };
  };
  viewerAccess: 'MEMBER' | 'INVITED';
  acceptedMembers?: CompetitionTeamMemberResponse[];
  pendingInvites?: CompetitionTeamMemberResponse[];
  myInvitation?: CompetitionTeamMemberResponse;
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export async function createCompetitionTeam(
  slug: string,
  input: { name: string },
): Promise<CompetitionTeamSummaryResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ team: CompetitionTeamSummaryResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/teams`,
    {
      method: 'POST',
      body: { name: input.name.trim() },
    },
  );
  return response.data.team;
}

export async function getCompetitionTeamDetails(
  slug: string,
  teamId: string,
): Promise<CompetitionTeamDetailResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<CompetitionTeamDetailResponse>>(
    `/api/competitions/${encodeURIComponent(slug)}/teams/${encodeURIComponent(teamId)}`,
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function inviteCompetitionTeamMember(
  slug: string,
  teamId: string,
  input: { username: string },
): Promise<CompetitionTeamMemberResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ member: CompetitionTeamMemberResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/teams/${encodeURIComponent(teamId)}/invites`,
    {
      method: 'POST',
      body: { username: input.username.trim().toLowerCase() },
    },
  );
  return response.data.member;
}

export async function revokeCompetitionTeamInvite(
  slug: string,
  teamId: string,
  memberId: string,
): Promise<CompetitionTeamMemberResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<{ member: CompetitionTeamMemberResponse }>>(
    `/api/competitions/${encodeURIComponent(slug)}/teams/${encodeURIComponent(teamId)}/invites/${encodeURIComponent(memberId)}`,
    {
      method: 'DELETE',
    },
  );
  return response.data.member;
}
