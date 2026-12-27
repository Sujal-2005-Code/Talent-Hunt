'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, FileText, Lock, RotateCcw } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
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
  type AdminCompetitionSubmissionListItem,
  type AdminCompetitionSubmissionsListResponse,
  type AdminSubmissionStatus,
  listAdminCompetitionSubmissions,
  lockAdminCompetitionSubmissions,
  type LockCompetitionSubmissionsResponse,
  reopenAdminCompetitionSubmission,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminSubmissionsManagerProps {
  competitionId: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      data: AdminCompetitionSubmissionsListResponse;
      evaluatedAtMs: number;
    };

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: '' | AdminSubmissionStatus;
  label: string;
}> = [
  { value: '', label: 'All statuses' },
  { value: 'DRAFT', label: 'DRAFT' },
  { value: 'SUBMITTED', label: 'SUBMITTED' },
  { value: 'LOCKED', label: 'LOCKED' },
  { value: 'DISQUALIFIED', label: 'DISQUALIFIED' },
];

const MAX_REOPEN_REASON_LENGTH = 500;

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function parseReopenUntilToIso(
  rawValue: string,
  judgingStartIso: string,
  nowMs: number,
): { iso: string | null; error: string | null } {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { iso: null, error: 'Reopen deadline is required.' };
  }

  const hasExplicitTimezone = /(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/i.test(trimmed);
  const candidate = hasExplicitTimezone ? trimmed : `${trimmed}Z`;
  const parsed = new Date(candidate);

  if (Number.isNaN(parsed.getTime())) {
    return {
      iso: null,
      error: 'Enter a valid UTC or ISO-8601 datetime (for example, 2026-12-26T10:00Z).',
    };
  }

  if (parsed.getTime() <= nowMs) {
    return { iso: null, error: 'Reopen deadline must be in the future.' };
  }

  const judgingStartMs = new Date(judgingStartIso).getTime();
  if (!Number.isNaN(judgingStartMs) && parsed.getTime() > judgingStartMs) {
    return { iso: null, error: 'Reopen deadline cannot be later than judgingStart.' };
  }

  return { iso: parsed.toISOString(), error: null };
}

