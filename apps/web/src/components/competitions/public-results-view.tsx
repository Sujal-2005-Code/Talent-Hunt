'use client';

import * as React from 'react';
import Link from 'next/link';
import { Award, Trophy } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  getPublicCompetitionResults,
  type PublicCompetitionResultsResponse,
} from '@/lib/competitions-results-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface PublicResultsViewProps {
  slug: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: PublicCompetitionResultsResponse };

export function PublicResultsView({ slug }: PublicResultsViewProps) {
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });

  const applyResult = React.useCallback(async () => {
    try {
      const data = await getPublicCompetitionResults(slug);
      setState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        setState({ status: 'unavailable' });
        return;
      }
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [slug]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void applyResult();
  }, [applyResult]);

  React.useEffect(() => {
    let cancelled = false;
    getPublicCompetitionResults(slug)
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setState({ status: 'unavailable' });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const rankCounts = React.useMemo(() => {
    const counts = new Map<number, number>();
    if (state.status !== 'ready') {
      return counts;
    }
    for (const entry of state.data.results) {
      counts.set(entry.rank, (counts.get(entry.rank) ?? 0) + 1);
    }
    return counts;
  }, [state]);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        {state.status === 'loading' ? (
          <Card>
            <CardHeader>
              <LoadingIndicator showLabel label="Loading official results..." />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>
        ) : null}

        {state.status === 'unavailable' ? (
          <EmptyState
            icon={<Trophy className="h-5 w-5" />}
            title="Official results are not available"
            description="Official competition standings are published only after judging finishes and the competition is marked completed."
            action={
              <Button variant="outline" asChild>
                <Link href="/">Return Home</Link>
              </Button>
            }
          />
        ) : null}

        {state.status === 'error' ? (
          <ErrorState
            title="Unable to load official results"
            message={state.message}
            onRetry={handleRetry}
          />
        ) : null}

        {state.status === 'ready' ? (
          <div className="space-y-6">
            <Card>
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Official Results
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{state.data.competition.participationMode}</Badge>
                    <Badge>{state.data.competition.status}</Badge>
                  </div>
                </div>
                <CardTitle className="th-h1">{state.data.competition.title}</CardTitle>
                <CardDescription>
                  Finalized official rankings aggregated from completed judge evaluations.
                </CardDescription>
              </CardHeader>
            </Card>

            {state.data.results.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-5 w-5" />}
                title="No ranked entries recorded"
                description="This competition is completed, and no ranked submissions are listed."
              />
            ) : (
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          <th scope="col" className="px-4 py-3 sm:px-6">
                            Rank
                          </th>
                          <th scope="col" className="px-4 py-3 sm:px-6">
                            Submission
                          </th>
                          <th scope="col" className="px-4 py-3 sm:px-6">
                            Participant
                          </th>
                          <th scope="col" className="px-4 py-3 sm:px-6">
                            Award
                          </th>
                          <th scope="col" className="px-4 py-3 text-right sm:px-6">
                            Score
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {state.data.results.map((entry) => {
                          const isTied = (rankCounts.get(entry.rank) ?? 0) > 1;
                          return (
                            <tr key={entry.submissionId} className="hover:bg-muted/20">
                              <td className="whitespace-nowrap px-4 py-4 font-mono font-semibold text-foreground sm:px-6">
                                <div className="flex items-center gap-2">
                                  <span>#{entry.rank}</span>
                                  {isTied ? <Badge variant="outline">Tied</Badge> : null}
                                </div>
                              </td>
                              <td className="px-4 py-4 font-medium text-foreground sm:px-6">
                                {entry.submissionTitle}
                              </td>
                              <td className="px-4 py-4 text-foreground sm:px-6">
                                <div className="flex flex-wrap items-center gap-2">
                                  {entry.participantUsername ? (
                                    <Link
                                      href={`/u/${encodeURIComponent(entry.participantUsername)}`}
                                      className="underline underline-offset-4 hover:text-muted-foreground"
                                    >
                                      {entry.participantDisplayName}
                                    </Link>
                                  ) : (
                                    <span>{entry.participantDisplayName}</span>
                                  )}
                                  {entry.participantType === 'TEAM' ? (
                                    <Badge variant="outline">Team</Badge>
                                  ) : null}
                                </div>
                              </td>
                              <td className="px-4 py-4 sm:px-6">
                                {entry.awardTitle ? (
                                  <Badge
                                    variant="outline"
                                    className="inline-flex items-center gap-1"
                                  >
                                    <Award className="h-3 w-3" aria-hidden="true" />
                                    <span>{entry.awardTitle}</span>
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-right font-mono font-medium tabular-nums text-foreground sm:px-6">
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
          </div>
        ) : null}
      </main>
    </AppShell>
  );
}
