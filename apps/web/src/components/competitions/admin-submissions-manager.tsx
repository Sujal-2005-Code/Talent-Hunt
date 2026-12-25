'use client';

import * as React from 'react';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  type AdminCompetitionSubmissionsListResponse,
  type AdminSubmissionStatus,
  listAdminCompetitionSubmissions,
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
  | { status: 'ready'; data: AdminCompetitionSubmissionsListResponse };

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

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function AdminSubmissionsContent({ competitionId }: AdminSubmissionsManagerProps) {
  const [statusFilter, setStatusFilter] = React.useState<'' | AdminSubmissionStatus>('');
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });

  const fetchSubmissions = React.useCallback(
    async (targetPage: number, targetStatus: '' | AdminSubmissionStatus) => {
      try {
        const data = await listAdminCompetitionSubmissions(competitionId, {
          page: targetPage,
          limit: 20,
          ...(targetStatus ? { status: targetStatus } : {}),
        });
        setState({ status: 'ready', data });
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
          setState({ status: 'ready', data });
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
        <CardContent className="border-t border-border pt-4">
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
        </CardContent>
      </Card>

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
                <CardContent className="flex flex-wrap items-center gap-4 border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>
                    Submitted:{' '}
                    {submission.submittedAt
                      ? formatUtcTimestamp(submission.submittedAt)
                      : 'Not submitted'}
                  </span>
                  {submission.reopenUntil ? (
                    <span>Reopen until: {formatUtcTimestamp(submission.reopenUntil)}</span>
                  ) : null}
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

export function AdminSubmissionsManager({ competitionId }: AdminSubmissionsManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard
          roles={['ADMIN', 'SUPER_ADMIN']}
          permissions={['admin:access', 'competition:manage']}
        >
          <AdminSubmissionsContent competitionId={competitionId} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