function AdminSubmissionsContent({ competitionId }: AdminSubmissionsManagerProps) {
  const [statusFilter, setStatusFilter] = React.useState<'' | AdminSubmissionStatus>('');
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });
  const [isLocking, setIsLocking] = React.useState(false);
  const [lockConfirmOpen, setLockConfirmOpen] = React.useState(false);
  const [lockResult, setLockResult] = React.useState<LockCompetitionSubmissionsResponse | null>(
    null,
  );
  const [lockError, setLockError] = React.useState<string | null>(null);

  const [reopenTarget, setReopenTarget] = React.useState<AdminCompetitionSubmissionListItem | null>(
    null,
  );
  const [reopenReason, setReopenReason] = React.useState('');
  const [reopenUntilInput, setReopenUntilInput] = React.useState('');
  const [isReopening, setIsReopening] = React.useState(false);
  const [reopenDialogError, setReopenDialogError] = React.useState<string | null>(null);
  const [reopenNotice, setReopenNotice] = React.useState<string | null>(null);

  const fetchSubmissions = React.useCallback(
    async (targetPage: number, targetStatus: '' | AdminSubmissionStatus) => {
      try {
        const data = await listAdminCompetitionSubmissions(competitionId, {
          page: targetPage,
          limit: 20,
          ...(targetStatus ? { status: targetStatus } : {}),
        });
        setState({ status: 'ready', data, evaluatedAtMs: Date.now() });
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 403) {
          setState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setState({ status: 'not_found', message: getErrorMessage(error) });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [competitionId],
  );

  React.useEffect(() => {
    let cancelled = false;
    listAdminCompetitionSubmissions(competitionId, {
      page,
      limit: 20,
      ...(statusFilter ? { status: statusFilter } : {}),
    })
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data, evaluatedAtMs: Date.now() });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          if (error instanceof ApiError && error.statusCode === 403) {
            setState({ status: 'forbidden', message: getErrorMessage(error) });
            return;
          }
          if (error instanceof ApiError && error.statusCode === 404) {
            setState({ status: 'not_found', message: getErrorMessage(error) });
            return;
          }
          setState({ status: 'error', message: getErrorMessage(error) });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [competitionId, page, statusFilter]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void fetchSubmissions(page, statusFilter);
  }, [fetchSubmissions, page, statusFilter]);

  const handleStatusChange = React.useCallback((nextStatus: '' | AdminSubmissionStatus) => {
    setState({ status: 'loading' });
    setPage(1);
    setStatusFilter(nextStatus);
  }, []);

  const handlePageChange = React.useCallback((nextPage: number) => {
    setState({ status: 'loading' });
    setPage(nextPage);
  }, []);

  const judgingStartMs =
    state.status === 'ready' ? new Date(state.data.competition.judgingStart).getTime() : Number.NaN;
  const isPublished = state.status === 'ready' && state.data.competition.status === 'PUBLISHED';
  const hasJudgingStarted =
    state.status === 'ready' &&
    !Number.isNaN(judgingStartMs) &&
    state.evaluatedAtMs >= judgingStartMs;
  const canLockSubmissions = isPublished && hasJudgingStarted;

  const handleConfirmLock = React.useCallback(async () => {
    if (isLocking || state.status !== 'ready' || !canLockSubmissions) {
      return;
    }

    setIsLocking(true);
    setLockError(null);
    setLockResult(null);
    setReopenNotice(null);

    try {
      const result = await lockAdminCompetitionSubmissions(competitionId);
      setLockResult(result);
      setLockConfirmOpen(false);
      await fetchSubmissions(page, statusFilter);
    } catch (error) {
      setLockConfirmOpen(false);
      setLockError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await fetchSubmissions(page, statusFilter);
      }
    } finally {
      setIsLocking(false);
    }
  }, [
    canLockSubmissions,
    competitionId,
    fetchSubmissions,
    isLocking,
    page,
    state.status,
    statusFilter,
  ]);

  const canReopenBeforeJudging =
    isPublished &&
    state.status === 'ready' &&
    !Number.isNaN(judgingStartMs) &&
    state.evaluatedAtMs < judgingStartMs;

  const isSubmissionReopenable = React.useCallback(
    (submission: AdminCompetitionSubmissionListItem) => {
      if (!canReopenBeforeJudging) return false;
      if (submission.status !== 'SUBMITTED') return false;
      if (submission.registration.status !== 'REGISTERED') return false;
      if (
        submission.registration.registrationType === 'TEAM' &&
        submission.registration.team?.status !== 'REGISTERED'
      ) {
        return false;
      }
      return true;
    },
    [canReopenBeforeJudging],
  );

  const handleOpenReopenDialog = React.useCallback(
    (submission: AdminCompetitionSubmissionListItem) => {
      setReopenTarget(submission);
      setReopenReason('');
      setReopenUntilInput('');
      setReopenDialogError(null);
      setReopenNotice(null);
    },
    [],
  );

  const handleCloseReopenDialog = React.useCallback(() => {
    if (isReopening) return;
    setReopenTarget(null);
    setReopenDialogError(null);
  }, [isReopening]);

  const handleConfirmReopen = React.useCallback(async () => {
    if (
      isReopening ||
      !reopenTarget ||
      state.status !== 'ready' ||
      !isSubmissionReopenable(reopenTarget)
    ) {
      return;
    }

    const trimmedReason = reopenReason.trim();
    if (trimmedReason.length < 1) {
      setReopenDialogError('Reopen reason is required.');
      return;
    }
    if (trimmedReason.length > MAX_REOPEN_REASON_LENGTH) {
      setReopenDialogError(`Reopen reason must not exceed ${MAX_REOPEN_REASON_LENGTH} characters.`);
      return;
    }

    const parsedDeadline = parseReopenUntilToIso(
      reopenUntilInput,
      state.data.competition.judgingStart,
      Date.now(),
    );
    if (parsedDeadline.error || !parsedDeadline.iso) {
      setReopenDialogError(parsedDeadline.error ?? 'Invalid reopen deadline.');
      return;
    }

    setIsReopening(true);
    setReopenDialogError(null);
    setReopenNotice(null);

    try {
      const response = await reopenAdminCompetitionSubmission(competitionId, reopenTarget.id, {
        reason: trimmedReason,
        reopenUntil: parsedDeadline.iso,
      });
      setReopenTarget(null);
      setReopenReason('');
      setReopenUntilInput('');
      setReopenNotice(
        `Submission "${response.submission.title}" reopened until ${
          response.submission.reopenUntil
            ? formatUtcTimestamp(response.submission.reopenUntil)
            : formatUtcTimestamp(parsedDeadline.iso)
        }.`,
      );
      await fetchSubmissions(page, statusFilter);
    } catch (error) {
      setReopenDialogError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await fetchSubmissions(page, statusFilter);
      }
    } finally {
      setIsReopening(false);
    }
  }, [
    competitionId,
    fetchSubmissions,
    isReopening,
    isSubmissionReopenable,
    page,
    reopenReason,
    reopenTarget,
    reopenUntilInput,
    state,
    statusFilter,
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
            <CardTitle className="th-h1">Competition Submissions</CardTitle>
            {state.status === 'ready' ? (
              <Badge
                variant={state.data.competition.status === 'COMPLETED' ? 'default' : 'outline'}
              >
                {state.data.competition.status}
              </Badge>
            ) : null}
          </div>
          {state.status === 'ready' ? (
            <CardDescription>
              Competition ID: <span className="font-mono">{state.data.competition.id}</span> ·
              Judging starts: {formatUtcTimestamp(state.data.competition.judgingStart)}
            </CardDescription>
          ) : (
            <CardDescription>
              Review submitted drafts, locked entries, and participant registration status.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-4 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="admin-submissions-status-filter" className="text-xs font-medium">
                Filter by status
              </label>
              <select
                id="admin-submissions-status-filter"
                value={statusFilter}
                onChange={(event) =>
                  handleStatusChange(event.target.value as '' | AdminSubmissionStatus)
                }
                className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {STATUS_FILTER_OPTIONS.map((option) => (
                  <option key={option.value || 'all'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {state.status === 'ready' ? (
              <div className="flex flex-col items-start gap-1.5 sm:items-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canLockSubmissions || isLocking}
                  onClick={() => {
                    setLockError(null);
                    setLockConfirmOpen(true);
                  }}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  {isLocking ? 'Locking...' : 'Lock Eligible Submissions'}
                </Button>
                {!isPublished ? (
                  <span className="text-xs text-muted-foreground">
                    Bulk locking is only available while the competition is PUBLISHED.
                  </span>
                ) : !hasJudgingStarted ? (
                  <span className="text-xs text-muted-foreground">
                    Bulk locking becomes available at judgingStart.
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {lockResult ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium">Eligible submissions locked.</p>
            <p className="text-xs text-muted-foreground">
              Locked: {lockResult.lockedCount} · Already locked:{' '}
              {lockResult.skippedAlreadyLockedCount} · Unsubmitted drafts skipped:{' '}
              {lockResult.unsubmittedDraftCount} · Excluded: {lockResult.excludedCount} · Locked at:{' '}
              {formatUtcTimestamp(lockResult.lockedAt)}
            </p>
          </div>
        </div>
      ) : null}

      {reopenNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{reopenNotice}</span>
        </div>
      ) : null}

      {lockError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
        >
          {lockError}
        </div>
      ) : null}

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading submissions..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {state.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={state.message} onRetry={handleRetry} />
      ) : null}

      {state.status === 'not_found' ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="Competition not found"
          description={state.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/admin/competitions">Return to Admin Competitions</Link>
            </Button>
          }
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load submissions"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' && state.data.submissions.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No submissions found"
          description={
            statusFilter
              ? `No submissions match the ${statusFilter} status filter.`
              : 'No participant submissions have been created for this competition yet.'
          }
        />
      ) : null}

      {state.status === 'ready' && state.data.submissions.length > 0 ? (
        <div className="space-y-4">
          <div className="space-y-3">
            {state.data.submissions.map((submission) => (
              <Card key={submission.id}>
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={submission.status === 'LOCKED' ? 'default' : 'outline'}>
                        {submission.status}
                      </Badge>
                      <Badge variant="outline">{submission.registration.registrationType}</Badge>
                      <Badge variant="outline">
                        Registration: {submission.registration.status}
                      </Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        v{submission.currentVersion}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground">{submission.id}</span>
                  </div>
                  <CardTitle className="th-h3">{submission.title}</CardTitle>
                  <CardDescription>
                    {submission.registration.registrationType === 'TEAM' &&
                    submission.registration.team
                      ? `Team: ${submission.registration.team.name} (${submission.registration.team.status})`
                      : submission.registration.participant
                        ? `Participant: ${submission.registration.participant.displayName}${
                            submission.registration.participant.username
                              ? ` (@${submission.registration.participant.username})`
                              : ''
                          }`
                        : 'Participant unavailable'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>
                      Submitted:{' '}
                      {submission.submittedAt
                        ? formatUtcTimestamp(submission.submittedAt)
                        : 'Not submitted'}
                    </span>
                    {submission.reopenUntil ? (
                      <span>Reopen until: {formatUtcTimestamp(submission.reopenUntil)}</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submission.id)}/judges`}
                      >
                        Manage Judges
                      </Link>
                    </Button>
                    <Button type="button" variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submission.id)}/scores`}
                      >
                        Scores
                      </Link>
                    </Button>
                    {isSubmissionReopenable(submission) ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isReopening || isLocking}
                        onClick={() => handleOpenReopenDialog(submission)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Reopen
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {state.data.pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">
                Page {state.data.pagination.page} of {state.data.pagination.totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={state.data.pagination.page <= 1}
                  onClick={() => handlePageChange(state.data.pagination.page - 1)}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={state.data.pagination.page >= state.data.pagination.totalPages}
                  onClick={() => handlePageChange(state.data.pagination.page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <Dialog
        open={lockConfirmOpen}
        onOpenChange={(open) => !isLocking && setLockConfirmOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Bulk Submission Lock</DialogTitle>
            <DialogDescription>
              Locking permanently freezes eligible SUBMITTED entries for judging. Unsubmitted DRAFT
              entries, already LOCKED entries, and disqualified or ineligible entries will be
              skipped.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isLocking}
              onClick={() => setLockConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isLocking} onClick={() => void handleConfirmLock()}>
              {isLocking ? 'Locking...' : 'Confirm & Lock'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reopenTarget !== null}
        onOpenChange={(open) => {
          if (!open) handleCloseReopenDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen Submission Draft</DialogTitle>
            <DialogDescription>
              Reopening returns &ldquo;{reopenTarget?.title}&rdquo; to DRAFT until the specified
              deadline (at or before judgingStart).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {state.status === 'ready' ? (
              <p className="text-xs text-muted-foreground">
                Judging starts (latest allowed deadline):{' '}
                {formatUtcTimestamp(state.data.competition.judgingStart)}
              </p>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="reopen-reason-input" className="text-xs font-medium text-foreground">
                Reason (required, 1–500 characters)
              </label>
              <Textarea
                id="reopen-reason-input"
                value={reopenReason}
                maxLength={MAX_REOPEN_REASON_LENGTH}
                disabled={isReopening}
                placeholder="Explain why this submission is being reopened"
                onChange={(event) => setReopenReason(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reopen-until-input" className="text-xs font-medium text-foreground">
                Reopen until (UTC, or ISO-8601 with explicit timezone offset)
              </label>
              <Input
                id="reopen-until-input"
                type="text"
                value={reopenUntilInput}
                disabled={isReopening}
                placeholder="2026-12-26T10:00Z"
                onChange={(event) => setReopenUntilInput(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                If no timezone offset is included, the entered datetime is interpreted in UTC.
              </p>
            </div>

            {reopenDialogError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {reopenDialogError}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isReopening}
              onClick={handleCloseReopenDialog}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isReopening} onClick={() => void handleConfirmReopen()}>
              {isReopening ? 'Reopening...' : 'Confirm & Reopen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminSubmissionsManager({ competitionId }: AdminSubmissionsManagerProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'competition:manage']}
      >
        <AdminSubmissionsContent competitionId={competitionId} />
      </RoleGuard>
    </main>
  );
}
