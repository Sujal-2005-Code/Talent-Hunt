'use client';

import * as React from 'react';
import { AlertCircle, Award, CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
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
  type AdminResultsPreviewResponse,
  previewAdminCompetitionResults,
  publishAdminCompetitionResults,
  type PublishResultAwardInput,
} from '@/lib/competitions-results-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminResultsManagerProps {
  competitionId: string;
}

const MAX_AWARDS = 100;
const MAX_AWARD_TITLE_LENGTH = 120;

function computeAwardValidation(
  previewData: AdminResultsPreviewResponse | null,
  awardDrafts: Record<string, string>,
): { awards: PublishResultAwardInput[]; error: string | null } {
  if (!previewData) {
    return { awards: [], error: null };
  }
  const awards: PublishResultAwardInput[] = [];
  const seen = new Set<string>();
  for (const entry of previewData.results) {
    const raw = awardDrafts[entry.submissionId];
    if (raw === undefined) {
      continue;
    }
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (trimmed.length > MAX_AWARD_TITLE_LENGTH) {
      return {
        awards: [],
        error: `Award title for ${entry.submissionId} must not exceed ${MAX_AWARD_TITLE_LENGTH} characters.`,
      };
    }
    if (seen.has(entry.submissionId)) {
      return {
        awards: [],
        error: `Duplicate award entry for ${entry.submissionId}.`,
      };
    }
    seen.add(entry.submissionId);
    awards.push({ submissionId: entry.submissionId, awardTitle: trimmed });
  }
  if (awards.length > MAX_AWARDS) {
    return {
      awards: [],
      error: `At most ${MAX_AWARDS} award titles can be submitted per publication.`,
    };
  }
  return { awards, error: null };
}

type LoadState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: AdminResultsPreviewResponse };

