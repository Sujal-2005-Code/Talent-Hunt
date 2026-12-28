'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Mail, Trophy, Users } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  acceptTeamInvitation,
  declineTeamInvitation,
  getMyRegistrations,
  type IncomingTeamInvitation,
  type MyRegistrationsResponse,
} from '@/lib/competitions-registration-api';
import { getErrorMessage } from '@/lib/errors';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: MyRegistrationsResponse; evaluatedAtMs: number };

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function isInvitationActionable(invite: IncomingTeamInvitation, nowMs: number): boolean {
  if (invite.team.status !== 'FORMING') {
    return false;
  }
  const deadlineMs = new Date(invite.team.competition.registrationEnd).getTime();
  return !Number.isNaN(deadlineMs) && nowMs < deadlineMs;
}

function MyRegistrationsContent() {
  const [state, setState] = React.useState<LoadState>({ status: 'loading' });
  const [pendingInviteKey, setPendingInviteKey] = React.useState<string | null>(null);
  const [pendingAction, setPendingAction] = React.useState<'accept' | 'decline' | null>(null);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const loadRegistrations = React.useCallback(async () => {
    try {
      const data = await getMyRegistrations();
      setState({ status: 'ready', data, evaluatedAtMs: Date.now() });
    } catch (error) {
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    getMyRegistrations()
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data, evaluatedAtMs: Date.now() });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ status: 'error', message: getErrorMessage(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRetry = React.useCallback(() => {
    setActionError(null);
    setState({ status: 'loading' });
    void loadRegistrations();
  }, [loadRegistrations]);

  const handleInvitationAction = React.useCallback(
    async (invite: IncomingTeamInvitation, action: 'accept' | 'decline') => {
      if (pendingInviteKey !== null) return;

      setPendingInviteKey(invite.id);
      setPendingAction(action);
      setActionError(null);
      setActionNotice(null);

      try {
        if (action === 'accept') {
          const res = await acceptTeamInvitation(invite.team.competition.slug, invite.team.id);
          const extra =
            res.declinedCompetingInviteCount > 0
              ? ` (${res.declinedCompetingInviteCount} competing invitation(s) declined)`
              : '';
          setActionNotice(`Joined team "${invite.team.name}".${extra}`);
        } else {
          await declineTeamInvitation(invite.team.competition.slug, invite.team.id);
          setActionNotice(`Declined invitation from "${invite.team.name}".`);
        }
        await loadRegistrations();
      } catch (error) {
        setActionError(getErrorMessage(error));
        await loadRegistrations();
      } finally {
        setPendingInviteKey(null);
        setPendingAction(null);
      }
    },
    [loadRegistrations, pendingInviteKey],
  );

  const invitations = state.status === 'ready' ? (state.data.incomingTeamInvitations ?? []) : [];
  const individualRegs = state.status === 'ready' ? state.data.individualRegistrations : [];
  const teamMemberships = state.status === 'ready' ? state.data.teamMemberships : [];
  const evaluatedAtMs = state.status === 'ready' ? state.evaluatedAtMs : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link href="/competitions">Browse competitions</Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href="/competitions/certificates">My Certificates</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Talent Arena
          </span>
          <CardTitle className="th-h1">My Registrations &amp; Team Invitations</CardTitle>
          <CardDescription>
            Review your active competition entries, team memberships, and incoming team invitations.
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

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading your registrations..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : state.status === 'error' ? (
        <ErrorState
          title="Unable to load registrations"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="inline-flex items-center gap-2 th-h3">
                <Mail className="h-4 w-4" aria-hidden="true" />
                Incoming Team Invitations
              </CardTitle>
              <CardDescription>
                Pending invitations expire at each competition&apos;s registration deadline.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {invitations.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No incoming team invitations"
                  description="You do not have any pending team invitations right now."
                />
              ) : (
                <div className="space-y-3">
                  {invitations.map((invite) => {
                    const actionable = isInvitationActionable(invite, evaluatedAtMs);
                    const isBusy = pendingInviteKey !== null;
                    const isThisBusy = pendingInviteKey === invite.id;
                    return (
                      <div
                        key={invite.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-card p-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">
                              {invite.team.name}
                            </span>
                            <Badge variant="outline">{invite.status}</Badge>
                            {!actionable ? <Badge variant="secondary">Expired</Badge> : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Competition:{' '}
                            <Link
                              href={`/competitions/${encodeURIComponent(invite.team.competition.slug)}`}
                              className="underline underline-offset-4 hover:text-foreground"
                            >
                              {invite.team.competition.title}
                            </Link>
                          </p>
                          <p className="font-mono text-xs text-muted-foreground">
                            Registration deadline:{' '}
                            {formatUtcTimestamp(invite.team.competition.registrationEnd)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={!actionable || isBusy}
                            onClick={() => void handleInvitationAction(invite, 'accept')}
                          >
                            {isThisBusy && pendingAction === 'accept' ? 'Accepting...' : 'Accept'}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!actionable || isBusy}
                            onClick={() => void handleInvitationAction(invite, 'decline')}
                          >
                            {isThisBusy && pendingAction === 'decline' ? 'Declining...' : 'Decline'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="inline-flex items-center gap-2 th-h3">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                My Competition Participations
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {individualRegs.length === 0 && teamMemberships.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  You have no individual registrations or accepted team memberships yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {individualRegs.map((reg) => (
                    <div
                      key={reg.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {reg.competition.title}
                          </span>
                          <Badge variant={reg.status === 'REGISTERED' ? 'default' : 'outline'}>
                            {reg.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Registered: {formatUtcTimestamp(reg.registeredAt)}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/competitions/${encodeURIComponent(reg.competition.slug)}`}>
                          View details
                        </Link>
                      </Button>
                    </div>
                  ))}

                  {teamMemberships.map((membership) => (
                    <div
                      key={membership.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {membership.team.name} — {membership.team.competition.title}
                          </span>
                          <Badge variant="outline">{membership.role}</Badge>
                          <Badge variant="outline">{membership.team.status}</Badge>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            href={`/competitions/${encodeURIComponent(membership.team.competition.slug)}/team`}
                          >
                            Manage Team
                          </Link>
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            href={`/competitions/${encodeURIComponent(membership.team.competition.slug)}`}
                          >
                            View details
                          </Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

export function MyRegistrationsView() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard roles={['TALENT']} permissions={['competition:participate']}>
        <MyRegistrationsContent />
      </RoleGuard>
    </main>
  );
}
