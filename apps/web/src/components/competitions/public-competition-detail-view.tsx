'use client';

import * as React from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, Lock, Trophy, Users } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  registerIndividual,
  withdrawIndividual,
} from '@/lib/competitions-registration-api';
import { ApiError, getErrorMessage } from '@/lib/errors';
import { isAuthorized } from '@/lib/rbac';

export interface PublicCompetitionDetailViewProps {
  slug: string;
}

type DetailState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; competition: PublicCompetitionDetails };

type RegistrationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; registration: IndividualRegistrationSummary | null };

const REGISTRATION_OPEN_PHASES = new Set(['REGISTRATION_OPEN', 'REGISTRATION_AND_SUBMISSION_OPEN']);
const MAX_WITHDRAWAL_REASON_LENGTH = 300;

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function selectCompetitionRegistration(
  registrations: IndividualRegistrationSummary[],
  competition: PublicCompetitionDetails,
): IndividualRegistrationSummary | null {
  const matching = registrations.filter(
    (item) => item.competition.id === competition.id || item.competition.slug === competition.slug,
  );
  if (matching.length === 0) {
    return null;
  }
  return matching.find((item) => item.status === 'REGISTERED') ?? matching[0] ?? null;
}

export function PublicCompetitionDetailView({ slug }: PublicCompetitionDetailViewProps) {
  const { status: authStatus, user } = useAuth();
  const canParticipate =
    authStatus === 'authenticated' &&
    isAuthorized(user, { roles: ['TALENT'], permissions: ['competition:participate'] });

  const [detailState, setDetailState] = React.useState<DetailState>({ status: 'loading' });
  const [registrationState, setRegistrationState] = React.useState<RegistrationState>({
    status: 'idle',
  });
  const [withdrawReason, setWithdrawReason] = React.useState('');
  const [isMutating, setIsMutating] = React.useState(false);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const loadCompetitionAndRegistration = React.useCallback(
    async (options?: { preserveNotice?: boolean }) => {
      if (!options?.preserveNotice) {
        setActionNotice(null);
      }
      try {
        const competition = await getPublicCompetitionBySlug(slug);
        setDetailState({ status: 'ready', competition });

        if (canParticipate) {
          setRegistrationState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
          try {
            const myRegs = await getMyRegistrations();
            const matched = selectCompetitionRegistration(
              myRegs.individualRegistrations,
              competition,
            );
            setRegistrationState({ status: 'ready', registration: matched });
          } catch (regError) {
            setRegistrationState({
              status: 'error',
              message: getErrorMessage(regError),
            });
          }
        } else {
          setRegistrationState({ status: 'idle' });
        }
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 404) {
          setDetailState({ status: 'not_found' });
          return;
        }
        setDetailState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [canParticipate, slug],
  );

  React.useEffect(() => {
    let cancelled = false;

    getPublicCompetitionBySlug(slug)
      .then(async (competition) => {
        if (cancelled) return;
        setDetailState({ status: 'ready', competition });

        if (!canParticipate) {
          setRegistrationState({ status: 'idle' });
          return;
        }

        setRegistrationState({ status: 'loading' });
        try {
          const myRegs = await getMyRegistrations();
          if (cancelled) return;
          const matched = selectCompetitionRegistration(
            myRegs.individualRegistrations,
            competition,
          );
          setRegistrationState({ status: 'ready', registration: matched });
        } catch (regError) {
          if (!cancelled) {
            setRegistrationState({
              status: 'error',
              message: getErrorMessage(regError),
            });
          }
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.statusCode === 404) {
          setDetailState({ status: 'not_found' });
          return;
        }
        setDetailState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [canParticipate, slug]);

  const handleRetry = React.useCallback(() => {
    setActionError(null);
    setDetailState({ status: 'loading' });
    void loadCompetitionAndRegistration();
  }, [loadCompetitionAndRegistration]);

  const handleRegister = React.useCallback(async () => {
    if (isMutating) return;
    setIsMutating(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await registerIndividual(slug);
      setActionNotice('You are now registered for this competition.');
      await loadCompetitionAndRegistration({ preserveNotice: true });
    } catch (error) {
      setActionError(getErrorMessage(error));
      await loadCompetitionAndRegistration({ preserveNotice: true });
    } finally {
      setIsMutating(false);
    }
  }, [isMutating, loadCompetitionAndRegistration, slug]);

  const handleWithdraw = React.useCallback(async () => {
    if (isMutating) return;
    const trimmedReason = withdrawReason.trim();
    if (trimmedReason.length > MAX_WITHDRAWAL_REASON_LENGTH) {
      setActionError(
        `Withdrawal reason must not exceed ${MAX_WITHDRAWAL_REASON_LENGTH} characters.`,
      );
      return;
    }

    setIsMutating(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await withdrawIndividual(slug, { reason: trimmedReason || undefined });
      setWithdrawReason('');
      setActionNotice('Your competition registration has been withdrawn.');
      await loadCompetitionAndRegistration({ preserveNotice: true });
    } catch (error) {
      setActionError(getErrorMessage(error));
      await loadCompetitionAndRegistration({ preserveNotice: true });
    } finally {
      setIsMutating(false);
    }
  }, [isMutating, loadCompetitionAndRegistration, slug, withdrawReason]);

  const competition = detailState.status === 'ready' ? detailState.competition : null;
  const isRegistrationWindowOpen =
    competition !== null &&
    competition.status === 'PUBLISHED' &&
    REGISTRATION_OPEN_PHASES.has(competition.phase);
  const currentRegistration =
    registrationState.status === 'ready' ? registrationState.registration : null;

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-6">
          <div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/competitions">Back to competitions</Link>
            </Button>
          </div>

          {detailState.status === 'loading' ? (
            <Card>
              <CardHeader>
                <LoadingIndicator showLabel label="Loading competition details..." />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-32 w-full" />
              </CardContent>
            </Card>
          ) : null}

          {detailState.status === 'not_found' ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" />}
              title="Competition not found"
              description="This competition could not be found or is not publicly available."
              action={
                <Button variant="outline" asChild>
                  <Link href="/competitions">Browse competitions</Link>
                </Button>
              }
            />
          ) : null}

          {detailState.status === 'error' ? (
            <ErrorState
              title="Unable to load competition"
              message={detailState.message}
              onRetry={handleRetry}
            />
          ) : null}

          {competition ? (
            <>
              <Card>
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={competition.status === 'COMPLETED' ? 'default' : 'outline'}>
                      {competition.status}
                    </Badge>
                    <Badge variant="outline">{competition.participationMode}</Badge>
                    {competition.status === 'PUBLISHED' ? (
                      <Badge variant="outline">{competition.phase}</Badge>
                    ) : null}
                    {competition.category ? (
                      <Badge variant="secondary">{competition.category.name}</Badge>
                    ) : null}
                  </div>
                  <CardTitle className="th-h1">{competition.title}</CardTitle>
                  <CardDescription>{competition.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {competition.participationMode === 'TEAM'
                        ? `Team size: ${competition.minTeamSize}–${competition.maxTeamSize}`
                        : 'Individual participation'}
                    </span>
                    {competition.maxParticipants !== null ? (
                      <span>Capacity: {competition.maxParticipants}</span>
                    ) : null}
                  </div>
                  {competition.status === 'COMPLETED' ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/competitions/${encodeURIComponent(competition.slug)}/results`}>
                        View results
                      </Link>
                    </Button>
                  ) : null}
                </CardContent>
              </Card>

              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="th-h3">Competition Rules</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="whitespace-pre-line text-sm text-foreground">
                      {competition.rules}
                    </p>
                    {competition.eligibleSkills.length > 0 ? (
                      <div className="space-y-2 border-t border-border pt-4">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Eligible Skills
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {competition.eligibleSkills.map((skill) => (
                            <Badge key={skill.id} variant="outline">
                              {skill.name}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="inline-flex items-center gap-2 th-h3">
                      <Calendar className="h-4 w-4" aria-hidden="true" />
                      Timeline
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="space-y-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Registration opens</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.registrationStart)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Registration closes</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.registrationEnd)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Competition starts</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.competitionStart)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Submissions close</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.submissionEnd)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Judging starts</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.judgingStart)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Judging ends</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.judgingEnd)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">Competition ends</dt>
                        <dd className="font-mono text-xs text-foreground">
                          {formatUtcTimestamp(competition.competitionEnd)}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="th-h3">Participation &amp; Registration</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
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

                  {competition.participationMode === 'TEAM' ? (
                    <div className="space-y-3 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-foreground">
                      <p>
                        This is a team competition (team size {competition.minTeamSize}–
                        {competition.maxTeamSize}). Individual registration is not available; team
                        creation and registration workflows are handled separately.
                      </p>
                      {canParticipate && competition.status === 'PUBLISHED' ? (
                        <div>
                          <Button variant="outline" size="sm" asChild>
                            <Link
                              href={`/competitions/${encodeURIComponent(competition.slug)}/team`}
                            >
                              Manage Team
                            </Link>
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : authStatus === 'loading' ? (
                    <LoadingIndicator showLabel label="Checking account session..." />
                  ) : authStatus !== 'authenticated' || !user ? (
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-muted/30 px-4 py-3">
                      <div className="flex items-center gap-2.5 text-sm text-foreground">
                        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Sign in with a Talent account to register for this competition.</span>
                      </div>
                      <Button size="sm" asChild>
                        <Link href="/login">Sign In to Register</Link>
                      </Button>
                    </div>
                  ) : !canParticipate ? (
                    <div className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                      Registration is available only to accounts with the TALENT role and
                      competition participation permission.
                    </div>
                  ) : registrationState.status === 'loading' ? (
                    <LoadingIndicator showLabel label="Loading your registration status..." />
                  ) : registrationState.status === 'error' ? (
                    <ErrorState
                      title="Unable to load registration status"
                      message={registrationState.message}
                      onRetry={handleRetry}
                    />
                  ) : (
                    <div className="space-y-4">
                      {currentRegistration ? (
                        <div className="space-y-2 rounded-md border border-border bg-muted/20 px-4 py-3 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-foreground">
                              Your registration status
                            </span>
                            <Badge
                              variant={
                                currentRegistration.status === 'REGISTERED' ? 'default' : 'outline'
                              }
                            >
                              {currentRegistration.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Registered: {formatUtcTimestamp(currentRegistration.registeredAt)}
                          </p>
                          {currentRegistration.status === 'WITHDRAWN' &&
                          currentRegistration.withdrawnAt ? (
                            <p className="text-xs text-muted-foreground">
                              Withdrawn: {formatUtcTimestamp(currentRegistration.withdrawnAt)}
                              {currentRegistration.withdrawalReason
                                ? ` — ${currentRegistration.withdrawalReason}`
                                : ''}
                            </p>
                          ) : null}
                          {currentRegistration.status === 'REGISTERED' &&
                          (competition.status === 'PUBLISHED' ||
                            competition.status === 'COMPLETED') ? (
                            <div className="pt-2">
                              <Button variant="outline" size="sm" asChild>
                                <Link
                                  href={`/competitions/${encodeURIComponent(competition.slug)}/submission`}
                                >
                                  {competition.status === 'COMPLETED'
                                    ? 'View Submission'
                                    : 'Manage Submission'}
                                </Link>
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          You are not currently registered for this competition.
                        </p>
                      )}

                      {currentRegistration?.status === 'DISQUALIFIED' ? (
                        <p className="text-sm text-muted-foreground">
                          Disqualified participations cannot re-register for this competition.
                        </p>
                      ) : !isRegistrationWindowOpen ? (
                        <p className="text-sm text-muted-foreground">
                          Registration actions are closed (current phase: {competition.phase}).
                        </p>
                      ) : currentRegistration?.status === 'REGISTERED' ? (
                        <div className="space-y-3 border-t border-border pt-4">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="withdrawal-reason"
                              className="text-xs font-medium text-foreground"
                            >
                              Withdrawal reason (optional)
                            </label>
                            <Input
                              id="withdrawal-reason"
                              value={withdrawReason}
                              maxLength={MAX_WITHDRAWAL_REASON_LENGTH}
                              disabled={isMutating}
                              placeholder="Optional reason for withdrawing..."
                              onChange={(event) => setWithdrawReason(event.target.value)}
                            />
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isMutating}
                            onClick={() => void handleWithdraw()}
                          >
                            {isMutating ? 'Withdrawing...' : 'Withdraw Registration'}
                          </Button>
                        </div>
                      ) : (
                        <div>
                          <Button
                            type="button"
                            disabled={isMutating}
                            onClick={() => void handleRegister()}
                          >
                            {isMutating ? 'Registering...' : 'Register for Competition'}
                          </Button>
                        </div>
                      )}
                      {competition.participationMode === 'BOTH' &&
                      competition.status === 'PUBLISHED' ? (
                        <div className="border-t border-border pt-3">
                          <Button variant="outline" size="sm" asChild>
                            <Link
                              href={`/competitions/${encodeURIComponent(competition.slug)}/team`}
                            >
                              Manage Team
                            </Link>
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      </main>
    </AppShell>
  );
}
