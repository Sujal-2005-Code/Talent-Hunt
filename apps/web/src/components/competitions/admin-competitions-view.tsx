'use client';

import * as React from 'react';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  type AdminCompetitionsListResponse,
  listAdminCompetitions,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

type ViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: AdminCompetitionsListResponse };

function formatJudgingEnd(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function AdminCompetitionsContent() {
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });

  const fetchCompetitions = React.useCallback(async (targetPage: number) => {
    try {
      const data = await listAdminCompetitions({ page: targetPage, limit: 20 });
      setState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 403) {
        setState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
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
    listAdminCompetitions({ page, limit: 20 })
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          if (error instanceof ApiError && error.statusCode === 403) {
            setState({ status: 'forbidden', message: getErrorMessage(error) });
            return;
          }
          setState({ status: 'error', message: getErrorMessage(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [page]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Competition Administration
          </span>
          <CardTitle className="th-h1">Admin Competitions</CardTitle>
          <CardDescription>
            Review competitions you manage and open official results preview and publication.
          </CardDescription>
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

      {state.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={state.message} onRetry={handleRetry} />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load admin competitions"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' && state.data.competitions.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-5 w-5" />}
          title="No competitions found"
          description="No competitions are currently available for your administrative scope."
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
                  </div>
                  <CardTitle className="th-h3">{competition.title}</CardTitle>
                  <CardDescription>
                    Judging ends: {formatJudgingEnd(competition.judgingEnd)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-0">
                  <span className="text-xs text-muted-foreground">
                    {competition.category ? competition.category.name : 'Open Category'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competition.id)}/criteria`}
                      >
                        Rubric
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competition.id)}/judges`}
                      >
                        Judges
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competition.id)}/conflicts`}
                      >
                        Conflicts
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competition.id)}/submissions`}
                      >
                        Submissions
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competition.id)}/results`}
                      >
                        Results
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/admin/competitions/${encodeURIComponent(competition.id)}/certificates`}
                      >
                        Certificates
                      </Link>
                    </Button>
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
  );
}

export function AdminCompetitionsView() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'competition:manage']}
      >
        <AdminCompetitionsContent />
      </RoleGuard>
    </main>
  );
}
