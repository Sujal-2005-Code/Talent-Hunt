'use client';

import * as React from 'react';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  listPublicCompetitions,
  type PublicCompetitionsListResponse,
} from '@/lib/competitions-public-api';
import { getErrorMessage } from '@/lib/errors';
import { isAuthorized } from '@/lib/rbac';

type ViewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: PublicCompetitionsListResponse };

export function PublicCompetitionsView() {
  const { status: authStatus, user } = useAuth();
  const canViewMyRegistrations =
    authStatus === 'authenticated' &&
    isAuthorized(user, { roles: ['TALENT'], permissions: ['competition:participate'] });
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });

  const fetchCompetitions = React.useCallback(async (targetPage: number) => {
    try {
      const data = await listPublicCompetitions({ page: targetPage, limit: 20 });
      setState({ status: 'ready', data });
    } catch (error) {
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, []);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void fetchCompetitions(page);
  }, [fetchCompetitions, page]);

  const handlePageChange = React.useCallback((nextPage: number) => {
    setState({ status: 'loading' });
    setPage(nextPage);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    listPublicCompetitions({ page, limit: 20 })
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data });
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
  }, [page]);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-6">
          <Card>
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Talent Arena
                  </span>
                  <CardTitle className="th-h1">Competitions</CardTitle>
                  <CardDescription>
                    Browse published and completed Talent Hunt competitions. Official standings are
                    linked once results are finalized.
                  </CardDescription>
                </div>
                {canViewMyRegistrations ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/competitions/registrations">My Registrations</Link>
                  </Button>
                ) : null}
              </div>
            </CardHeader>
          </Card>

          {state.status === 'loading' ? (
            <Card>
              <CardHeader>
                <LoadingIndicator showLabel label="Loading competitions..." />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
          ) : null}

          {state.status === 'error' ? (
            <ErrorState
              title="Unable to load competitions"
              message={state.message}
              onRetry={handleRetry}
            />
          ) : null}

          {state.status === 'ready' && state.data.competitions.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" />}
              title="No competitions available"
              description="There are no published or completed competitions right now."
            />
          ) : null}

          {state.status === 'ready' && state.data.competitions.length > 0 ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                {state.data.competitions.map((competition) => (
                  <Card key={competition.id} className="flex flex-col justify-between">
                    <CardHeader className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={competition.status === 'COMPLETED' ? 'default' : 'outline'}>
                          {competition.status}
                        </Badge>
                        <Badge variant="outline">{competition.participationMode}</Badge>
                        {competition.status === 'PUBLISHED' ? (
                          <Badge variant="outline">{competition.phase}</Badge>
                        ) : null}
                      </div>
                      <CardTitle className="th-h3">{competition.title}</CardTitle>
                      <CardDescription className="line-clamp-3">
                        {competition.description}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-0">
                      <span className="text-xs text-muted-foreground">
                        {competition.category ? competition.category.name : 'Open Category'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/competitions/${encodeURIComponent(competition.slug)}`}>
                            View details
                          </Link>
                        </Button>
                        {competition.status === 'COMPLETED' ? (
                          <Button variant="outline" size="sm" asChild>
                            <Link
                              href={`/competitions/${encodeURIComponent(competition.slug)}/results`}
                            >
                              View results
                            </Link>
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
        </div>
      </main>
    </AppShell>
  );
}