function AdminResultsContent({ competitionId }: AdminResultsManagerProps) {
  const [loadState, setLoadState] = React.useState<LoadState>({ status: 'loading' });
  const [awardDrafts, setAwardDrafts] = React.useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [isPublishing, setIsPublishing] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [publishNotice, setPublishNotice] = React.useState<string | null>(null);

  const fetchPreview = React.useCallback(async (): Promise<void> => {
    try {
      const data = await previewAdminCompetitionResults(competitionId);
      setLoadState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        setLoadState({ status: 'not_found' });
        return;
      }
      if (error instanceof ApiError && error.statusCode === 403) {
        setLoadState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
      setLoadState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [competitionId]);

  const handleRetry = React.useCallback(() => {
    setActionError(null);
    setLoadState({ status: 'loading' });
    void fetchPreview();
  }, [fetchPreview]);

  React.useEffect(() => {
    let cancelled = false;
    previewAdminCompetitionResults(competitionId)
      .then((data) => {
        if (!cancelled) {
          setLoadState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setLoadState({ status: 'not_found' });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 403) {
          setLoadState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setLoadState({ status: 'error', message: getErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [competitionId]);

  const previewData = loadState.status === 'ready' ? loadState.data : null;

  const rankCounts = React.useMemo(() => {
    const counts = new Map<number, number>();
    if (!previewData) {
      return counts;
    }
    for (const entry of previewData.results) {
      counts.set(entry.rank, (counts.get(entry.rank) ?? 0) + 1);
    }
    return counts;
  }, [previewData]);

  const awardValidation = computeAwardValidation(previewData, awardDrafts);

  const handleConfirmPublish = async () => {
    if (isPublishing || !previewData?.canPublish || awardValidation.error) {
      return;
    }
    setIsPublishing(true);
    setActionError(null);
    setPublishNotice(null);

    try {
      const payload = awardValidation.awards.length > 0 ? { awards: awardValidation.awards } : {};
      const published = await publishAdminCompetitionResults(competitionId, payload);
      setConfirmOpen(false);
      setPublishNotice(
        `Official results published (${published.resultCount} entries). Competition is now COMPLETED and frozen.`,
      );
      setLoadState({
        status: 'ready',
        data: {
          competitionId: published.competitionId,
          status: published.status,
          judgingEnd: previewData.judgingEnd,
          canPublish: false,
          blockers: [
            {
              code: 'COMPETITION_ALREADY_COMPLETED',
              message: 'Competition results have already been published.',
            },
          ],
          results: published.results,
        },
      });
    } catch (error) {
      setConfirmOpen(false);
      if (error instanceof ApiError && error.statusCode === 409) {
        setActionError(
          `Publication conflict: ${getErrorMessage(error)} The preview has been refreshed—review the latest state before confirming again.`,
        );
        await fetchPreview();
      } else {
        setActionError(getErrorMessage(error));
      }
    } finally {
      setIsPublishing(false);
    }
  };

  if (loadState.status === 'loading') {
    return (
      <Card>
        <CardHeader>
          <LoadingIndicator showLabel label="Loading results preview..." />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (loadState.status === 'not_found') {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-5 w-5" />}
        title="Competition not found"
        description="The requested competition could not be found."
      />
    );
  }

  if (loadState.status === 'forbidden') {
    return <ErrorState title="Access denied" message={loadState.message} />;
  }

  if (loadState.status === 'error') {
    return (
      <ErrorState
        title="Unable to load results preview"
        message={loadState.message}
        onRetry={handleRetry}
      />
    );
  }

  const data = loadState.data;
  const isCompleted = data.status === 'COMPLETED';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Official Results Administration
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{data.status}</Badge>
              {isCompleted ? (
                <Badge>Published &amp; Frozen</Badge>
              ) : data.canPublish ? (
                <Badge>Ready to Publish</Badge>
              ) : (
                <Badge variant="outline">Publication Blocked</Badge>
              )}
            </div>
          </div>
          <CardTitle className="th-h1">Competition {data.competitionId}</CardTitle>
          <CardDescription>
            {isCompleted
              ? 'Official results are published and permanently frozen. Score corrections and edits are closed.'
              : 'Preview ranked standings and resolve any publication blockers. Publishing permanently completes the competition and freezes official results.'}
          </CardDescription>
          <div className="text-xs text-muted-foreground">
            Judging End: <span className="font-mono">{data.judgingEnd}</span>
          </div>
        </CardHeader>
      </Card>

      {publishNotice ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{publishNotice}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {awardValidation.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{awardValidation.error}</span>
        </div>
      ) : null}

      {!isCompleted && data.blockers.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="th-h3">Publication Blockers</CardTitle>
            <CardDescription>
              All blockers must be resolved before official results can be published.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.blockers.map((blocker, index) => (
              <div
                key={`${blocker.code}-${blocker.submissionId ?? index}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3.5 py-2.5 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="font-mono text-xs font-semibold text-foreground">
                    {blocker.code}
                  </div>
                  <div className="text-muted-foreground">{blocker.message}</div>
                </div>
                {blocker.submissionId ? (
                  <Badge variant="outline" className="font-mono">
                    {blocker.submissionId}
                  </Badge>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {data.results.length === 0 ? (
        <EmptyState
          icon={<Lock className="h-5 w-5" />}
          title="No ranked results available"
          description={
            isCompleted
              ? 'No official results were recorded for this completed competition.'
              : 'Resolve the publication blockers above to preview ranked standings.'
          }
        />
      ) : (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="th-h3">
                {isCompleted ? 'Published Official Standings' : 'Ranked Results Preview'}
              </CardTitle>
              <CardDescription>
                {isCompleted
                  ? 'Read-only official results persisted at publication.'
                  : 'Optional award titles may be assigned per submission without altering rank.'}
              </CardDescription>
            </div>
            {!isCompleted ? (
              <Button
                type="button"
                disabled={!data.canPublish || isPublishing || Boolean(awardValidation.error)}
                onClick={() => {
                  setActionError(null);
                  setConfirmOpen(true);
                }}
              >
                {isPublishing ? 'Publishing...' : 'Publish Official Results'}
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-y border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-4 py-3 sm:px-6">
                      Rank
                    </th>
                    <th scope="col" className="px-4 py-3 sm:px-6">
                      Submission ID
                    </th>
                    <th scope="col" className="px-4 py-3 sm:px-6">
                      Judges
                    </th>
                    <th scope="col" className="px-4 py-3 sm:px-6">
                      Award Title (Optional)
                    </th>
                    <th scope="col" className="px-4 py-3 text-right sm:px-6">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.results.map((entry) => {
                    const isTied = (rankCounts.get(entry.rank) ?? 0) > 1;
                    return (
                      <tr key={entry.submissionId} className="hover:bg-muted/20">
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono font-semibold text-foreground sm:px-6">
                          <div className="flex items-center gap-2">
                            <span>#{entry.rank}</span>
                            {isTied ? <Badge variant="outline">Tied</Badge> : null}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-foreground sm:px-6">
                          {entry.submissionId}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono text-foreground sm:px-6">
                          {entry.judgeCount}
                        </td>
                        <td className="px-4 py-3.5 sm:px-6">
                          {isCompleted ? (
                            entry.awardTitle ? (
                              <Badge variant="outline" className="inline-flex items-center gap-1">
                                <Award className="h-3 w-3" aria-hidden="true" />
                                <span>{entry.awardTitle}</span>
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )
                          ) : (
                            <Input
                              type="text"
                              aria-label={`Award title for ${entry.submissionId}`}
                              placeholder="Optional award title"
                              value={awardDrafts[entry.submissionId] ?? ''}
                              disabled={!data.canPublish || isPublishing}
                              onChange={(event) => {
                                const nextValue = event.target.value;
                                setAwardDrafts((prev) => ({
                                  ...prev,
                                  [entry.submissionId]: nextValue,
                                }));
                              }}
                            />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-medium tabular-nums text-foreground sm:px-6">
                          {entry.aggregatedScore}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={confirmOpen} onOpenChange={(open) => !isPublishing && setConfirmOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Official Results Publication</DialogTitle>
            <DialogDescription>
              Publishing permanently transitions this competition from PUBLISHED to COMPLETED,
              freezes all {data.results.length} official result(s), and permanently closes
              administrative score corrections. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-foreground">
            Optional awards included:{' '}
            <span className="font-mono font-semibold">{awardValidation.awards.length}</span>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPublishing}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isPublishing}
              onClick={() => void handleConfirmPublish()}
            >
              {isPublishing ? 'Publishing...' : 'Confirm & Publish'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminResultsManager({ competitionId }: AdminResultsManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard
          roles={['ADMIN', 'SUPER_ADMIN']}
          permissions={['admin:access', 'competition:manage']}
        >
          <AdminResultsContent competitionId={competitionId} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
