'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, ClipboardCheck, Edit3, History, ShieldAlert } from 'lucide-react';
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
  type AdminSubmissionFinalizedScoreItem,
  correctAdminSubmissionScore,
  type CorrectSubmissionCriterionItemInput,
  listAdminSubmissionFinalizedScores,
  type ListAdminSubmissionScoresResponse,
  type ScoreRevisionSummaryContract,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminSubmissionScoresManagerProps {
  competitionId: string;
  submissionId: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'conflict'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      data: ListAdminSubmissionScoresResponse;
      evaluatedAtMs: number;
    };

interface CriterionEditInput {
  rawScore: string;
  comment: string;
}

const MAX_REASON_LENGTH = 500;
const MAX_CRITERION_COMMENT_LENGTH = 1000;
const MAX_OVERALL_COMMENT_LENGTH = 2000;
const RAW_SCORE_INPUT_REGEX = /^\d+(?:\.\d{1,2})?$/;

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function formatWeightPercent(weightBps: number): string {
  return `${(weightBps / 100).toFixed(2)}%`;
}

function normalizeTwoDecimalString(rawText: string): string {
  const trimmed = rawText.trim();
  const [intPartRaw = '0', fracPartRaw = ''] = trimmed.split('.');
  const intPart = intPartRaw.replace(/^0+(?=\d)/, '');
  const fracPart = fracPartRaw.padEnd(2, '0');
  return `${intPart}.${fracPart}`;
}

function getCorrectionDisabledReason(
  data: ListAdminSubmissionScoresResponse,
  evaluatedAtMs: number,
): string | null {
  if (data.competitionStatus !== 'PUBLISHED') {
    return `Score corrections are disabled because the competition is ${data.competitionStatus} (must be PUBLISHED).`;
  }
  const judgingStartMs = new Date(data.judgingStart).getTime();
  if (!Number.isNaN(judgingStartMs) && evaluatedAtMs < judgingStartMs) {
    return `Score corrections open at judgingStart (${formatUtcTimestamp(data.judgingStart)}).`;
  }
  if (data.submissionStatus !== 'LOCKED') {
    return `Score corrections are disabled because the submission is ${data.submissionStatus} (must be LOCKED).`;
  }
  return null;
}

