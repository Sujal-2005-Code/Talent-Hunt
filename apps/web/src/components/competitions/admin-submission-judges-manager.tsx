'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, ShieldAlert, UserMinus, UserPlus, Users } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import {
  type AdminCompetitionSubmissionListItem,
  type AdminCompetitionSummary,
  type AdminSubmissionJudgeAssignmentItem,
  assignAdminSubmissionJudge,
  type CompetitionJudgeItem,
  getAdminCompetitionById,
  listAdminCompetitionJudges,
  listAdminCompetitionSubmissions,
  listAdminSubmissionJudgeAssignments,
  type ListSubmissionJudgeAssignmentsResponse,
  removeAdminSubmissionJudge,
  type SubmissionJudgeAssignmentStatus,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminSubmissionJudgesManagerProps {
  competitionId: string;
  submissionId: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      competition: AdminCompetitionSummary;
      submission: AdminCompetitionSubmissionListItem | null;
      assignmentsData: ListSubmissionJudgeAssignmentsResponse;
      poolJudges: CompetitionJudgeItem[];
      evaluatedAtMs: number;
    };

const MAX_REMOVE_REASON_LENGTH = 500;
const ACTIVE_ASSIGNMENT_STATUSES = new Set<SubmissionJudgeAssignmentStatus>([
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
]);

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

async function findAdminSubmissionById(
  competitionId: string,
  submissionId: string,
): Promise<AdminCompetitionSubmissionListItem | null> {
  const firstPage = await listAdminCompetitionSubmissions(competitionId, {
    page: 1,
    limit: 50,
  });
  const directMatch = firstPage.submissions.find((item) => item.id === submissionId);
  if (directMatch) {
    return directMatch;
  }

  const totalPages = firstPage.pagination.totalPages;
  for (let currentPage = 2; currentPage <= totalPages; currentPage += 1) {
    const nextPage = await listAdminCompetitionSubmissions(competitionId, {
      page: currentPage,
      limit: 50,
    });
    const match = nextPage.submissions.find((item) => item.id === submissionId);
    if (match) {
      return match;
    }
  }

  return null;
}

function getAssignmentDisabledReason(
  competition: AdminCompetitionSummary,
  submission: AdminCompetitionSubmissionListItem | null,
  evaluatedAtMs: number,
): string | null {
  if (competition.status !== 'PUBLISHED') {
    return `Judge assignment is disabled because the competition is ${competition.status} (must be PUBLISHED).`;
  }

  if (!submission) {
    return 'Judge assignment is disabled because the submission status could not be confirmed as LOCKED.';
  }

  if (submission.status !== 'LOCKED') {
    return `Judge assignment is disabled because the submission is ${submission.status} (must be LOCKED).`;
  }

  const judgingStartMs = new Date(competition.judgingStart).getTime();
  const judgingEndMs = new Date(competition.judgingEnd).getTime();

  if (!Number.isNaN(judgingStartMs) && evaluatedAtMs < judgingStartMs) {
    return `Judge assignment opens when judging starts (${formatUtcTimestamp(competition.judgingStart)}).`;
  }

  if (!Number.isNaN(judgingEndMs) && evaluatedAtMs >= judgingEndMs) {
    return `Judge assignment is closed because the judging window ended (${formatUtcTimestamp(competition.judgingEnd)}).`;
  }

  return null;
}

