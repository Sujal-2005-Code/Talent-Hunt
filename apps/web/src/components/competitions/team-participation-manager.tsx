'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Mail, ShieldAlert, Trophy, Users } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { RoleGuard } from '@/components/auth/role-guard';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  getPublicCompetitionBySlug,
  type PublicCompetitionDetails,
} from '@/lib/competitions-public-api';
import {
  getMyRegistrations,
  type IndividualRegistrationSummary,
  type MyRegistrationsResponse,
} from '@/lib/competitions-registration-api';
import {
  type CompetitionTeamDetailResponse,
  type CompetitionTeamMemberResponse,
  createCompetitionTeam,
  getCompetitionTeamDetails,
  inviteCompetitionTeamMember,
  leaveCompetitionTeam,
  registerCompetitionTeam,
  removeCompetitionTeamMember,
  revokeCompetitionTeamInvite,
  transferCompetitionTeamLeadership,
  withdrawCompetitionTeam,
} from '@/lib/competitions-teams-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface TeamParticipationManagerProps {
  slug: string;
}

const MIN_TEAM_NAME_LENGTH = 2;
const MAX_TEAM_NAME_LENGTH = 80;
const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;
const MAX_WITHDRAWAL_REASON_LENGTH = 300;

type LoadState =
  | { status: 'loading' }
  | { status: 'unavailable'; title: string; message: string }
  | { status: 'ineligible'; title: string; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      competition: PublicCompetitionDetails;
      teamDetail: CompetitionTeamDetailResponse | null;
      evaluatedAtMs: number;
    };

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function selectCompetitionIndividualRegistration(
  registrations: IndividualRegistrationSummary[],
  competition: PublicCompetitionDetails,
): IndividualRegistrationSummary | null {
  const matching = registrations.filter(
    (item) => item.competition.id === competition.id || item.competition.slug === competition.slug,
  );
  if (matching.length === 0) return null;
  return (
    matching.find((item) => item.status === 'DISQUALIFIED') ??
    matching.find((item) => item.status === 'REGISTERED') ??
    matching[0] ??
    null
  );
}

function findCompetitionTeamId(
  registrations: MyRegistrationsResponse,
  competition: PublicCompetitionDetails,
): string | null {
  const accepted = registrations.teamMemberships.find(
    (m) => m.team.competition.id === competition.id || m.team.competition.slug === competition.slug,
  );
  if (accepted) {
    return accepted.team.id;
  }
  const invited = (registrations.incomingTeamInvitations ?? []).find(
    (inv) =>
      inv.team.competition.id === competition.id || inv.team.competition.slug === competition.slug,
  );
  return invited ? invited.team.id : null;
}

function formatMemberName(member: CompetitionTeamMemberResponse): string {
  if (member.user?.displayName) {
    return member.user.username
      ? `${member.user.displayName} (@${member.user.username})`
      : member.user.displayName;
  }
  if (member.user?.username) {
    return `@${member.user.username}`;
  }
  return member.userId;
}

