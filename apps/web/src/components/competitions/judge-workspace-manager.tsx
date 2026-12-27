'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Lock } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { RoleGuard } from '@/components/auth/role-guard';
import { TalentMedia } from '@/components/media/talent-media';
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
  declareJudgeConflict,
  finalizeJudgeScore,
  getJudgeAssignedSubmission,
  type JudgeActiveCriterion,
  type JudgeAssignedSubmission,
  type JudgeCompetitionSummary,
  listJudgeAssignedSubmissions,
  upsertJudgeScoreDraft,
  type UpsertJudgeScoreDraftItemInput,
} from '@/lib/competitions-judging-api';
import { ApiError, getErrorMessage } from '@/lib/errors';
import { hasPermission } from '@/lib/rbac';

export interface JudgeWorkspaceManagerProps {
  slug: string;
}

type QueueState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'window_closed'; message: string }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      competition: JudgeCompetitionSummary;
      criteria: JudgeActiveCriterion[];
      submissions: JudgeAssignedSubmission[];
    };

interface CriterionFormInput {
  rawScore: string;
  comment: string;
}

const MAX_CRITERION_COMMENT_LENGTH = 1000;
const MAX_OVERALL_COMMENT_LENGTH = 2000;
const MAX_CONFLICT_REASON_LENGTH = 1000;
const SCORE_DECIMAL_REGEX = /^\d+(?:\.\d{1,2})?$/;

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

function buildInitialCriterionInputs(
  criteria: readonly JudgeActiveCriterion[],
  submission: JudgeAssignedSubmission | null,
): Record<string, CriterionFormInput> {
  const itemMap = new Map((submission?.score?.items ?? []).map((item) => [item.criterionId, item]));
  const next: Record<string, CriterionFormInput> = {};
  for (const criterion of criteria) {
    const existing = itemMap.get(criterion.id);
    next[criterion.id] = {
      rawScore: existing !== undefined ? String(existing.rawScore) : '',
      comment: existing?.comment ?? '',
    };
  }
  return next;
}

function renderExternalLinkLabel(
  entry: unknown,
  index: number,
): { href: string; label: string } | null {
  if (typeof entry === 'string' && entry.trim().length > 0) {
    return { href: entry.trim(), label: entry.trim() };
  }
  if (entry && typeof entry === 'object') {
    const candidate = entry as { url?: unknown; label?: unknown };
    if (typeof candidate.url === 'string' && candidate.url.trim().length > 0) {
      const label =
        typeof candidate.label === 'string' && candidate.label.trim().length > 0
          ? candidate.label.trim()
          : candidate.url.trim();
      return { href: candidate.url.trim(), label };
    }
  }
  return index >= 0 ? null : null;
}