function AdminSubmissionJudgesContent({
  competitionId,
  submissionId,
}: AdminSubmissionJudgesManagerProps) {
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });
  const [notice, setNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [assigningJudgeUserId, setAssigningJudgeUserId] = React.useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = React.useState<AdminSubmissionJudgeAssignmentItem | null>(
    null,
  );
  const [removeReason, setRemoveReason] = React.useState('');
  const [replacementJudgeUserId, setReplacementJudgeUserId] = React.useState('');
  const [removeDialogError, setRemoveDialogError] = React.useState<string | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  const loadWorkspace = React.useCallback(async () => {
    try {
      const [competition, assignmentsData, pool, submission] = await Promise.all([
        getAdminCompetitionById(competitionId),
        listAdminSubmissionJudgeAssignments(competitionId, submissionId),
        listAdminCompetitionJudges(competitionId),
        findAdminSubmissionById(competitionId, submissionId),
      ]);

      setState({
        status: 'ready',
        competition,
        submission,
        assignmentsData,
        poolJudges: pool.judges,
        evaluatedAtMs: Date.now(),
      });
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
  }, [competitionId, submissionId]);

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      try {
        const [competition, assignmentsData, pool, submission] = await Promise.all([
          getAdminCompetitionById(competitionId),
          listAdminSubmissionJudgeAssignments(competitionId, submissionId),
          listAdminCompetitionJudges(competitionId),
          findAdminSubmissionById(competitionId, submissionId),
        ]);
        if (cancelled) return;
        setState({
          status: 'ready',
          competition,
          submission,
          assignmentsData,
          poolJudges: pool.judges,
          evaluatedAtMs: Date.now(),
        });
      } catch (error) {
        if (cancelled) return;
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
    }

    void runInitialLoad();

    return () => {
      cancelled = true;
    };
  }, [competitionId, submissionId]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void loadWorkspace();
  }, [loadWorkspace]);

  const isMutating = assigningJudgeUserId !== null || isRemoving;

  const readyDerived = React.useMemo(() => {
    if (state.status !== 'ready') {
      return null;
    }

    const activeAssignments = state.assignmentsData.assignments.filter((item) =>
      ACTIVE_ASSIGNMENT_STATUSES.has(item.status),
    );
    const historicalAssignments = state.assignmentsData.assignments.filter(
      (item) => !ACTIVE_ASSIGNMENT_STATUSES.has(item.status),
    );

    const priorJudgeUserIds = new Set(
      state.assignmentsData.assignments.map((item) => item.judgeUserId),
    );
    const priorCompetitionJudgeIds = new Set(
      state.assignmentsData.assignments.map((item) => item.competitionJudgeId),
    );

    const eligiblePoolCandidates = state.poolJudges.filter(
      (judge) =>
        judge.status === 'ACTIVE' &&
        !priorJudgeUserIds.has(judge.userId) &&
        !priorCompetitionJudgeIds.has(judge.id),
    );

    const assignmentDisabledReason = getAssignmentDisabledReason(
      state.competition,
      state.submission,
      state.evaluatedAtMs,
    );
    const canAssign = assignmentDisabledReason === null;
    const canReplaceOnRemove =
      state.competition.status === 'PUBLISHED' && state.submission?.status === 'LOCKED';

    return {
      activeAssignments,
      historicalAssignments,
      eligiblePoolCandidates,
      assignmentDisabledReason,
      canAssign,
      canReplaceOnRemove,
    };
  }, [state]);

  const handleAssignJudge = React.useCallback(
    async (judge: CompetitionJudgeItem) => {
      if (isMutating || state.status !== 'ready' || !readyDerived?.canAssign) {
        return;
      }

      setAssigningJudgeUserId(judge.userId);
      setActionError(null);
      setNotice(null);

      try {
        const result = await assignAdminSubmissionJudge(competitionId, submissionId, judge.userId);
        setNotice(
          `Assigned ${judge.fullName} to this submission (${result.activeJudgeCount} active judge${result.activeJudgeCount === 1 ? '' : 's'}).`,
        );
        await loadWorkspace();
      } catch (error) {
        setActionError(getErrorMessage(error));
        if (error instanceof ApiError && error.statusCode === 409) {
          await loadWorkspace();
        }
      } finally {
        setAssigningJudgeUserId(null);
      }
    },
    [competitionId, isMutating, loadWorkspace, readyDerived?.canAssign, state.status, submissionId],
  );

  const handleOpenRemoveDialog = React.useCallback(
    (assignment: AdminSubmissionJudgeAssignmentItem) => {
      setRemoveTarget(assignment);
      setRemoveReason('');
      setReplacementJudgeUserId('');
      setRemoveDialogError(null);
      setActionError(null);
      setNotice(null);
    },
    [],
  );

  const handleCloseRemoveDialog = React.useCallback(() => {
    if (isRemoving) return;
    setRemoveTarget(null);
    setRemoveDialogError(null);
  }, [isRemoving]);

  const handleConfirmRemove = React.useCallback(async () => {
    if (isMutating || !removeTarget || state.status !== 'ready') {
      return;
    }

    const trimmedReason = removeReason.trim();
    if (trimmedReason.length > MAX_REMOVE_REASON_LENGTH) {
      setRemoveDialogError(
        `Removal reason must not exceed ${MAX_REMOVE_REASON_LENGTH} characters.`,
      );
      return;
    }

    const trimmedReplacement = replacementJudgeUserId.trim();

    setIsRemoving(true);
    setRemoveDialogError(null);
    setNotice(null);

    try {
      const result = await removeAdminSubmissionJudge(
        competitionId,
        submissionId,
        removeTarget.judgeUserId,
        {
          ...(trimmedReason.length > 0 ? { reason: trimmedReason } : {}),
          ...(trimmedReplacement.length > 0 ? { replacementJudgeUserId: trimmedReplacement } : {}),
        },
      );

      const replacementJudge = trimmedReplacement
        ? state.poolJudges.find((j) => j.userId === trimmedReplacement)
        : undefined;

      setRemoveTarget(null);
      setRemoveReason('');
      setReplacementJudgeUserId('');
      setNotice(
        result.replacementAssignment
          ? `Removed ${removeTarget.judgeFullName} and assigned ${replacementJudge?.fullName ?? result.replacementAssignment.judgeUserId} as replacement.`
          : `Removed ${removeTarget.judgeFullName} from this submission.`,
      );
      await loadWorkspace();
    } catch (error) {
      setRemoveDialogError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await loadWorkspace();
      }
    } finally {
      setIsRemoving(false);
    }
  }, [
    competitionId,
    isMutating,
    loadWorkspace,
    removeReason,
    removeTarget,
    replacementJudgeUserId,
    state,
    submissionId,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href={`/admin/competitions/${encodeURIComponent(competitionId)}/submissions`}>
            Back to Submissions
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/admin/competitions/${encodeURIComponent(competitionId)}/judges`}>
            Manage Judge Pool
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Submission Judge Assignments
          </span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="th-h1">
              {state.status === 'ready'
                ? `${state.submission?.title ?? state.assignmentsData.submissionId} — Judges`
                : 'Submission Judge Assignments'}
            </CardTitle>
            {state.status === 'ready' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Competition: {state.competition.status}</Badge>
                {state.submission ? (
                  <Badge variant={state.submission.status === 'LOCKED' ? 'default' : 'outline'}>
                    Submission: {state.submission.status}
                  </Badge>
                ) : null}
                <Badge variant={state.assignmentsData.meetsMinimumJudges ? 'default' : 'outline'}>
                  {state.assignmentsData.meetsMinimumJudges
                    ? `Minimum met (${state.assignmentsData.activeJudgeCount}/${state.assignmentsData.minimumRequiredJudges}+)`
                    : `Below minimum (${state.assignmentsData.activeJudgeCount}/${state.assignmentsData.minimumRequiredJudges})`}
                </Badge>
              </div>
            ) : null}
          </div>
          {state.status === 'ready' ? (
            <CardDescription className="space-y-1">
              <span className="block">
                Competition: {state.competition.title} · Submission ID:{' '}
                <span className="font-mono">{state.assignmentsData.submissionId}</span>
              </span>
              <span className="block">
                Judging window: {formatUtcTimestamp(state.competition.judgingStart)} to{' '}
                {formatUtcTimestamp(state.competition.judgingEnd)}
              </span>
            </CardDescription>
          ) : (
            <CardDescription>
              Review active and historical judge assignments, assign eligible pool judges, or remove
              and replace assigned judges.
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

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading submission judge assignments..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {state.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={state.message} onRetry={handleRetry} />
      ) : null}

      {state.status === 'not_found' ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Submission or competition not found"
          description={state.message}
          action={
            <Button variant="outline" asChild>
              <Link href={`/admin/competitions/${encodeURIComponent(competitionId)}/submissions`}>
                Return to Submissions
              </Link>
            </Button>
          }
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load judge assignments"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' && readyDerived ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Active Judges</CardDescription>
                <CardTitle className="th-h2">{state.assignmentsData.activeJudgeCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Minimum Required</CardDescription>
                <CardTitle className="th-h2">
                  {state.assignmentsData.minimumRequiredJudges}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Historical (Removed / Recused)</CardDescription>
                <CardTitle className="th-h2">{readyDerived.historicalAssignments.length}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="th-h2">
                Current Assignments ({readyDerived.activeAssignments.length})
              </CardTitle>
              <CardDescription>
                Judges in ASSIGNED, IN_PROGRESS, or COMPLETED status count toward the minimum of{' '}
                {state.assignmentsData.minimumRequiredJudges}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {readyDerived.activeAssignments.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No active judge assignments"
                  description="Assign at least 2 eligible judges from the active competition judge pool."
                />
              ) : (
                readyDerived.activeAssignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {assignment.judgeFullName}
                        </span>
                        <Badge variant="default">{assignment.status}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {assignment.judgeEmail} · Judge ID:{' '}
                        <span className="font-mono">{assignment.judgeUserId}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Assigned: {formatUtcTimestamp(assignment.createdAt)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isMutating}
                      onClick={() => handleOpenRemoveDialog(assignment)}
                    >
                      <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="th-h2">
                Assign from Active Judge Pool ({readyDerived.eligiblePoolCandidates.length})
              </CardTitle>
              <CardDescription>
                Judges with any prior assignment (including REMOVED or RECUSED) to this submission
                cannot be re-assigned. Conflict-of-interest checks are enforced on submission.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {readyDerived.assignmentDisabledReason ? (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{readyDerived.assignmentDisabledReason}</span>
                </div>
              ) : null}

              {readyDerived.eligiblePoolCandidates.length === 0 ? (
                <EmptyState
                  icon={<UserPlus className="h-5 w-5" />}
                  title="No eligible pool judges available"
                  description="All active pool judges are already assigned or previously assigned to this submission. Add more judges in the competition judge pool if needed."
                />
              ) : (
                <div className="space-y-2">
                  {readyDerived.eligiblePoolCandidates.map((judge) => (
                    <div
                      key={judge.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {judge.fullName}
                          </span>
                          <Badge variant="outline">Pool: {judge.status}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {judge.email} · User ID: <span className="font-mono">{judge.userId}</span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!readyDerived.canAssign || isMutating}
                        onClick={() => void handleAssignJudge(judge)}
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        {assigningJudgeUserId === judge.userId ? 'Assigning...' : 'Assign'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {readyDerived.historicalAssignments.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="th-h2">
                  Historical Assignments ({readyDerived.historicalAssignments.length})
                </CardTitle>
                <CardDescription>
                  Removed and recused assignments are retained for audit history and cannot be
                  re-assigned to this submission.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {readyDerived.historicalAssignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {assignment.judgeFullName}
                        </span>
                        <Badge variant="outline">{assignment.status}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {assignment.judgeEmail} · Judge ID:{' '}
                        <span className="font-mono">{assignment.judgeUserId}</span>
                      </p>
                      {assignment.removedAt ? (
                        <p className="text-xs text-muted-foreground">
                          Updated: {formatUtcTimestamp(assignment.removedAt)}
                          {assignment.removedReason ? ` · Reason: ${assignment.removedReason}` : ''}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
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
            <DialogTitle>Remove Judge Assignment</DialogTitle>
            <DialogDescription>
              Removing {removeTarget?.judgeFullName} excludes any scores they submitted for this
              entry from official results.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {state.status === 'ready' &&
            state.assignmentsData.activeJudgeCount <=
              state.assignmentsData.minimumRequiredJudges ? (
              <div
                role="status"
                className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
              >
                This submission currently has {state.assignmentsData.activeJudgeCount} active
                judge(s). At least {state.assignmentsData.minimumRequiredJudges} active judges are
                required unless you select a replacement judge below.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="remove-assignment-replacement-select"
                className="text-xs font-medium text-foreground"
              >
                Replacement judge (optional, atomic)
              </label>
              <select
                id="remove-assignment-replacement-select"
                value={replacementJudgeUserId}
                disabled={isRemoving || !readyDerived?.canReplaceOnRemove}
                onChange={(event) => setReplacementJudgeUserId(event.target.value)}
                className="flex h-9 w-full rounded-md border border-border bg-background px-3 py-1 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">No replacement (remove only)</option>
                {(readyDerived?.eligiblePoolCandidates ?? []).map((judge) => (
                  <option key={judge.userId} value={judge.userId}>
                    {judge.fullName} ({judge.email})
                  </option>
                ))}
              </select>
              {!readyDerived?.canReplaceOnRemove ? (
                <p className="text-xs text-muted-foreground">
                  Atomic replacement requires a PUBLISHED competition and LOCKED submission.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="remove-assignment-reason-input"
                className="text-xs font-medium text-foreground"
              >
                Removal reason (optional, max 500 characters)
              </label>
              <Textarea
                id="remove-assignment-reason-input"
                value={removeReason}
                maxLength={MAX_REMOVE_REASON_LENGTH}
                disabled={isRemoving}
                placeholder="Optional audit note for removing this assignment"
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
              {isRemoving
                ? 'Removing...'
                : replacementJudgeUserId
                  ? 'Confirm & Replace'
                  : 'Confirm & Remove'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminSubmissionJudgesManager({
  competitionId,
  submissionId,
}: AdminSubmissionJudgesManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard
          roles={['ADMIN', 'SUPER_ADMIN']}
          permissions={['admin:access', 'competition:manage']}
        >
          <AdminSubmissionJudgesContent competitionId={competitionId} submissionId={submissionId} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
