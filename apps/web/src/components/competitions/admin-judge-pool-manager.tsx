'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Search, UserMinus, UserPlus, Users } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import {
  addAdminCompetitionJudge,
  type AdminCompetitionSummary,
  type CompetitionJudgeItem,
  getAdminCompetitionById,
  listAdminCompetitionJudges,
  listEligibleAdminJudges,
  type ListEligibleJudgesResponse,
  removeAdminCompetitionJudge,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminJudgePoolManagerProps {
  competitionId: string;
}

type PoolLoadState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      competition: AdminCompetitionSummary;
      judges: CompetitionJudgeItem[];
    };

type CandidatesLoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: ListEligibleJudgesResponse };

const MAX_REMOVE_REASON_LENGTH = 500;
const CANDIDATE_PAGE_SIZE = 10;

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function AdminJudgePoolContent({ competitionId }: AdminJudgePoolManagerProps) {
  const [poolState, setPoolState] = React.useState<PoolLoadState>({ status: 'loading' });
  const [candidatesState, setCandidatesState] = React.useState<CandidatesLoadState>({
    status: 'idle',
  });
  const [searchInput, setSearchInput] = React.useState('');
  const [appliedSearch, setAppliedSearch] = React.useState('');
  const [candidatePage, setCandidatePage] = React.useState(1);

  const [notice, setNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [addingUserId, setAddingUserId] = React.useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = React.useState<CompetitionJudgeItem | null>(null);
  const [removeReason, setRemoveReason] = React.useState('');
  const [removeDialogError, setRemoveDialogError] = React.useState<string | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  const loadCandidates = React.useCallback(
    async (targetSearch: string, targetPage: number) => {
      setCandidatesState({ status: 'loading' });
      try {
        const data = await listEligibleAdminJudges(competitionId, {
          search: targetSearch,
          page: targetPage,
          limit: CANDIDATE_PAGE_SIZE,
        });
        setCandidatesState({ status: 'ready', data });
      } catch (error) {
        setCandidatesState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [competitionId],
  );

  const loadWorkspace = React.useCallback(
    async (targetSearch: string, targetPage: number) => {
      try {
        const [competition, pool] = await Promise.all([
          getAdminCompetitionById(competitionId),
          listAdminCompetitionJudges(competitionId),
        ]);
        setPoolState({ status: 'ready', competition, judges: pool.judges });
        if (competition.status === 'DRAFT' || competition.status === 'PUBLISHED') {
          await loadCandidates(targetSearch, targetPage);
        } else {
          setCandidatesState({ status: 'idle' });
        }
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 403) {
          setPoolState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setPoolState({ status: 'not_found', message: getErrorMessage(error) });
          return;
        }
        setPoolState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [competitionId, loadCandidates],
  );

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      try {
        const [competition, pool] = await Promise.all([
          getAdminCompetitionById(competitionId),
          listAdminCompetitionJudges(competitionId),
        ]);
        if (cancelled) return;
        setPoolState({ status: 'ready', competition, judges: pool.judges });

        if (competition.status === 'DRAFT' || competition.status === 'PUBLISHED') {
          setCandidatesState({ status: 'loading' });
          try {
            const data = await listEligibleAdminJudges(competitionId, {
              search: '',
              page: 1,
              limit: CANDIDATE_PAGE_SIZE,
            });
            if (!cancelled) {
              setCandidatesState({ status: 'ready', data });
            }
          } catch (candidateError) {
            if (!cancelled) {
              setCandidatesState({
                status: 'error',
                message: getErrorMessage(candidateError),
              });
            }
          }
        } else {
          setCandidatesState({ status: 'idle' });
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.statusCode === 403) {
          setPoolState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setPoolState({ status: 'not_found', message: getErrorMessage(error) });
          return;
        }
        setPoolState({ status: 'error', message: getErrorMessage(error) });
      }
    }

    void runInitialLoad();

    return () => {
      cancelled = true;
    };
  }, [competitionId]);

  const handleRetry = React.useCallback(() => {
    setPoolState({ status: 'loading' });
    void loadWorkspace(appliedSearch, candidatePage);
  }, [appliedSearch, candidatePage, loadWorkspace]);

  const handleSearchSubmit = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = searchInput.trim();
      setAppliedSearch(trimmed);
      setCandidatePage(1);
      void loadCandidates(trimmed, 1);
    },
    [loadCandidates, searchInput],
  );

  const handleCandidatePageChange = React.useCallback(
    (nextPage: number) => {
      setCandidatePage(nextPage);
      void loadCandidates(appliedSearch, nextPage);
    },
    [appliedSearch, loadCandidates],
  );

  const canModifyPool =
    poolState.status === 'ready' &&
    (poolState.competition.status === 'DRAFT' || poolState.competition.status === 'PUBLISHED');

  const isMutating = addingUserId !== null || isRemoving;

  const handleAddJudge = React.useCallback(
    async (candidateUserId: string) => {
      if (isMutating || poolState.status !== 'ready' || !canModifyPool) {
        return;
      }

      setAddingUserId(candidateUserId);
      setActionError(null);
      setNotice(null);

      try {
        const result = await addAdminCompetitionJudge(competitionId, candidateUserId);
        setNotice(`Added ${result.judge.fullName} to the competition judge pool.`);
        await loadWorkspace(appliedSearch, candidatePage);
      } catch (error) {
        setActionError(getErrorMessage(error));
        if (error instanceof ApiError && error.statusCode === 409) {
          await loadWorkspace(appliedSearch, candidatePage);
        }
      } finally {
        setAddingUserId(null);
      }
    },
    [
      appliedSearch,
      canModifyPool,
      candidatePage,
      competitionId,
      isMutating,
      loadWorkspace,
      poolState.status,
    ],
  );

  const handleOpenRemoveDialog = React.useCallback((judge: CompetitionJudgeItem) => {
    setRemoveTarget(judge);
    setRemoveReason('');
    setRemoveDialogError(null);
    setActionError(null);
    setNotice(null);
  }, []);

  const handleCloseRemoveDialog = React.useCallback(() => {
    if (isRemoving) return;
    setRemoveTarget(null);
    setRemoveDialogError(null);
  }, [isRemoving]);

  const handleConfirmRemove = React.useCallback(async () => {
    if (isMutating || !removeTarget || poolState.status !== 'ready' || !canModifyPool) {
      return;
    }

    const trimmedReason = removeReason.trim();
    if (trimmedReason.length > MAX_REMOVE_REASON_LENGTH) {
      setRemoveDialogError(
        `Removal reason must not exceed ${MAX_REMOVE_REASON_LENGTH} characters.`,
      );
      return;
    }

    setIsRemoving(true);
    setRemoveDialogError(null);
    setNotice(null);

    try {
      const result = await removeAdminCompetitionJudge(
        competitionId,
        removeTarget.userId,
        trimmedReason.length > 0 ? trimmedReason : undefined,
      );
      setRemoveTarget(null);
      setRemoveReason('');
      setNotice(`Removed ${result.judge.fullName} from the competition judge pool.`);
      await loadWorkspace(appliedSearch, candidatePage);
    } catch (error) {
      setRemoveDialogError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await loadWorkspace(appliedSearch, candidatePage);
      }
    } finally {
      setIsRemoving(false);
    }
  }, [
    appliedSearch,
    canModifyPool,
    candidatePage,
    competitionId,
    isMutating,
    loadWorkspace,
    poolState.status,
    removeReason,
    removeTarget,
  ]);

  return (
    <div className="space-y-6">
      <div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/admin/competitions">Back to Admin Competitions</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Competition Administration
          </span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="th-h1">
              {poolState.status === 'ready'
                ? `${poolState.competition.title} — Judge Pool`
                : 'Competition Judge Pool'}
            </CardTitle>
            {poolState.status === 'ready' ? (
              <Badge variant={poolState.competition.status === 'COMPLETED' ? 'default' : 'outline'}>
                {poolState.competition.status}
              </Badge>
            ) : null}
          </div>
          {poolState.status === 'ready' ? (
            <CardDescription>
              {canModifyPool
                ? 'Add eligible judges or remove active pool members while the competition is DRAFT or PUBLISHED.'
                : `Judge pool changes are only allowed while the competition is DRAFT or PUBLISHED (current status: ${poolState.competition.status}).`}
            </CardDescription>
          ) : (
            <CardDescription>
              Manage competition judges and search eligible JUDGE accounts.
            </CardDescription>
          )}
        </CardHeader>
      </Card>

      {notice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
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

      {poolState.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading judge pool..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {poolState.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={poolState.message} onRetry={handleRetry} />
      ) : null}

      {poolState.status === 'not_found' ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Competition not found"
          description={poolState.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/admin/competitions">Return to Admin Competitions</Link>
            </Button>
          }
        />
      ) : null}

      {poolState.status === 'error' ? (
        <ErrorState
          title="Unable to load judge pool"
          message={poolState.message}
          onRetry={handleRetry}
        />
      ) : null}

      {poolState.status === 'ready' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="th-h2">Current Judge Pool</CardTitle>
              <CardDescription>
                {poolState.judges.filter((j) => j.status === 'ACTIVE').length} active ·{' '}
                {poolState.judges.filter((j) => j.status === 'REMOVED').length} removed (historical)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {poolState.judges.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No judges in pool yet"
                  description="Search eligible judges below to add them to this competition."
                />
              ) : (
                poolState.judges.map((judge) => (
                  <div
                    key={judge.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {judge.fullName}
                        </span>
                        <Badge variant={judge.status === 'ACTIVE' ? 'default' : 'outline'}>
                          {judge.status}
                        </Badge>
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">{judge.email}</p>
                      {judge.status === 'REMOVED' && judge.removedAt ? (
                        <p className="text-xs text-muted-foreground">
                          Removed: {formatUtcTimestamp(judge.removedAt)}
                          {judge.removedReason ? ` — ${judge.removedReason}` : ''}
                        </p>
                      ) : null}
                    </div>
                    {judge.status === 'ACTIVE' && canModifyPool ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isMutating}
                        onClick={() => handleOpenRemoveDialog(judge)}
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {canModifyPool ? (
            <Card>
              <CardHeader className="space-y-2">
                <CardTitle className="th-h2">Add Eligible Judges</CardTitle>
                <CardDescription>
                  Only ACTIVE, email-verified JUDGE accounts not already in this competition pool
                  are listed.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                  <label htmlFor="eligible-judge-search" className="sr-only">
                    Search eligible judges
                  </label>
                  <Input
                    id="eligible-judge-search"
                    value={searchInput}
                    maxLength={120}
                    placeholder="Search by name, email, or username"
                    onChange={(event) => setSearchInput(event.target.value)}
                    className="max-w-sm"
                  />
                  <Button type="submit" variant="outline" size="sm">
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    Search
                  </Button>
                </form>

                {candidatesState.status === 'loading' ? (
                  <LoadingIndicator showLabel label="Searching eligible judges..." />
                ) : null}

                {candidatesState.status === 'error' ? (
                  <ErrorState
                    title="Unable to load eligible judges"
                    message={candidatesState.message}
                    onRetry={() => void loadCandidates(appliedSearch, candidatePage)}
                  />
                ) : null}

                {candidatesState.status === 'ready' && candidatesState.data.judges.length === 0 ? (
                  <EmptyState
                    icon={<Users className="h-5 w-5" />}
                    title="No eligible judges found"
                    description={
                      appliedSearch
                        ? `No eligible JUDGE accounts match "${appliedSearch}".`
                        : 'No additional eligible JUDGE accounts are available for this competition.'
                    }
                  />
                ) : null}

                {candidatesState.status === 'ready' && candidatesState.data.judges.length > 0 ? (
                  <div className="space-y-3">
                    {candidatesState.data.judges.map((candidate) => (
                      <div
                        key={candidate.userId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-foreground">
                            {candidate.fullName}
                            {candidate.username ? (
                              <span className="ml-2 font-mono text-xs text-muted-foreground">
                                @{candidate.username}
                              </span>
                            ) : null}
                          </p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {candidate.email}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isMutating}
                          onClick={() => void handleAddJudge(candidate.userId)}
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          {addingUserId === candidate.userId ? 'Adding...' : 'Add Judge'}
                        </Button>
                      </div>
                    ))}

                    {candidatesState.data.pagination.totalPages > 1 ? (
                      <div className="flex items-center justify-between border-t border-border pt-3">
                        <span className="text-xs text-muted-foreground">
                          Page {candidatesState.data.pagination.page} of{' '}
                          {candidatesState.data.pagination.totalPages}
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={candidatesState.data.pagination.page <= 1}
                            onClick={() =>
                              handleCandidatePageChange(candidatesState.data.pagination.page - 1)
                            }
                          >
                            Previous
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={
                              candidatesState.data.pagination.page >=
                              candidatesState.data.pagination.totalPages
                            }
                            onClick={() =>
                              handleCandidatePageChange(candidatesState.data.pagination.page + 1)
                            }
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) handleCloseRemoveDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Judge from Pool</DialogTitle>
            <DialogDescription>
              Removing {removeTarget?.fullName} from the judge pool will mark their active
              submission assignments—including completed ones—as REMOVED. Removal is blocked if any
              assigned submission would drop below 2 active judges.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="remove-judge-reason" className="text-xs font-medium text-foreground">
                Removal reason (optional, max 500 characters)
              </label>
              <Textarea
                id="remove-judge-reason"
                value={removeReason}
                maxLength={MAX_REMOVE_REASON_LENGTH}
                disabled={isRemoving}
                placeholder="Optional reason for removing this judge"
                onChange={(event) => setRemoveReason(event.target.value)}
              />
            </div>

            {removeDialogError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {removeDialogError}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isRemoving}
              onClick={handleCloseRemoveDialog}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isRemoving} onClick={() => void handleConfirmRemove()}>
              {isRemoving ? 'Removing...' : 'Confirm Removal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminJudgePoolManager({ competitionId }: AdminJudgePoolManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard
          roles={['ADMIN', 'SUPER_ADMIN']}
          permissions={['admin:access', 'competition:manage']}
        >
          <AdminJudgePoolContent competitionId={competitionId} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