function JudgeWorkspaceContent({ slug }: JudgeWorkspaceManagerProps) {
  const { user } = useAuth();
  const canScore = hasPermission(user, 'competition:score_assigned');

  const [queueState, setQueueState] = React.useState<QueueState>({ status: 'loading' });
  const [selectedSubmissionId, setSelectedSubmissionId] = React.useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = React.useState<JudgeAssignedSubmission | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);

  const [criterionInputs, setCriterionInputs] = React.useState<Record<string, CriterionFormInput>>(
    {},
  );
  const [overallComment, setOverallComment] = React.useState('');

  const [notice, setNotice] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = React.useState(false);
  const [finalizeConfirmOpen, setFinalizeConfirmOpen] = React.useState(false);
  const [isFinalizing, setIsFinalizing] = React.useState(false);

  const [conflictDialogOpen, setConflictDialogOpen] = React.useState(false);
  const [conflictReason, setConflictReason] = React.useState('');
  const [conflictDialogError, setConflictDialogError] = React.useState<string | null>(null);
  const [isDeclaringConflict, setIsDeclaringConflict] = React.useState(false);

  const syncFormFromSubmission = React.useCallback(
    (criteria: readonly JudgeActiveCriterion[], submission: JudgeAssignedSubmission | null) => {
      setCriterionInputs(buildInitialCriterionInputs(criteria, submission));
      setOverallComment(submission?.score?.overallComment ?? '');
    },
    [],
  );

  const loadSubmissionDetail = React.useCallback(
    async (submissionId: string, criteriaFallback: readonly JudgeActiveCriterion[]) => {
      setIsLoadingDetail(true);
      setDetailError(null);
      setFormError(null);
      try {
        const detail = await getJudgeAssignedSubmission(slug, submissionId);
        setSelectedSubmissionId(detail.submission.submissionId);
        setSelectedDetail(detail.submission);
        syncFormFromSubmission(detail.criteria, detail.submission);
      } catch (error) {
        setDetailError(getErrorMessage(error));
        syncFormFromSubmission(criteriaFallback, null);
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [slug, syncFormFromSubmission],
  );

  const loadQueue = React.useCallback(
    async (preferredSubmissionId?: string | null) => {
      try {
        const data = await listJudgeAssignedSubmissions(slug);
        setQueueState({
          status: 'ready',
          competition: data.competition,
          criteria: data.criteria,
          submissions: data.submissions,
        });

        if (data.submissions.length === 0) {
          setSelectedSubmissionId(null);
          setSelectedDetail(null);
          syncFormFromSubmission(data.criteria, null);
          return;
        }

        const targetId =
          (preferredSubmissionId &&
            data.submissions.some((item) => item.submissionId === preferredSubmissionId) &&
            preferredSubmissionId) ||
          data.submissions[0]!.submissionId;

        await loadSubmissionDetail(targetId, data.criteria);
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 403) {
          setQueueState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setQueueState({ status: 'not_found', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 409) {
          setQueueState({ status: 'window_closed', message: getErrorMessage(error) });
          return;
        }
        setQueueState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [loadSubmissionDetail, slug, syncFormFromSubmission],
  );

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      try {
        const data = await listJudgeAssignedSubmissions(slug);
        if (cancelled) return;
        setQueueState({
          status: 'ready',
          competition: data.competition,
          criteria: data.criteria,
          submissions: data.submissions,
        });

        if (data.submissions.length === 0) {
          setSelectedSubmissionId(null);
          setSelectedDetail(null);
          syncFormFromSubmission(data.criteria, null);
          return;
        }

        const firstId = data.submissions[0]!.submissionId;
        setIsLoadingDetail(true);
        try {
          const detail = await getJudgeAssignedSubmission(slug, firstId);
          if (cancelled) return;
          setSelectedSubmissionId(detail.submission.submissionId);
          setSelectedDetail(detail.submission);
          syncFormFromSubmission(detail.criteria, detail.submission);
        } catch (detailErr) {
          if (cancelled) return;
          setDetailError(getErrorMessage(detailErr));
        } finally {
          if (!cancelled) {
            setIsLoadingDetail(false);
          }
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.statusCode === 403) {
          setQueueState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setQueueState({ status: 'not_found', message: getErrorMessage(error) });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 409) {
          setQueueState({ status: 'window_closed', message: getErrorMessage(error) });
          return;
        }
        setQueueState({ status: 'error', message: getErrorMessage(error) });
      }
    }

    void runInitialLoad();

    return () => {
      cancelled = true;
    };
  }, [slug, syncFormFromSubmission]);

  const handleRetry = React.useCallback(() => {
    setQueueState({ status: 'loading' });
    setDetailError(null);
    setFormError(null);
    void loadQueue(selectedSubmissionId);
  }, [loadQueue, selectedSubmissionId]);

  const isMutating = isSavingDraft || isFinalizing || isDeclaringConflict;

  const hasUnsavedChanges = React.useMemo(() => {
    if (queueState.status !== 'ready' || !selectedDetail) {
      return false;
    }
    const savedOverall = selectedDetail.score?.overallComment ?? '';
    if (overallComment.trim() !== savedOverall.trim()) {
      return true;
    }
    const savedItems = new Map(
      (selectedDetail.score?.items ?? []).map((item) => [item.criterionId, item]),
    );
    for (const criterion of queueState.criteria) {
      const current = criterionInputs[criterion.id] ?? { rawScore: '', comment: '' };
      const saved = savedItems.get(criterion.id);
      const currentScoreStr = current.rawScore.trim();
      const savedScoreStr = saved !== undefined ? String(saved.rawScore) : '';
      if (currentScoreStr !== savedScoreStr) {
        const currentNum = Number(currentScoreStr);
        if (!(
          saved !== undefined &&
          currentScoreStr.length > 0 &&
          Number.isFinite(currentNum) &&
          currentNum === saved.rawScore
        )) {
          return true;
        }
      }
      const savedComment = (saved?.comment ?? '').trim();
      if (current.comment.trim() !== savedComment) {
        return true;
      }
    }
    return false;
  }, [criterionInputs, overallComment, queueState, selectedDetail]);

  const allCriteriaScoredInDraft = React.useMemo(() => {
    if (queueState.status !== 'ready' || !selectedDetail?.score) {
      return false;
    }
    if (queueState.criteria.length === 0) {
      return false;
    }
    const scoredIds = new Set(selectedDetail.score.items.map((item) => item.criterionId));
    return queueState.criteria.every((criterion) => scoredIds.has(criterion.id));
  }, [queueState, selectedDetail]);

  const handleSelectSubmission = React.useCallback(
    (submissionId: string) => {
      if (isMutating || queueState.status !== 'ready') {
        return;
      }
      setNotice(null);
      setFormError(null);
      void loadSubmissionDetail(submissionId, queueState.criteria);
    },
    [isMutating, loadSubmissionDetail, queueState],
  );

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

  const handleSaveDraft = React.useCallback(async () => {
    if (
      isMutating ||
      queueState.status !== 'ready' ||
      !selectedDetail ||
      selectedDetail.isFinalized ||
      !canScore
    ) {
      return;
    }

    const items: UpsertJudgeScoreDraftItemInput[] = [];
    for (const criterion of queueState.criteria) {
      const entry = criterionInputs[criterion.id] ?? { rawScore: '', comment: '' };
      const trimmedScore = entry.rawScore.trim();
      const trimmedComment = entry.comment.trim();

      if (trimmedComment.length > MAX_CRITERION_COMMENT_LENGTH) {
        setFormError(
          `Comment for "${criterion.name}" must not exceed ${MAX_CRITERION_COMMENT_LENGTH} characters.`,
        );
        return;
      }

      if (trimmedScore.length === 0) {
        if (trimmedComment.length > 0) {
          setFormError(`Enter a numeric score for "${criterion.name}" before saving a comment.`);
          return;
        }
        continue;
      }

      if (!SCORE_DECIMAL_REGEX.test(trimmedScore)) {
        setFormError(
          `Score for "${criterion.name}" must be a non-negative number with at most 2 decimal places.`,
        );
        return;
      }

      const numericScore = Number(trimmedScore);
      if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > criterion.maxScore) {
        setFormError(`Score for "${criterion.name}" must be between 0 and ${criterion.maxScore}.`);
        return;
      }

      items.push({
        criterionId: criterion.id,
        rawScore: numericScore,
        comment: trimmedComment.length > 0 ? trimmedComment : null,
      });
    }

    const trimmedOverall = overallComment.trim();
    if (trimmedOverall.length > MAX_OVERALL_COMMENT_LENGTH) {
      setFormError(`Overall comment must not exceed ${MAX_OVERALL_COMMENT_LENGTH} characters.`);
      return;
    }

    if (items.length === 0 && trimmedOverall.length === 0) {
      setFormError('Enter at least one criterion score or an overall comment to save a draft.');
      return;
    }

    setIsSavingDraft(true);
    setFormError(null);
    setNotice(null);

    try {
      const updated = await upsertJudgeScoreDraft(slug, selectedDetail.submissionId, {
        ...(items.length > 0 ? { items } : {}),
        overallComment: trimmedOverall.length > 0 ? trimmedOverall : null,
      });
      setSelectedDetail(updated.submission);
      syncFormFromSubmission(updated.criteria, updated.submission);
      setQueueState((prev) =>
        prev.status === 'ready'
          ? {
              ...prev,
              criteria: updated.criteria,
              submissions: prev.submissions.map((item) =>
                item.submissionId === updated.submission.submissionId ? updated.submission : item,
              ),
            }
          : prev,
      );
      setNotice(`Saved draft score for "${updated.submission.lockedVersion.title}".`);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setIsSavingDraft(false);
    }
  }, [
    canScore,
    criterionInputs,
    isMutating,
    overallComment,
    queueState,
    selectedDetail,
    slug,
    syncFormFromSubmission,
  ]);

  const handleConfirmFinalize = React.useCallback(async () => {
    if (
      isMutating ||
      queueState.status !== 'ready' ||
      !selectedDetail ||
      selectedDetail.isFinalized ||
      !canScore
    ) {
      return;
    }

    setIsFinalizing(true);
    setFormError(null);
    setNotice(null);

    try {
      const result = await finalizeJudgeScore(slug, selectedDetail.submissionId);
      setFinalizeConfirmOpen(false);
      setSelectedDetail(result.submission);
      syncFormFromSubmission(result.criteria, result.submission);
      setQueueState((prev) =>
        prev.status === 'ready'
          ? {
              ...prev,
              criteria: result.criteria,
              submissions: prev.submissions.map((item) =>
                item.submissionId === result.submission.submissionId ? result.submission : item,
              ),
            }
          : prev,
      );
      setNotice(
        `Finalized score for "${result.submission.lockedVersion.title}" (weighted score: ${result.finalizedRevision.weightedScore}).`,
      );
    } catch (error) {
      setFinalizeConfirmOpen(false);
      setFormError(getErrorMessage(error));
    } finally {
      setIsFinalizing(false);
    }
  }, [canScore, isMutating, queueState.status, selectedDetail, slug, syncFormFromSubmission]);

  const handleOpenConflictDialog = React.useCallback(() => {
    if (isMutating || !selectedDetail || selectedDetail.isFinalized) {
      return;
    }
    setConflictReason('');
    setConflictDialogError(null);
    setConflictDialogOpen(true);
  }, [isMutating, selectedDetail]);

  const handleCloseConflictDialog = React.useCallback(() => {
    if (isDeclaringConflict) return;
    setConflictDialogOpen(false);
    setConflictDialogError(null);
  }, [isDeclaringConflict]);

  const handleConfirmConflict = React.useCallback(async () => {
    if (isMutating || !selectedDetail || selectedDetail.isFinalized) {
      return;
    }

    const trimmedReason = conflictReason.trim();
    if (trimmedReason.length === 0) {
      setConflictDialogError('Conflict reason is required.');
      return;
    }
    if (trimmedReason.length > MAX_CONFLICT_REASON_LENGTH) {
      setConflictDialogError(
        `Conflict reason must not exceed ${MAX_CONFLICT_REASON_LENGTH} characters.`,
      );
      return;
    }

    setIsDeclaringConflict(true);
    setConflictDialogError(null);
    setNotice(null);

    try {
      await declareJudgeConflict(slug, {
        submissionId: selectedDetail.submissionId,
        reason: trimmedReason,
      });
      const declaredTitle = selectedDetail.lockedVersion.title;
      setConflictDialogOpen(false);
      setConflictReason('');
      await loadQueue(null);
      setNotice(
        `Conflict of interest declared for "${declaredTitle}". The submission has been removed from your active queue.`,
      );
    } catch (error) {
      setConflictDialogError(getErrorMessage(error));
    } finally {
      setIsDeclaringConflict(false);
    }
  }, [conflictReason, isMutating, loadQueue, selectedDetail, slug]);

  return (
    <div className="space-y-6">
      <div>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/competitions/${encodeURIComponent(slug)}`}>Back to Competition</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Judge Workspace
          </span>
          <CardTitle className="th-h1">
            {queueState.status === 'ready'
              ? `${queueState.competition.title} — Judging`
              : 'Competition Judging Workspace'}
          </CardTitle>
          {queueState.status === 'ready' ? (
            <CardDescription>
              Judging window: {formatUtcTimestamp(queueState.competition.judgingStart)} to{' '}
              {formatUtcTimestamp(queueState.competition.judgingEnd)}
            </CardDescription>
          ) : (
            <CardDescription>
              Evaluate assigned locked submissions against the active competition rubric.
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

      {queueState.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading assigned submissions..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {queueState.status === 'forbidden' ? (
        <ErrorState title="Judging access unavailable" message={queueState.message} />
      ) : null}

      {queueState.status === 'not_found' ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="Competition not found"
          description={queueState.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/competitions">Browse competitions</Link>
            </Button>
          }
        />
      ) : null}

      {queueState.status === 'window_closed' ? (
        <ErrorState
          title="Judging window unavailable"
          message={queueState.message}
          onRetry={handleRetry}
        />
      ) : null}

      {queueState.status === 'error' ? (
        <ErrorState
          title="Unable to load judging workspace"
          message={queueState.message}
          onRetry={handleRetry}
        />
      ) : null}

      {queueState.status === 'ready' && queueState.submissions.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No assigned submissions"
          description="You do not have any active locked submissions assigned for judging in this competition."
        />
      ) : null}

      {queueState.status === 'ready' && queueState.submissions.length > 0 ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-1">
            <Card>
              <CardHeader>
                <CardTitle className="th-h3">
                  Assigned Submissions ({queueState.submissions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {queueState.submissions.map((item) => {
                  const isSelected = item.submissionId === selectedSubmissionId;
                  return (
                    <button
                      key={item.submissionId}
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleSelectSubmission(item.submissionId)}
                      className={`w-full rounded-md border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-foreground bg-muted/60'
                          : 'border-border bg-background hover:bg-muted/30'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {item.lockedVersion.title}
                        </span>
                        <Badge variant={item.isFinalized ? 'default' : 'outline'}>
                          {item.scoreStatus}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>v{item.lockedVersion.versionNumber}</span>
                        <span>·</span>
                        <span>{item.assignmentStatus}</span>
                        {item.score?.weightedScore ? (
                          <>
                            <span>·</span>
                            <span>Weighted: {item.score.weightedScore}</span>
                          </>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6 lg:col-span-2">
            {isLoadingDetail ? (
              <Card>
                <CardHeader>
                  <LoadingIndicator showLabel label="Loading submission details..." />
                </CardHeader>
                <CardContent className="space-y-3">
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-32 w-full" />
                </CardContent>
              </Card>
            ) : detailError ? (
              <ErrorState
                title="Unable to load submission"
                message={detailError}
                onRetry={handleRetry}
              />
            ) : selectedDetail ? (
              <>
                <Card>
                  <CardHeader className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">
                          Locked v{selectedDetail.lockedVersion.versionNumber}
                        </Badge>
                        <Badge variant={selectedDetail.isFinalized ? 'default' : 'outline'}>
                          Score: {selectedDetail.scoreStatus}
                        </Badge>
                        {selectedDetail.score?.weightedScore ? (
                          <Badge variant="default">
                            Weighted Score: {selectedDetail.score.weightedScore}
                          </Badge>
                        ) : null}
                      </div>
                      {!selectedDetail.isFinalized ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isMutating}
                          onClick={handleOpenConflictDialog}
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          Declare Conflict
                        </Button>
                      ) : null}
                    </div>
                    <CardTitle className="th-h2">{selectedDetail.lockedVersion.title}</CardTitle>
                    <CardDescription>
                      Submitted: {formatUtcTimestamp(selectedDetail.lockedVersion.submittedAt)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1">
                      <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Summary
                      </h3>
                      <p className="text-sm text-foreground">
                        {selectedDetail.lockedVersion.summary}
                      </p>
                    </div>

                    {selectedDetail.lockedVersion.description ? (
                      <div className="space-y-1">
                        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Description
                        </h3>
                        <p className="whitespace-pre-wrap text-sm text-foreground">
                          {selectedDetail.lockedVersion.description}
                        </p>
                      </div>
                    ) : null}

                    {selectedDetail.lockedVersion.externalLinks.length > 0 ? (
                      <div className="space-y-1">
                        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          External Links
                        </h3>
                        <ul className="space-y-1 text-sm">
                          {selectedDetail.lockedVersion.externalLinks.map((entry, idx) => {
                            const linkItem = renderExternalLinkLabel(entry, idx);
                            if (!linkItem) return null;
                            return (
                              <li key={`${linkItem.href}-${idx}`}>
                                <a
                                  href={linkItem.href}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline underline-offset-4 hover:text-muted-foreground"
                                >
                                  {linkItem.label}
                                </a>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}

                    {selectedDetail.lockedVersion.media.length > 0 ? (
                      <div className="space-y-2">
                        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Attached Media ({selectedDetail.lockedVersion.media.length})
                        </h3>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {selectedDetail.lockedVersion.media.map((mediaItem) => (
                            <div
                              key={mediaItem.mediaAssetId}
                              className="space-y-2 rounded-md border border-border p-3"
                            >
                              <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>{mediaItem.category}</span>
                                <span>{mediaItem.mimeType}</span>
                              </div>
                              {mediaItem.secureUrl &&
                              (mediaItem.resourceType.toLowerCase() === 'image' ||
                                mediaItem.resourceType.toLowerCase() === 'video') ? (
                                <TalentMedia
                                  type={
                                    mediaItem.resourceType.toLowerCase() === 'video'
                                      ? 'video'
                                      : 'image'
                                  }
                                  src={mediaItem.secureUrl}
                                  poster={mediaItem.thumbnailUrl ?? undefined}
                                  alt={`${selectedDetail.lockedVersion.title} media`}
                                  aspectRatio="4:3"
                                />
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  Asset ID:{' '}
                                  <span className="font-mono">{mediaItem.mediaAssetId}</span>
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="th-h2">Rubric Evaluation</CardTitle>
                      {selectedDetail.isFinalized ? (
                        <Badge variant="default" className="gap-1">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Finalized (Locked)
                        </Badge>
                      ) : null}
                    </div>
                    <CardDescription>
                      {selectedDetail.isFinalized
                        ? `Finalized on ${
                            selectedDetail.score?.finalizedAt
                              ? formatUtcTimestamp(selectedDetail.score.finalizedAt)
                              : 'record'
                          }. Finalized scores are locked and cannot be edited.`
                        : 'Save draft scores as you review, then finalize once all active criteria are scored.'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {!canScore ? (
                      <div
                        role="status"
                        className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
                      >
                        Your account can view assigned submissions, but lacks the{' '}
                        <span className="font-mono">competition:score_assigned</span> permission to
                        save or finalize scores.
                      </div>
                    ) : null}

                    {formError ? (
                      <div
                        role="alert"
                        className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
                      >
                        {formError}
                      </div>
                    ) : null}

                    {queueState.criteria.map((criterion) => {
                      const entry = criterionInputs[criterion.id] ?? { rawScore: '', comment: '' };
                      const isReadOnly = selectedDetail.isFinalized || !canScore || isMutating;
                      return (
                        <div
                          key={criterion.id}
                          className="space-y-3 rounded-md border border-border p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <h4 className="text-sm font-medium text-foreground">
                                {criterion.name}
                              </h4>
                              {criterion.description ? (
                                <p className="text-xs text-muted-foreground">
                                  {criterion.description}
                                </p>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <Badge variant="outline">Max: {criterion.maxScore}</Badge>
                              <Badge variant="outline">
                                Weight: {formatWeightPercent(criterion.weightBps)}
                              </Badge>
                            </div>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5 sm:col-span-1">
                              <label
                                htmlFor={`criterion-score-${criterion.id}`}
                                className="text-xs font-medium text-foreground"
                              >
                                Score (0–{criterion.maxScore})
                              </label>
                              <Input
                                id={`criterion-score-${criterion.id}`}
                                type="text"
                                inputMode="decimal"
                                value={entry.rawScore}
                                disabled={isReadOnly}
                                placeholder={`0–${criterion.maxScore}`}
                                onChange={(event) =>
                                  handleCriterionScoreChange(criterion.id, event.target.value)
                                }
                              />
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                              <label
                                htmlFor={`criterion-comment-${criterion.id}`}
                                className="text-xs font-medium text-foreground"
                              >
                                Criterion comment (optional, max 1000 characters)
                              </label>
                              <Textarea
                                id={`criterion-comment-${criterion.id}`}
                                value={entry.comment}
                                maxLength={MAX_CRITERION_COMMENT_LENGTH}
                                disabled={isReadOnly}
                                placeholder="Optional feedback for this criterion"
                                onChange={(event) =>
                                  handleCriterionCommentChange(criterion.id, event.target.value)
                                }
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="judge-overall-comment"
                        className="text-xs font-medium text-foreground"
                      >
                        Overall comment (optional, max 2000 characters)
                      </label>
                      <Textarea
                        id="judge-overall-comment"
                        value={overallComment}
                        maxLength={MAX_OVERALL_COMMENT_LENGTH}
                        disabled={selectedDetail.isFinalized || !canScore || isMutating}
                        placeholder="Optional overall evaluation summary"
                        onChange={(event) => setOverallComment(event.target.value)}
                      />
                    </div>

                    {!selectedDetail.isFinalized && canScore ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                        <p className="text-xs text-muted-foreground">
                          {hasUnsavedChanges
                            ? 'Save your draft changes before finalizing.'
                            : !allCriteriaScoredInDraft
                              ? 'All active rubric criteria must be scored in your saved draft before finalizing.'
                              : 'All active criteria are scored and ready for finalization.'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isMutating}
                            onClick={() => void handleSaveDraft()}
                          >
                            {isSavingDraft ? 'Saving Draft...' : 'Save Draft'}
                          </Button>
                          <Button
                            type="button"
                            disabled={isMutating || hasUnsavedChanges || !allCriteriaScoredInDraft}
                            onClick={() => setFinalizeConfirmOpen(true)}
                          >
                            {isFinalizing ? 'Finalizing...' : 'Finalize Score'}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <Dialog
        open={finalizeConfirmOpen}
        onOpenChange={(open) => !isFinalizing && setFinalizeConfirmOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Score Finalization</DialogTitle>
            <DialogDescription>
              Finalizing permanently locks your evaluation for &ldquo;
              {selectedDetail?.lockedVersion.title}&rdquo;. Finalized scores cannot be edited
              afterward.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isFinalizing}
              onClick={() => setFinalizeConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isFinalizing}
              onClick={() => void handleConfirmFinalize()}
            >
              {isFinalizing ? 'Finalizing...' : 'Confirm & Finalize'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={conflictDialogOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseConflictDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Declare Conflict of Interest</DialogTitle>
            <DialogDescription>
              Declaring a conflict for &ldquo;{selectedDetail?.lockedVersion.title}&rdquo; removes
              it from your active judging queue for administrator review.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label
              htmlFor="judge-conflict-reason-input"
              className="text-xs font-medium text-foreground"
            >
              Reason (required, 1–1000 characters)
            </label>
            <Textarea
              id="judge-conflict-reason-input"
              value={conflictReason}
              maxLength={MAX_CONFLICT_REASON_LENGTH}
              disabled={isDeclaringConflict}
              placeholder="Explain the conflict of interest"
              onChange={(event) => setConflictReason(event.target.value)}
            />
            {conflictDialogError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {conflictDialogError}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isDeclaringConflict}
              onClick={handleCloseConflictDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isDeclaringConflict}
              onClick={() => void handleConfirmConflict()}
            >
              {isDeclaringConflict ? 'Submitting...' : 'Confirm Conflict'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function JudgeWorkspaceManager({ slug }: JudgeWorkspaceManagerProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard roles={['JUDGE']} permissions={['competition:view_assigned']}>
        <JudgeWorkspaceContent slug={slug} />
      </RoleGuard>
    </main>
  );
}
