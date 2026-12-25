import { apiFetch } from '@/lib/api-client';
import type {
  CompetitionParticipationMode,
  CompetitionStatus,
} from '@/lib/competitions-results-api';

export type CompetitionRegistrationStatus = 'REGISTERED' | 'WITHDRAWN' | 'DISQUALIFIED';
export type CompetitionRegistrationType = 'INDIVIDUAL' | 'TEAM';

export interface IndividualRegistrationSummary {
  id: string;
  registrationType: CompetitionRegistrationType;
  status: CompetitionRegistrationStatus;
  registeredAt: string;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
  competition: {
    id: string;
    slug: string;
    title: string;
    participationMode: CompetitionParticipationMode;
    status: CompetitionStatus;
    phase: string | null;
    registrationStart: string;
    registrationEnd: string;
    competitionStart: string;
    competitionEnd: string;
  };
}

export interface IncomingTeamInvitation {
  id: string;
  role: 'LEADER' | 'MEMBER';
  status: 'INVITED';
  invitedAt: string;
  team: {
    id: string;
    name: string;
    status: 'FORMING' | 'REGISTERED' | 'WITHDRAWN';
    competition: {
      id: string;
      slug: string;
      title: string;
      registrationEnd: string;
    };
  };
}

export interface MyRegistrationsResponse {
  individualRegistrations: IndividualRegistrationSummary[];
  teamMemberships: Array<{
    id: string;
    role: 'LEADER' | 'MEMBER';
    status: 'INVITED' | 'ACCEPTED' | 'DECLINED' | 'LEFT' | 'REMOVED';
    respondedAt: string | null;
    team: {
      id: string;
      name: string;
      status: string;
      competition: {
        id: string;
        slug: string;
        title: string;
      };
    };
  }>;
  incomingTeamInvitations?: IncomingTeamInvitation[];
}

export interface TeamInvitationResponseMember {
  id: string;
  teamId: string;
  competitionId: string;
  userId: string;
  role: 'LEADER' | 'MEMBER';
  status: 'INVITED' | 'ACCEPTED' | 'DECLINED' | 'LEFT' | 'REMOVED';
  invitedAt: string;
  respondedAt: string | null;
  leftAt: string | null;
  removedAt: string | null;
}

export interface IndividualRegistrationMutationResponse {
  id: string;
  competitionId: string;
  registrationType: CompetitionRegistrationType;
  status: CompetitionRegistrationStatus;
  registeredAt: string;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
  competition: {
    id: string;
    slug: string;
    title: string;
  };
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export async function getMyRegistrations(): Promise<MyRegistrationsResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<MyRegistrationsResponse>>(
    '/api/competitions/me/registrations',
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function registerIndividual(
  slug: string,
): Promise<IndividualRegistrationMutationResponse> {
  const response = await apiFetch<
    ApiSuccessEnvelope<{ registration: IndividualRegistrationMutationResponse }>
  >(`/api/competitions/${encodeURIComponent(slug)}/register`, {
    method: 'POST',
    body: {},
  });
  return response.data.registration;
}

export async function withdrawIndividual(
  slug: string,
  input?: { reason?: string },
): Promise<IndividualRegistrationMutationResponse> {
  const trimmedReason = input?.reason?.trim();
  const payload = trimmedReason && trimmedReason.length > 0 ? { reason: trimmedReason } : {};
  const response = await apiFetch<
    ApiSuccessEnvelope<{ registration: IndividualRegistrationMutationResponse }>
  >(`/api/competitions/${encodeURIComponent(slug)}/withdraw`, {
    method: 'POST',
    body: payload,
  });
  return response.data.registration;
}

export async function acceptTeamInvitation(
  slug: string,
  teamId: string,
): Promise<{
  member: TeamInvitationResponseMember;
  declinedCompetingInviteCount: number;
}> {
  const response = await apiFetch<
    ApiSuccessEnvelope<{
      member: TeamInvitationResponseMember;
      declinedCompetingInviteCount: number;
    }>
  >(
    `/api/competitions/${encodeURIComponent(slug)}/teams/${encodeURIComponent(teamId)}/invites/accept`,
    {
      method: 'POST',
      body: {},
    },
  );
  return response.data;
}

export async function declineTeamInvitation(
  slug: string,
  teamId: string,
): Promise<{ member: TeamInvitationResponseMember }> {
  const response = await apiFetch<ApiSuccessEnvelope<{ member: TeamInvitationResponseMember }>>(
    `/api/competitions/${encodeURIComponent(slug)}/teams/${encodeURIComponent(teamId)}/invites/decline`,
    {
      method: 'POST',
      body: {},
    },
  );
  return response.data;
}