function AdminSubmissionScoresContent({
  competitionId,
  submissionId,
}: AdminSubmissionScoresManagerProps) {
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });
  const [notice, setNotice] = React.useState<string | null>(null);
  const [sessionHistory, setSessionHistory] = React.useState<
    Record<string, ScoreRevisionSummaryContract[]>
  >({});

  const [editTarget, setEditTarget] = React.useState<AdminSubmissionFinalizedScoreItem | null>(
    null,
  );
  const [criterionInputs, setCriterionInputs] = React.useState<Record<string, CriterionEditInput>>(
    {},
  );
  const [overallComment, setOverallComment] = React.useState('');
  const [correctionReason, setCorrectionReason] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [dialogError, setDialogError] = React.useState<string | null>(null);
  const [isCorrecting, setIsCorrecting] = React.useState(false);

  const loadScores = React.useCallback(async () => {
    try {
      const data = await listAdminSubmissionFinalizedScores(competitionId, submissionId);
      setState({ status: 'ready', data, evaluatedAtMs: Date.now() });
      return data;
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 403) {
        setState({ status: 'forbidden', message: getErrorMessage(error) });
        return null;
      }
      if (error instanceof ApiError && error.statusCode === 404) {
        setState({ status: 'not_found', message: getErrorMessage(error) });
        return null;
      }
      if (error instanceof ApiError && error.statusCode === 409) {
        setState({ status: 'conflict', message: getErrorMessage(error) });
        return null;
      }
      setState({ status: 'error', message: getErrorMessage(error) });
      return null;
    }
  }, [competitionId, submissionId]);

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      try {
        const data = await listAdminSubmissionFinalizedScores(competitionId, submissionId);
        if (cancelled) return;
        setState({ status: 'ready', data, evaluatedAtMs: Date.now() });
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
        if (error instanceof ApiError && error.statusCode === 409) {
          setState({ status: 'conflict', message: getErrorMessage(error) });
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
    void loadScores();
  }, [loadScores]);

  const correctionDisabledReason = React.useMemo(() => {
    if (state.status !== 'ready') return null;
    return getCorrectionDisabledReason(state.data, state.evaluatedAtMs);
  }, [state]);

  const canCorrectScores = state.status === 'ready' && correctionDisabledReason === null;

  const handleOpenCorrectDialog = React.useCallback(
    (scoreItem: AdminSubmissionFinalizedScoreItem) => {
      const nextInputs: Record<string, CriterionEditInput> = {};
      for (const cs of scoreItem.criterionScores) {
        nextInputs[cs.criterionId] = {
          rawScore: cs.rawScore,
          comment: cs.comment ?? '',
        };
      }
      setEditTarget(scoreItem);
      setCriterionInputs(nextInputs);
      setOverallComment(scoreItem.currentRevision.overallComment ?? '');
      setCorrectionReason('');
      setConfirmed(false);
      setDialogError(null);
      setNotice(null);
    },
    [],
  );

  const handleCloseDialog = React.useCallback(() => {
    if (isCorrecting) return;
    setEditTarget(null);
    setDialogError(null);
  }, [isCorrecting]);

  const handleCriterionScoreChange = React.useCallback((criterionId: string, value: string) => {
    setCriterionInputs((prev) => ({
      ...prev,
      [criterionId]: {
        rawScore: value,
        comment: prev[criterionId]?.comment ?? '',
      },
    }));
  }, []);

  const handleCriterionCommentChange = React.useCallback((criterionId: string, value: string) => {
    setCriterionInputs((prev) => ({
      ...prev,
      [criterionId]: {
        rawScore: prev[criterionId]?.rawScore ?? '',
        comment: value,
      },
    }));
  }, []);

  const handleConfirmCorrection = React.useCallback(async () => {
    if (isCorrecting || !editTarget || state.status !== 'ready' || !canCorrectScores) {
      return;
    }

    const trimmedReason = correctionReason.trim();
    if (trimmedReason.length === 0) {
      setDialogError('Correction reason is required (1–500 characters).');
      return;
    }
    if (trimmedReason.length > MAX_REASON_LENGTH) {
      setDialogError(`Correction reason must not exceed ${MAX_REASON_LENGTH} characters.`);
      return;
    }

    const trimmedOverall = overallComment.trim();
    if (trimmedOverall.length > MAX_OVERALL_COMMENT_LENGTH) {
      setDialogError(`Overall comment must not exceed ${MAX_OVERALL_COMMENT_LENGTH} characters.`);
      return;
    }

    const changedItems: CorrectSubmissionCriterionItemInput[] = [];
    for (const prevCs of editTarget.criterionScores) {
      const input = criterionInputs[prevCs.criterionId] ?? {
        rawScore: prevCs.rawScore,
        comment: prevCs.comment ?? '',
      };
      const trimmedScore = input.rawScore.trim();
      if (!RAW_SCORE_INPUT_REGEX.test(trimmedScore)) {
        setDialogError(
          `Score for "${prevCs.criterionName}" must be a non-negative number with at most 2 decimal places.`,
        );
        return;
      }

      const numericScore = Number(trimmedScore);
      if (
        !Number.isFinite(numericScore) ||
        numericScore < 0 ||
        numericScore > prevCs.criterionMaxScore
      ) {
        setDialogError(
          `Score for "${prevCs.criterionName}" must be between 0 and ${prevCs.criterionMaxScore}.`,
        );
        return;
      }

      const trimmedComment = input.comment.trim();
      if (trimmedComment.length > MAX_CRITERION_COMMENT_LENGTH) {
        setDialogError(
          `Comment for "${prevCs.criterionName}" must not exceed ${MAX_CRITERION_COMMENT_LENGTH} characters.`,
        );
        return;
      }

      const normalizedScore = normalizeTwoDecimalString(trimmedScore);
      const nextComment = trimmedComment.length > 0 ? trimmedComment : null;
      if (normalizedScore !== prevCs.rawScore || nextComment !== prevCs.comment) {
        changedItems.push({
          criterionId: prevCs.criterionId,
          rawScore: normalizedScore,
          comment: nextComment,
        });
      }
    }

    const nextOverall = trimmedOverall.length > 0 ? trimmedOverall : null;
    const overallChanged = nextOverall !== editTarget.currentRevision.overallComment;

    if (changedItems.length === 0 && !overallChanged) {
      setDialogError(
        'Correction must change at least one criterion score, criterion comment, or overall comment.',
      );
      return;
    }

    if (!confirmed) {
      setDialogError('Confirm the score correction before submitting.');
      return;
    }

    setIsCorrecting(true);
    setDialogError(null);
    setNotice(null);

    try {
      const result = await correctAdminSubmissionScore(
        competitionId,
        submissionId,
        editTarget.submissionScoreId,
        {
          expectedRevisionNumber: editTarget.currentRevision.revisionNumber,
          reason: trimmedReason,
          ...(overallChanged ? { overallComment: nextOverall } : {}),
          ...(changedItems.length > 0 ? { items: changedItems } : {}),
        },
      );

      setSessionHistory((prev) => ({
        ...prev,
        [editTarget.submissionScoreId]: [
          result.previousRevision,
          ...(prev[editTarget.submissionScoreId] ?? []),
        ],
      }));

      setEditTarget(null);
      setCorrectionReason('');
      setConfirmed(false);
      setNotice(
        `Corrected ${editTarget.judgeLabel} score to Revision #${result.currentRevision.revisionNumber} (weighted score: ${result.currentRevision.weightedScore}).`,
      );
      await loadScores();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409) {
        const refreshed = await loadScores();
        const refreshedTarget = refreshed?.scores.find(
          (item) => item.submissionScoreId === editTarget.submissionScoreId,
        );
        if (refreshedTarget) {
          setEditTarget(refreshedTarget);
          setConfirmed(false);
        }
        setDialogError(
          `The score or competition state changed (${getErrorMessage(error)}). The latest revision has been loaded—review and re-confirm before retrying.`,
        );
      } else {
        setDialogError(getErrorMessage(error));
      }
    } finally {
      setIsCorrecting(false);
    }
  }, [
    canCorrectScores,
    competitionId,
    confirmed,
    correctionReason,
    criterionInputs,
    editTarget,
    isCorrecting,
    loadScores,
    overallComment,
    state.status,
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
          <Link
            href={`/admin/competitions/${encodeURIComponent(competitionId)}/submissions/${encodeURIComponent(submissionId)}/judges`}
          >
            Manage Judges
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Finalized Score Governance
          </span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="th-h1">Submission Finalized Scores</CardTitle>
            {state.status === 'ready' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Competition: {state.data.competitionStatus}</Badge>
                <Badge variant={state.data.submissionStatus === 'LOCKED' ? 'default' : 'outline'}>
                  Submission: {state.data.submissionStatus}
                </Badge>
              </div>
            ) : null}
          </div>
          <CardDescription>
            Review finalized scores by pseudonymous judge label and apply audited score corrections
            when authorized. Draft scores and judge identities are never exposed.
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
            <LoadingIndicator showLabel label="Loading finalized scores..." />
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

      {state.status === 'conflict' ? (
        <ErrorState
          title="Score governance unavailable"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'not_found' ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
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
          title="Unable to load finalized scores"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' ? (
        <div className="space-y-4">
          {correctionDisabledReason ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{correctionDisabledReason}</span>
            </div>
          ) : null}

          {state.data.scores.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" />}
              title="No finalized scores"
              description="No completed judge evaluations with finalized revisions exist for this submission yet."
            />
          ) : (
            state.data.scores.map((scoreItem) => {
              const history = sessionHistory[scoreItem.submissionScoreId] ?? [];
              const isEligibleScore =
                canCorrectScores &&
                scoreItem.assignmentStatus === 'COMPLETED' &&
                scoreItem.currentRevision.status === 'FINALIZED';

              return (
                <Card key={scoreItem.submissionScoreId}>
                  <CardHeader className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default">{scoreItem.judgeLabel}</Badge>
                        <Badge variant="outline">
                          Revision #{scoreItem.currentRevision.revisionNumber}
                        </Badge>
                        <Badge variant="outline">{scoreItem.currentRevision.revisionType}</Badge>
                        <Badge variant="default">
                          Weighted: {scoreItem.currentRevision.weightedScore}
                        </Badge>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!isEligibleScore || isCorrecting}
                        onClick={() => handleOpenCorrectDialog(scoreItem)}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Correct Score
                      </Button>
                    </div>
                    <CardDescription className="space-y-1">
                      <span className="block">
                        Score ID: <span className="font-mono">{scoreItem.submissionScoreId}</span> ·
                        Recorded: {formatUtcTimestamp(scoreItem.currentRevision.createdAt)}
                        {scoreItem.currentRevision.previousRevisionId ? (
                          <>
                            {' '}
                            · Supersedes:{' '}
                            <span className="font-mono">
                              {scoreItem.currentRevision.previousRevisionId}
                            </span>
                          </>
                        ) : null}
                      </span>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 border-t border-border pt-4">
                    {scoreItem.currentRevision.correctionReason ? (
                      <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-foreground">
                        <span className="font-medium">Correction reason:</span>{' '}
                        {scoreItem.currentRevision.correctionReason}
                      </div>
                    ) : null}

                    {scoreItem.currentRevision.overallComment ? (
                      <div className="text-sm text-foreground">
                        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Overall Comment:{' '}
                        </span>
                        {scoreItem.currentRevision.overallComment}
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      {scoreItem.criterionScores.map((cs) => (
                        <div
                          key={cs.id}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border p-3"
                        >
                          <div className="space-y-0.5">
                            <p className="text-sm font-medium text-foreground">
                              {cs.criterionName}
                            </p>
                            {cs.comment ? (
                              <p className="text-xs text-muted-foreground">{cs.comment}</p>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <Badge variant="outline">
                              Weight: {formatWeightPercent(cs.criterionWeightBps)}
                            </Badge>
                            <Badge variant="default">
                              {cs.rawScore} / {cs.criterionMaxScore}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>

                    {history.length > 0 ? (
                      <div className="space-y-1.5 border-t border-border pt-3">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <History className="h-3.5 w-3.5" aria-hidden="true" />
                          Superseded Revisions (this session)
                        </p>
                        {history.map((rev) => (
                          <p key={rev.id} className="text-xs text-muted-foreground">
                            Revision #{rev.revisionNumber} ({rev.revisionType}) — Weighted:{' '}
                            {rev.weightedScore} · Recorded: {formatUtcTimestamp(rev.createdAt)}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      ) : null}

      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) handleCloseDialog();
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Correct Score — {editTarget?.judgeLabel} (Revision #
              {editTarget?.currentRevision.revisionNumber})
            </DialogTitle>
            <DialogDescription>
              Submitting creates a new immutable finalized revision and supersedes Revision #
              {editTarget?.currentRevision.revisionNumber}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {(editTarget?.criterionScores ?? []).map((cs) => {
              const entry = criterionInputs[cs.criterionId] ?? {
                rawScore: cs.rawScore,
                comment: cs.comment ?? '',
              };
              return (
                <div key={cs.criterionId} className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-foreground">{cs.criterionName}</span>
                    <span className="text-muted-foreground">
                      Max {cs.criterionMaxScore} · {formatWeightPercent(cs.criterionWeightBps)}
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-1">
                      <label
                        htmlFor={`correct-score-${cs.criterionId}`}
                        className="text-xs font-medium text-foreground"
                      >
                        Score (0–{cs.criterionMaxScore})
                      </label>
                      <Input
                        id={`correct-score-${cs.criterionId}`}
                        type="text"
                        inputMode="decimal"
                        value={entry.rawScore}
                        disabled={isCorrecting}
                        onChange={(event) =>
                          handleCriterionScoreChange(cs.criterionId, event.target.value)
                        }
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor={`correct-comment-${cs.criterionId}`}
                        className="text-xs font-medium text-foreground"
                      >
                        Criterion comment (optional)
                      </label>
                      <Textarea
                        id={`correct-comment-${cs.criterionId}`}
                        value={entry.comment}
                        maxLength={MAX_CRITERION_COMMENT_LENGTH}
                        disabled={isCorrecting}
                        onChange={(event) =>
                          handleCriterionCommentChange(cs.criterionId, event.target.value)
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="space-y-1.5">
              <label
                htmlFor="correct-overall-comment"
                className="text-xs font-medium text-foreground"
              >
                Overall comment (optional, max 2000 characters)
              </label>
              <Textarea
                id="correct-overall-comment"
                value={overallComment}
                maxLength={MAX_OVERALL_COMMENT_LENGTH}
                disabled={isCorrecting}
                onChange={(event) => setOverallComment(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="correct-reason-input" className="text-xs font-medium text-foreground">
                Correction reason (required, 1–500 characters)
              </label>
              <Textarea
                id="correct-reason-input"
                value={correctionReason}
                maxLength={MAX_REASON_LENGTH}
                disabled={isCorrecting}
                placeholder="Explain why this finalized score is being corrected"
                onChange={(event) => setCorrectionReason(event.target.value)}
              />
            </div>

            <label className="flex items-start gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={isCorrecting}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border border-border"
              />
              <span>
                I confirm this score correction creates a new immutable finalized revision and
                supersedes Revision #{editTarget?.currentRevision.revisionNumber}.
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
              disabled={isCorrecting}
              onClick={handleCloseDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isCorrecting}
              onClick={() => void handleConfirmCorrection()}
            >
              {isCorrecting ? 'Applying...' : 'Confirm & Apply Correction'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminSubmissionScoresManager({
  competitionId,
  submissionId,
}: AdminSubmissionScoresManagerProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'competition:manage']}
      >
        <AdminSubmissionScoresContent competitionId={competitionId} submissionId={submissionId} />
      </RoleGuard>
    </main>
  );
}
