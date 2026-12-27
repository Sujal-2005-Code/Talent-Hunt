'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import {
  type AdminCompetitionSummary,
  type AdminConflictResolutionDecision,
  type AdminJudgeConflictDeclaration,
  getAdminCompetitionById,
  listAdminCompetitionConflicts,
  resolveAdminCompetitionConflict,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminConflictsManagerProps {
  competitionId: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      competition: AdminCompetitionSummary;
      conflicts: AdminJudgeConflictDeclaration[];
    };

const MAX_RESOLUTION_NOTE_LENGTH = 1000;

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function AdminConflictsContent({ competitionId }: AdminConflictsManagerProps) {
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });
  const [notice, setNotice] = React.useState<string | null>(null);

  const [resolveTarget, setResolveTarget] = React.useState<AdminJudgeConflictDeclaration | null>(
    null,
  );
  const [decision, setDecision] = React.useState<'' | AdminConflictResolutionDecision>('');
  const [resolutionNote, setResolutionNote] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [dialogError, setDialogError] = React.useState<string | null>(null);
  const [isResolving, setIsResolving] = React.useState(false);

  const loadWorkspace = React.useCallback(async () => {
    try {
      const [competition, conflictsPayload] = await Promise.all([
        getAdminCompetitionById(competitionId),
        listAdminCompetitionConflicts(competitionId),
      ]);
      setState({
        status: 'ready',
        competition,
        conflicts: conflictsPayload.conflicts,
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
  }, [competitionId]);

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      try {
        const [competition, conflictsPayload] = await Promise.all([
          getAdminCompetitionById(competitionId),
          listAdminCompetitionConflicts(competitionId),
        ]);
        if (cancelled) return;
        setState({
          status: 'ready',
          competition,
          conflicts: conflictsPayload.conflicts,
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
  }, [competitionId]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleOpenResolveDialog = React.useCallback((conflict: AdminJudgeConflictDeclaration) => {
    if (conflict.status !== 'PENDING_REVIEW') {
      return;
    }
    setResolveTarget(conflict);
    setDecision('');
    setResolutionNote('');
    setConfirmed(false);
    setDialogError(null);
    setNotice(null);
  }, []);

  const handleCloseResolveDialog = React.useCallback(() => {
    if (isResolving) return;
    setResolveTarget(null);
    setDialogError(null);
  }, [isResolving]);

  const handleConfirmResolve = React.useCallback(async () => {
    if (isResolving || !resolveTarget || resolveTarget.status !== 'PENDING_REVIEW') {
      return;
    }

    if (decision !== 'CONFIRMED_CONFLICT' && decision !== 'CLEARED') {
      setDialogError('Select a resolution decision (CONFIRMED_CONFLICT or CLEARED).');
      return;
    }

    const trimmedNote = resolutionNote.trim();
    if (trimmedNote.length === 0) {
      setDialogError('Resolution note is required (1–1000 characters).');
      return;
    }
    if (trimmedNote.length > MAX_RESOLUTION_NOTE_LENGTH) {
      setDialogError(`Resolution note must not exceed ${MAX_RESOLUTION_NOTE_LENGTH} characters.`);
      return;
    }

    if (!confirmed) {
      setDialogError('Confirm the resolution decision before submitting.');
      return;
    }

    setIsResolving(true);
    setDialogError(null);
    setNotice(null);

    try {
      const result = await resolveAdminCompetitionConflict(competitionId, resolveTarget.id, {
        decision,
        resolutionNote: trimmedNote,
      });
      setResolveTarget(null);
      setDecision('');
      setResolutionNote('');
      setConfirmed(false);
      setNotice(
        `Resolved conflict ${result.conflict.id} as ${result.conflict.status} (assignment status: ${result.assignmentStatus}${
          result.accessRestored ? ', judge access restored' : ''
        }).`,
      );
      await loadWorkspace();
    } catch (error) {
      setDialogError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await loadWorkspace();
      }
    } finally {
      setIsResolving(false);
    }
  }, [
    competitionId,
    confirmed,
    decision,
    isResolving,
    loadWorkspace,
    resolutionNote,
    resolveTarget,
  ]);

  const pendingConflicts = React.useMemo(
    () =>
      state.status === 'ready'
        ? state.conflicts.filter((item) => item.status === 'PENDING_REVIEW')
        : [],
    [state],
  );

  const resolvedConflicts = React.useMemo(
    () =>
      state.status === 'ready'
        ? state.conflicts.filter((item) => item.status !== 'PENDING_REVIEW')
        : [],
    [state],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href="/admin/competitions">Back to Admin Competitions</Link>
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
            Competition Administration
          </span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="th-h1">
              {state.status === 'ready'
                ? `${state.competition.title} — Judging Conflicts`
                : 'Judging Conflicts'}
            </CardTitle>
            {state.status === 'ready' ? (
              <Badge variant="outline">Competition: {state.competition.status}</Badge>
            ) : null}
          </div>
          <CardDescription>
            Review judge conflict-of-interest declarations. Confirming a conflict recuses the judge
            assignment; clearing restores access if the judging window and eligibility remain valid.
          </CardDescription>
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

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading judging conflicts..." />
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
          icon={<ShieldAlert className="h-5 w-5" />}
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
          title="Unable to load judging conflicts"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Pending Review</CardDescription>
                <CardTitle className="th-h2">{pendingConflicts.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Resolved</CardDescription>
                <CardTitle className="th-h2">{resolvedConflicts.length}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          {state.conflicts.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-5 w-5" />}
              title="No conflict declarations"
              description="No judges have declared conflicts of interest for this competition."
            />
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="th-h2">
                    Pending Review ({pendingConflicts.length})
                  </CardTitle>
                  <CardDescription>
                    Pending conflict declarations block the judge from scoring the submission until
                    resolved.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {pendingConflicts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No pending conflict declarations require review.
                    </p>
                  ) : (
                    pendingConflicts.map((conflict) => (
                      <div
                        key={conflict.id}
                        className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-border p-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="default">{conflict.status}</Badge>
                            <span className="font-mono text-xs text-muted-foreground">
                              {conflict.id}
                            </span>
                          </div>
                          <p className="text-sm text-foreground">{conflict.reason}</p>
                          <p className="text-xs text-muted-foreground">
                            Submission: <span className="font-mono">{conflict.submissionId}</span> ·
                            Judge User: <span className="font-mono">{conflict.judgeUserId}</span> ·
                            Assignment: <span className="font-mono">{conflict.assignmentId}</span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Declared: {formatUtcTimestamp(conflict.createdAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button variant="outline" size="sm" asChild>
                            <Link
                              href={`/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(conflict.submissionId)}/judges`}
                            >
                              Submission Judges
                            </Link>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isResolving}
                            onClick={() => handleOpenResolveDialog(conflict)}
                          >
                            Resolve
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {resolvedConflicts.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="th-h2">
                      Resolved Declarations ({resolvedConflicts.length})
                    </CardTitle>
                    <CardDescription>
                      Resolved conflict declarations are retained for audit history and cannot be
                      re-resolved.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {resolvedConflicts.map((conflict) => (
                      <div
                        key={conflict.id}
                        className="space-y-1.5 rounded-md border border-border p-4"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{conflict.status}</Badge>
                          <span className="font-mono text-xs text-muted-foreground">
                            {conflict.id}
                          </span>
                        </div>
                        <p className="text-sm text-foreground">{conflict.reason}</p>
                        {conflict.resolutionNote ? (
                          <p className="text-xs text-foreground">
                            Resolution note: {conflict.resolutionNote}
                          </p>
                        ) : null}
                        <p className="text-xs text-muted-foreground">
                          Submission: <span className="font-mono">{conflict.submissionId}</span> ·
                          Judge User: <span className="font-mono">{conflict.judgeUserId}</span> ·
                          Assignment: <span className="font-mono">{conflict.assignmentId}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Declared: {formatUtcTimestamp(conflict.createdAt)}
                          {conflict.reviewedAt
                            ? ` · Reviewed: ${formatUtcTimestamp(conflict.reviewedAt)}`
                            : ''}
                          {conflict.reviewedById ? ` · By: ${conflict.reviewedById}` : ''}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      <Dialog
        open={resolveTarget !== null}
        onOpenChange={(open) => {
          if (!open) handleCloseResolveDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve Conflict Declaration</DialogTitle>
            <DialogDescription>
              Choose whether to confirm the conflict (recusing the judge assignment) or clear it for
              submission <span className="font-mono">{resolveTarget?.submissionId}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="conflict-decision-select"
                className="text-xs font-medium text-foreground"
              >
                Decision (required)
              </label>
              <select
                id="conflict-decision-select"
                value={decision}
                disabled={isResolving}
                onChange={(event) =>
                  setDecision(event.target.value as '' | AdminConflictResolutionDecision)
                }
                className="flex h-9 w-full rounded-md border border-border bg-background px-3 py-1 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Select a decision</option>
                <option value="CONFIRMED_CONFLICT">
                  CONFIRMED_CONFLICT — Confirm conflict and recuse assignment
                </option>
                <option value="CLEARED">
                  CLEARED — Clear conflict and restore access if eligible
                </option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="conflict-resolution-note-input"
                className="text-xs font-medium text-foreground"
              >
                Resolution note (required, 1–1000 characters)
              </label>
              <Textarea
                id="conflict-resolution-note-input"
                value={resolutionNote}
                maxLength={MAX_RESOLUTION_NOTE_LENGTH}
                disabled={isResolving}
                placeholder="Document the reason for this decision"
                onChange={(event) => setResolutionNote(event.target.value)}
              />
            </div>

            <label className="flex items-start gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={isResolving}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border border-border"
              />
              <span>
                I confirm this resolution decision. Once resolved, this conflict declaration cannot
                be changed.
              </span>
            </label>

            {dialogError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {dialogError}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isResolving}
              onClick={handleCloseResolveDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isResolving}
              onClick={() => void handleConfirmResolve()}
            >
              {isResolving ? 'Resolving...' : 'Confirm Resolution'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminConflictsManager({ competitionId }: AdminConflictsManagerProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'competition:manage']}
      >
        <AdminConflictsContent competitionId={competitionId} />
      </RoleGuard>
    </main>
  );
}