function TeamParticipationContent({ slug }: TeamParticipationManagerProps) {
  const { user } = useAuth();
  const [loadState, setLoadState] = React.useState<LoadState>({ status: 'loading' });
  const [teamName, setTeamName] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);
  const [inviteUsername, setInviteUsername] = React.useState('');
  const [isInviting, setIsInviting] = React.useState(false);
  const [revokingMemberId, setRevokingMemberId] = React.useState<string | null>(null);
  const [isRegisteringTeam, setIsRegisteringTeam] = React.useState(false);
  const [isWithdrawingTeam, setIsWithdrawingTeam] = React.useState(false);
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = React.useState(false);
  const [withdrawReason, setWithdrawReason] = React.useState('');
  const [leaveConfirmOpen, setLeaveConfirmOpen] = React.useState(false);
  const [isLeavingTeam, setIsLeavingTeam] = React.useState(false);
  const [removeTarget, setRemoveTarget] = React.useState<CompetitionTeamMemberResponse | null>(
    null,
  );
  const [removingUserId, setRemovingUserId] = React.useState<string | null>(null);
  const [transferTarget, setTransferTarget] = React.useState<CompetitionTeamMemberResponse | null>(
    null,
  );
  const [transferringToUserId, setTransferringToUserId] = React.useState<string | null>(null);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const loadWorkspace = React.useCallback(
    async (options?: { preserveNotice?: boolean }) => {
      if (!options?.preserveNotice) {
        setActionNotice(null);
      }

      let competition: PublicCompetitionDetails;
      try {
        competition = await getPublicCompetitionBySlug(slug);
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 404) {
          setLoadState({
            status: 'unavailable',
            title: 'Competition not found',
            message: 'This competition could not be found or is not publicly available.',
          });
          return;
        }
        setLoadState({ status: 'error', message: getErrorMessage(error) });
        return;
      }

      let registrations: MyRegistrationsResponse;
      try {
        registrations = await getMyRegistrations();
      } catch (error) {
        setLoadState({ status: 'error', message: getErrorMessage(error) });
        return;
      }

      if (competition.participationMode !== 'TEAM' && competition.participationMode !== 'BOTH') {
        setLoadState({
          status: 'ineligible',
          title: 'Team participation unavailable',
          message: 'This competition does not support team participation.',
        });
        return;
      }

      if (competition.status !== 'PUBLISHED' && competition.status !== 'COMPLETED') {
        setLoadState({
          status: 'ineligible',
          title: 'Team workspace unavailable',
          message: `Team participation can only be managed while the competition is PUBLISHED (current status: ${competition.status}).`,
        });
        return;
      }

      const teamId = findCompetitionTeamId(registrations, competition);
      if (teamId) {
        try {
          const teamDetail = await getCompetitionTeamDetails(slug, teamId);
          setLoadState({
            status: 'ready',
            competition,
            teamDetail,
            evaluatedAtMs: Date.now(),
          });
          return;
        } catch (error) {
          setLoadState({ status: 'error', message: getErrorMessage(error) });
          return;
        }
      }

      if (competition.status !== 'PUBLISHED') {
        setLoadState({
          status: 'ineligible',
          title: 'Team workspace unavailable',
          message: `Team participation can only be managed while the competition is PUBLISHED (current status: ${competition.status}).`,
        });
        return;
      }

      const indivReg = selectCompetitionIndividualRegistration(
        registrations.individualRegistrations,
        competition,
      );
      if (indivReg?.status === 'DISQUALIFIED') {
        setLoadState({
          status: 'ineligible',
          title: 'Participation disqualified',
          message:
            'Your participation in this competition is disqualified and cannot create or join a team.',
        });
        return;
      }
      if (indivReg?.status === 'REGISTERED') {
        setLoadState({
          status: 'ineligible',
          title: 'Individual registration active',
          message:
            'You already have an active individual registration in this competition and cannot create a team.',
        });
        return;
      }

      setLoadState({
        status: 'ready',
        competition,
        teamDetail: null,
        evaluatedAtMs: Date.now(),
      });
    },
    [slug],
  );

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      let competition: PublicCompetitionDetails;
      try {
        competition = await getPublicCompetitionBySlug(slug);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.statusCode === 404) {
          setLoadState({
            status: 'unavailable',
            title: 'Competition not found',
            message: 'This competition could not be found or is not publicly available.',
          });
          return;
        }
        setLoadState({ status: 'error', message: getErrorMessage(error) });
        return;
      }

      let registrations: MyRegistrationsResponse;
      try {
        registrations = await getMyRegistrations();
      } catch (error) {
        if (!cancelled) {
          setLoadState({ status: 'error', message: getErrorMessage(error) });
        }
        return;
      }

      if (cancelled) return;

      if (competition.participationMode !== 'TEAM' && competition.participationMode !== 'BOTH') {
        setLoadState({
          status: 'ineligible',
          title: 'Team participation unavailable',
          message: 'This competition does not support team participation.',
        });
        return;
      }

      if (competition.status !== 'PUBLISHED' && competition.status !== 'COMPLETED') {
        setLoadState({
          status: 'ineligible',
          title: 'Team workspace unavailable',
          message: `Team participation can only be managed while the competition is PUBLISHED (current status: ${competition.status}).`,
        });
        return;
      }

      const teamId = findCompetitionTeamId(registrations, competition);
      if (teamId) {
        try {
          const teamDetail = await getCompetitionTeamDetails(slug, teamId);
          if (cancelled) return;
          setLoadState({
            status: 'ready',
            competition,
            teamDetail,
            evaluatedAtMs: Date.now(),
          });
          return;
        } catch (error) {
          if (!cancelled) {
            setLoadState({ status: 'error', message: getErrorMessage(error) });
          }
          return;
        }
      }

      if (competition.status !== 'PUBLISHED') {
        setLoadState({
          status: 'ineligible',
          title: 'Team workspace unavailable',
          message: `Team participation can only be managed while the competition is PUBLISHED (current status: ${competition.status}).`,
        });
        return;
      }

      const indivReg = selectCompetitionIndividualRegistration(
        registrations.individualRegistrations,
        competition,
      );
      if (indivReg?.status === 'DISQUALIFIED') {
        setLoadState({
          status: 'ineligible',
          title: 'Participation disqualified',
          message:
            'Your participation in this competition is disqualified and cannot create or join a team.',
        });
        return;
      }
      if (indivReg?.status === 'REGISTERED') {
        setLoadState({
          status: 'ineligible',
          title: 'Individual registration active',
          message:
            'You already have an active individual registration in this competition and cannot create a team.',
        });
        return;
      }

      setLoadState({
        status: 'ready',
        competition,
        teamDetail: null,
        evaluatedAtMs: Date.now(),
      });
    }

    void runInitialLoad();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleRetry = React.useCallback(() => {
    setActionError(null);
    setLoadState({ status: 'loading' });
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleCreateTeam = React.useCallback(async () => {
    if (isCreating || loadState.status !== 'ready') return;

    const trimmed = teamName.trim();
    if (trimmed.length < MIN_TEAM_NAME_LENGTH) {
      setActionError(`Team name must be at least ${MIN_TEAM_NAME_LENGTH} characters.`);
      return;
    }
    if (trimmed.length > MAX_TEAM_NAME_LENGTH) {
      setActionError(`Team name must not exceed ${MAX_TEAM_NAME_LENGTH} characters.`);
      return;
    }

    setIsCreating(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const created = await createCompetitionTeam(slug, { name: trimmed });
      setTeamName('');
      setActionNotice(`Team "${created.name}" created.`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }, [isCreating, loadState.status, loadWorkspace, slug, teamName]);

  const handleInviteMember = React.useCallback(async () => {
    if (
      isInviting ||
      revokingMemberId !== null ||
      loadState.status !== 'ready' ||
      !loadState.teamDetail ||
      loadState.teamDetail.viewerAccess !== 'MEMBER'
    ) {
      return;
    }

    const normalized = inviteUsername.trim().toLowerCase();
    if (!USERNAME_REGEX.test(normalized)) {
      setActionError(
        'Username must be 3–30 characters using lowercase letters, numbers, and underscores.',
      );
      return;
    }

    setIsInviting(true);
    setActionError(null);
    setActionNotice(null);

    try {
      await inviteCompetitionTeamMember(slug, loadState.teamDetail.team.id, {
        username: normalized,
      });
      setInviteUsername('');
      setActionNotice(`Invitation sent to @${normalized}.`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveNotice: true });
    } finally {
      setIsInviting(false);
    }
  }, [inviteUsername, isInviting, loadState, loadWorkspace, revokingMemberId, slug]);

  const handleRevokeInvite = React.useCallback(
    async (memberId: string) => {
      if (
        isInviting ||
        revokingMemberId !== null ||
        loadState.status !== 'ready' ||
        !loadState.teamDetail ||
        loadState.teamDetail.viewerAccess !== 'MEMBER'
      ) {
        return;
      }

      setRevokingMemberId(memberId);
      setActionError(null);
      setActionNotice(null);

      try {
        await revokeCompetitionTeamInvite(slug, loadState.teamDetail.team.id, memberId);
        setActionNotice('Pending invitation revoked.');
        await loadWorkspace({ preserveNotice: true });
      } catch (error) {
        setActionError(getErrorMessage(error));
        await loadWorkspace({ preserveNotice: true });
      } finally {
        setRevokingMemberId(null);
      }
    },
    [isInviting, loadState, loadWorkspace, revokingMemberId, slug],
  );

  const handleRegisterTeam = React.useCallback(async () => {
    if (
      isInviting ||
      revokingMemberId !== null ||
      isRegisteringTeam ||
      isWithdrawingTeam ||
      loadState.status !== 'ready' ||
      !loadState.teamDetail ||
      loadState.teamDetail.viewerAccess !== 'MEMBER'
    ) {
      return;
    }

    setIsRegisteringTeam(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const result = await registerCompetitionTeam(slug, loadState.teamDetail.team.id);
      setActionNotice(`Team "${result.team.name}" is now registered for this competition.`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveNotice: true });
    } finally {
      setIsRegisteringTeam(false);
    }
  }, [
    isInviting,
    isRegisteringTeam,
    isWithdrawingTeam,
    loadState,
    loadWorkspace,
    revokingMemberId,
    slug,
  ]);

  const handleConfirmWithdrawTeam = React.useCallback(async () => {
    if (
      isInviting ||
      revokingMemberId !== null ||
      isRegisteringTeam ||
      isWithdrawingTeam ||
      loadState.status !== 'ready' ||
      !loadState.teamDetail ||
      loadState.teamDetail.viewerAccess !== 'MEMBER'
    ) {
      return;
    }

    const trimmedReason = withdrawReason.trim();
    if (trimmedReason.length > MAX_WITHDRAWAL_REASON_LENGTH) {
      setActionError(
        `Withdrawal reason must not exceed ${MAX_WITHDRAWAL_REASON_LENGTH} characters.`,
      );
      return;
    }

    setIsWithdrawingTeam(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const result = await withdrawCompetitionTeam(slug, loadState.teamDetail.team.id, {
        reason: trimmedReason || undefined,
      });
      setWithdrawReason('');
      setWithdrawConfirmOpen(false);
      setActionNotice(`Team "${result.team.name}" has been withdrawn.`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setWithdrawConfirmOpen(false);
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveNotice: true });
    } finally {
      setIsWithdrawingTeam(false);
    }
  }, [
    isInviting,
    isRegisteringTeam,
    isWithdrawingTeam,
    loadState,
    loadWorkspace,
    revokingMemberId,
    slug,
    withdrawReason,
  ]);

  const handleConfirmLeaveTeam = React.useCallback(async () => {
    if (
      isInviting ||
      revokingMemberId !== null ||
      isRegisteringTeam ||
      isWithdrawingTeam ||
      isLeavingTeam ||
      removingUserId !== null ||
      transferringToUserId !== null ||
      loadState.status !== 'ready' ||
      !loadState.teamDetail ||
      loadState.teamDetail.viewerAccess !== 'MEMBER'
    ) {
      return;
    }

    const leftTeamName = loadState.teamDetail.team.name;
    setIsLeavingTeam(true);
    setActionError(null);
    setActionNotice(null);

    try {
      await leaveCompetitionTeam(slug, loadState.teamDetail.team.id);
      setLeaveConfirmOpen(false);
      setLoadState((prev) =>
        prev.status === 'ready' ? { ...prev, teamDetail: null, evaluatedAtMs: Date.now() } : prev,
      );
      setActionNotice(`You have left team "${leftTeamName}".`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setLeaveConfirmOpen(false);
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveNotice: true });
    } finally {
      setIsLeavingTeam(false);
    }
  }, [
    isInviting,
    isLeavingTeam,
    isRegisteringTeam,
    isWithdrawingTeam,
    loadState,
    loadWorkspace,
    removingUserId,
    revokingMemberId,
    slug,
    transferringToUserId,
  ]);

  const handleConfirmRemoveMember = React.useCallback(async () => {
    if (
      !removeTarget ||
      isInviting ||
      revokingMemberId !== null ||
      isRegisteringTeam ||
      isWithdrawingTeam ||
      isLeavingTeam ||
      removingUserId !== null ||
      transferringToUserId !== null ||
      loadState.status !== 'ready' ||
      !loadState.teamDetail ||
      loadState.teamDetail.viewerAccess !== 'MEMBER'
    ) {
      return;
    }

    setRemovingUserId(removeTarget.userId);
    setActionError(null);
    setActionNotice(null);

    try {
      await removeCompetitionTeamMember(slug, loadState.teamDetail.team.id, removeTarget.userId);
      const removedLabel = formatMemberName(removeTarget);
      setRemoveTarget(null);
      setActionNotice(`Removed ${removedLabel} from the team.`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setRemoveTarget(null);
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveNotice: true });
    } finally {
      setRemovingUserId(null);
    }
  }, [
    isInviting,
    isLeavingTeam,
    isRegisteringTeam,
    isWithdrawingTeam,
    loadState,
    loadWorkspace,
    removeTarget,
    removingUserId,
    revokingMemberId,
    slug,
    transferringToUserId,
  ]);

  const handleConfirmTransferLeadership = React.useCallback(async () => {
    if (
      !transferTarget ||
      isInviting ||
      revokingMemberId !== null ||
      isRegisteringTeam ||
      isWithdrawingTeam ||
      isLeavingTeam ||
      removingUserId !== null ||
      transferringToUserId !== null ||
      loadState.status !== 'ready' ||
      !loadState.teamDetail ||
      loadState.teamDetail.viewerAccess !== 'MEMBER'
    ) {
      return;
    }

    setTransferringToUserId(transferTarget.userId);
    setActionError(null);
    setActionNotice(null);

    try {
      await transferCompetitionTeamLeadership(slug, loadState.teamDetail.team.id, {
        targetUserId: transferTarget.userId,
      });
      const targetLabel = formatMemberName(transferTarget);
      setTransferTarget(null);
      setActionNotice(`Leadership transferred to ${targetLabel}.`);
      await loadWorkspace({ preserveNotice: true });
    } catch (error) {
      setTransferTarget(null);
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveNotice: true });
    } finally {
      setTransferringToUserId(null);
    }
  }, [
    isInviting,
    isLeavingTeam,
    isRegisteringTeam,
    isWithdrawingTeam,
    loadState,
    loadWorkspace,
    removingUserId,
    revokingMemberId,
    slug,
    transferTarget,
    transferringToUserId,
  ]);

  const detailHref = `/competitions/${encodeURIComponent(slug)}`;

  if (loadState.status === 'loading') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading team workspace..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadState.status === 'unavailable') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href="/competitions">Back to competitions</Link>
        </Button>
        <EmptyState
          icon={<Trophy className="h-5 w-5" />}
          title={loadState.title}
          description={loadState.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/competitions">Browse competitions</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (loadState.status === 'ineligible') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title={loadState.title}
          description={loadState.message}
          action={
            <Button variant="outline" asChild>
              <Link href={detailHref}>Return to competition details</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (loadState.status === 'error') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
        <ErrorState
          title="Unable to load team workspace"
          message={loadState.message}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  const { competition, teamDetail, evaluatedAtMs } = loadState;
  const regStartMs = new Date(competition.registrationStart).getTime();
  const regEndMs = new Date(competition.registrationEnd).getTime();
  const isRegistrationOpen =
    competition.status === 'PUBLISHED' &&
    !Number.isNaN(regStartMs) &&
    !Number.isNaN(regEndMs) &&
    evaluatedAtMs >= regStartMs &&
    evaluatedAtMs < regEndMs;

  const acceptedMembers =
    teamDetail?.viewerAccess === 'MEMBER' ? (teamDetail.acceptedMembers ?? []) : [];
  const pendingInvites =
    teamDetail?.viewerAccess === 'MEMBER' ? (teamDetail.pendingInvites ?? []) : [];
  const reservedCapacity = acceptedMembers.length + pendingInvites.length;
  const isLeader =
    teamDetail?.viewerAccess === 'MEMBER' &&
    Boolean(user?.id) &&
    user?.id === teamDetail.team.leaderId;
  const canLeaderManageInvites =
    isLeader && teamDetail?.team.status === 'FORMING' && isRegistrationOpen;
  const isRosterFull =
    teamDetail !== null && reservedCapacity >= teamDetail.team.competition.maxTeamSize;
  const isInviteMutationBusy =
    isInviting ||
    revokingMemberId !== null ||
    isRegisteringTeam ||
    isWithdrawingTeam ||
    isLeavingTeam ||
    removingUserId !== null ||
    transferringToUserId !== null;
  const isTeamActionBusy = isInviteMutationBusy;
  const canManageRoster =
    teamDetail?.viewerAccess === 'MEMBER' &&
    competition.status === 'PUBLISHED' &&
    (teamDetail.team.status === 'FORMING' || teamDetail.team.status === 'WITHDRAWN') &&
    !Number.isNaN(regEndMs) &&
    evaluatedAtMs < regEndMs;
  const nonLeaderAcceptedMembers = acceptedMembers.filter(
    (member) => member.userId !== teamDetail?.team.leaderId && member.role !== 'LEADER',
  );

  let registerUnavailableReason: string | null = null;
  if (teamDetail?.viewerAccess === 'MEMBER' && teamDetail.team.status === 'FORMING') {
    if (!isRegistrationOpen) {
      registerUnavailableReason = 'Registration window is closed.';
    } else if (acceptedMembers.length < teamDetail.team.competition.minTeamSize) {
      registerUnavailableReason = `At least ${teamDetail.team.competition.minTeamSize} accepted members are required to register (pending invitations do not count).`;
    } else if (acceptedMembers.length > teamDetail.team.competition.maxTeamSize) {
      registerUnavailableReason = `Accepted member count exceeds maximum team size (${teamDetail.team.competition.maxTeamSize}).`;
    }
  }
  const canRegisterTeam =
    isLeader && teamDetail?.team.status === 'FORMING' && registerUnavailableReason === null;
  const canWithdrawTeam =
    isLeader &&
    competition.status === 'PUBLISHED' &&
    teamDetail?.team.status === 'REGISTERED' &&
    !Number.isNaN(regEndMs) &&
    evaluatedAtMs < regEndMs;

  return (
    <div className="space-y-6">
      <div>
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{competition.status}</Badge>
            <Badge variant="outline">{competition.participationMode}</Badge>
            <Badge variant="outline">
              Team size {competition.minTeamSize}–{competition.maxTeamSize}
            </Badge>
          </div>
          <CardTitle className="th-h1">{competition.title} — Team Workspace</CardTitle>
          <CardDescription>
            Registration closes: {formatUtcTimestamp(competition.registrationEnd)}
          </CardDescription>
        </CardHeader>
      </Card>

      {actionNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
        >
          {actionError}
        </div>
      ) : null}

      {teamDetail === null ? (
        !isRegistrationOpen ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Team creation closed"
            description={`New teams can only be created while registration is open (before ${formatUtcTimestamp(competition.registrationEnd)}).`}
            action={
              <Button variant="outline" asChild>
                <Link href={detailHref}>Return to competition details</Link>
              </Button>
            }
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="th-h3">Create Competition Team</CardTitle>
              <CardDescription>
                Create a forming team and become its leader. Team size must be between{' '}
                {competition.minTeamSize} and {competition.maxTeamSize} members to register.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="team-name" className="text-xs font-medium text-foreground">
                  Team name (2–80 characters)
                </label>
                <Input
                  id="team-name"
                  value={teamName}
                  maxLength={MAX_TEAM_NAME_LENGTH}
                  disabled={isCreating}
                  placeholder="Enter a team name"
                  onChange={(event) => setTeamName(event.target.value)}
                />
              </div>
              <Button type="button" disabled={isCreating} onClick={() => void handleCreateTeam()}>
                {isCreating ? 'Creating Team...' : 'Create Team'}
              </Button>
            </CardContent>
          </Card>
        )
      ) : teamDetail.viewerAccess === 'INVITED' ? (
        <Card>
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{teamDetail.team.status}</Badge>
              <Badge variant="secondary">INVITED</Badge>
            </div>
            <CardTitle className="inline-flex items-center gap-2 th-h3">
              <Mail className="h-4 w-4" aria-hidden="true" />
              {teamDetail.team.name}
            </CardTitle>
            <CardDescription>
              You have a pending invitation to join this team. Full roster details are visible after
              accepting.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {teamDetail.myInvitation ? (
              <p className="text-xs text-muted-foreground">
                Invited: {formatUtcTimestamp(teamDetail.myInvitation.invitedAt)}
              </p>
            ) : null}
            <Button variant="outline" size="sm" asChild>
              <Link href="/competitions/registrations">Respond in My Registrations</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={teamDetail.team.status === 'REGISTERED' ? 'default' : 'outline'}>
                  {teamDetail.team.status}
                </Badge>
              </div>
              <CardTitle className="th-h2">{teamDetail.team.name}</CardTitle>
              <CardDescription>
                Reserved capacity: {reservedCapacity} / {teamDetail.team.competition.maxTeamSize} (
                {acceptedMembers.length} accepted, {pendingInvites.length} pending)
              </CardDescription>
            </CardHeader>
            {teamDetail.team.status === 'REGISTERED' &&
            (competition.status === 'PUBLISHED' || competition.status === 'COMPLETED') ? (
              <CardContent>
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/competitions/${encodeURIComponent(slug)}/submission`}>
                    {competition.status === 'COMPLETED'
                      ? 'View Submission'
                      : 'Manage Team Submission'}
                  </Link>
                </Button>
              </CardContent>
            ) : null}
          </Card>

          {isLeader ? (
            <Card>
              <CardHeader>
                <CardTitle className="th-h3">Team Registration</CardTitle>
                <CardDescription>
                  Minimum {teamDetail.team.competition.minTeamSize} accepted members required to
                  register.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {teamDetail.team.status === 'FORMING' ? (
                  <>
                    {registerUnavailableReason ? (
                      <p className="text-xs text-muted-foreground">{registerUnavailableReason}</p>
                    ) : null}
                    <Button
                      type="button"
                      disabled={!canRegisterTeam || isTeamActionBusy}
                      onClick={() => void handleRegisterTeam()}
                    >
                      {isRegisteringTeam ? 'Registering Team...' : 'Register Team'}
                    </Button>
                  </>
                ) : teamDetail.team.status === 'REGISTERED' ? (
                  <>
                    <p className="text-sm text-foreground">
                      Your team is registered
                      {teamDetail.team.registeredAt
                        ? ` (${formatUtcTimestamp(teamDetail.team.registeredAt)})`
                        : ''}
                      .
                    </p>
                    {canWithdrawTeam ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isTeamActionBusy}
                        onClick={() => setWithdrawConfirmOpen(true)}
                      >
                        Withdraw Team
                      </Button>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Withdrawal is closed after the registration deadline.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    This team has been withdrawn and cannot register again.
                  </p>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="th-h3">Accepted Roster</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManageRoster && isLeader && nonLeaderAcceptedMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Leadership transfer and member removal require at least one other accepted member
                  on the team.
                </p>
              ) : null}

              {acceptedMembers.length === 0 ? (
                <p className="text-sm text-muted-foreground">No accepted members.</p>
              ) : (
                <ul className="space-y-2">
                  {acceptedMembers.map((member) => {
                    const isMemberLeader =
                      member.userId === teamDetail.team.leaderId || member.role === 'LEADER';
                    return (
                      <li
                        key={member.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                      >
                        <span className="font-medium text-foreground">
                          {formatMemberName(member)}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={isMemberLeader ? 'default' : 'outline'}>
                            {isMemberLeader ? 'LEADER' : member.role}
                          </Badge>
                          <Badge variant="outline">{member.status}</Badge>
                          {canManageRoster && isLeader && !isMemberLeader ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isTeamActionBusy}
                                onClick={() => setTransferTarget(member)}
                              >
                                {transferringToUserId === member.userId
                                  ? 'Transferring...'
                                  : 'Transfer Leadership'}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isTeamActionBusy}
                                onClick={() => setRemoveTarget(member)}
                              >
                                {removingUserId === member.userId ? 'Removing...' : 'Remove Member'}
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {canManageRoster && !isLeader ? (
                <div className="border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isTeamActionBusy}
                    onClick={() => setLeaveConfirmOpen(true)}
                  >
                    {isLeavingTeam ? 'Leaving...' : 'Leave Team'}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="th-h3">Pending Invitations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {canLeaderManageInvites ? (
                <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="invite-username"
                      className="text-xs font-medium text-foreground"
                    >
                      Invite member by username
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="invite-username"
                        value={inviteUsername}
                        maxLength={30}
                        disabled={isInviteMutationBusy || isRosterFull}
                        placeholder="username"
                        className="max-w-xs"
                        onChange={(event) => setInviteUsername(event.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isInviteMutationBusy || isRosterFull}
                        onClick={() => void handleInviteMember()}
                      >
                        {isInviting ? 'Inviting...' : 'Send Invite'}
                      </Button>
                    </div>
                  </div>
                  {isRosterFull ? (
                    <p className="text-xs text-muted-foreground">
                      Team capacity is full ({reservedCapacity} /{' '}
                      {teamDetail.team.competition.maxTeamSize}). Revoke a pending invitation to
                      invite another member.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {pendingInvites.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pending invitations.</p>
              ) : (
                <ul className="space-y-2">
                  {pendingInvites.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-foreground">{formatMemberName(invite)}</p>
                        <p className="text-xs text-muted-foreground">
                          Invited: {formatUtcTimestamp(invite.invitedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{invite.status}</Badge>
                        {canLeaderManageInvites ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isInviteMutationBusy}
                            onClick={() => void handleRevokeInvite(invite.id)}
                          >
                            {revokingMemberId === invite.id ? 'Revoking...' : 'Revoke'}
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog
        open={withdrawConfirmOpen}
        onOpenChange={(open) => !isWithdrawingTeam && setWithdrawConfirmOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Team Withdrawal</DialogTitle>
            <DialogDescription>
              Withdrawing removes your team from this competition. A withdrawn team cannot register
              again.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="team-withdraw-reason" className="text-xs font-medium text-foreground">
              Withdrawal reason (optional, max 300 characters)
            </label>
            <Input
              id="team-withdraw-reason"
              value={withdrawReason}
              maxLength={MAX_WITHDRAWAL_REASON_LENGTH}
              disabled={isWithdrawingTeam}
              placeholder="Optional reason for withdrawing..."
              onChange={(event) => setWithdrawReason(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isWithdrawingTeam}
              onClick={() => setWithdrawConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isWithdrawingTeam}
              onClick={() => void handleConfirmWithdrawTeam()}
            >
              {isWithdrawingTeam ? 'Withdrawing...' : 'Confirm Withdrawal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={leaveConfirmOpen}
        onOpenChange={(open) => !isLeavingTeam && setLeaveConfirmOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Leave Team</DialogTitle>
            <DialogDescription>
              Are you sure you want to leave this team? You will lose access to the team workspace
              unless invited again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isLeavingTeam}
              onClick={() => setLeaveConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isLeavingTeam}
              onClick={() => void handleConfirmLeaveTeam()}
            >
              {isLeavingTeam ? 'Leaving...' : 'Confirm Leave'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => !open && removingUserId === null && setRemoveTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Remove Member</DialogTitle>
            <DialogDescription>
              {removeTarget
                ? `Remove ${formatMemberName(removeTarget)} from this team?`
                : 'Remove this member from the team?'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={removingUserId !== null}
              onClick={() => setRemoveTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={removingUserId !== null}
              onClick={() => void handleConfirmRemoveMember()}
            >
              {removingUserId !== null ? 'Removing...' : 'Confirm Removal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={transferTarget !== null}
        onOpenChange={(open) => !open && transferringToUserId === null && setTransferTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Leadership Transfer</DialogTitle>
            <DialogDescription>
              {transferTarget
                ? `Transfer team leadership to ${formatMemberName(transferTarget)}? You will become a regular member.`
                : 'Transfer team leadership?'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={transferringToUserId !== null}
              onClick={() => setTransferTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={transferringToUserId !== null}
              onClick={() => void handleConfirmTransferLeadership()}
            >
              {transferringToUserId !== null ? 'Transferring...' : 'Confirm Transfer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TeamParticipationManager({ slug }: TeamParticipationManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard roles={['TALENT']} permissions={['competition:participate']}>
          <TeamParticipationContent slug={slug} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
