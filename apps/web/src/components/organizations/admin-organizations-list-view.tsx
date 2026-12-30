'use client';

import * as React from 'react';
import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  type AdminOrganizationsListResponse,
  listAdminOrganizations,
} from '@/lib/organizations-admin-api';
import {
  formatOrganizationType,
  type OrganizationVerificationStatus,
} from '@/lib/organizations-api';

type ListViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: AdminOrganizationsListResponse };

const STATUS_OPTIONS: ReadonlyArray<{
  value: OrganizationVerificationStatus;
  label: string;
}> = [
  { value: 'PENDING', label: 'Pending Review' },
  { value: 'VERIFIED', label: 'Verified (Approved)' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'UNVERIFIED', label: 'Unverified' },
];

const STATUS_BADGE_META: Record<
  OrganizationVerificationStatus,
  { label: string; variant: 'default' | 'secondary' | 'outline' }
> = {
  PENDING: { label: 'PENDING', variant: 'secondary' },
  VERIFIED: { label: 'VERIFIED', variant: 'default' },
  REJECTED: { label: 'REJECTED', variant: 'outline' },
  UNVERIFIED: { label: 'UNVERIFIED', variant: 'outline' },
};

function formatUtcTimestamp(iso: string | null): string {
  if (!iso) {
    return 'Not submitted';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function AdminOrganizationsListContent() {
  const [statusFilter, setStatusFilter] = React.useState<OrganizationVerificationStatus>('PENDING');
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState<ListViewState>({ status: 'loading' });

  const fetchOrganizations = React.useCallback(
    async (targetStatus: OrganizationVerificationStatus, targetPage: number) => {
      try {
        const data = await listAdminOrganizations({
          status: targetStatus,
          page: targetPage,
          limit: 20,
        });
        setState({ status: 'ready', data });
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 403) {
          setState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [],
  );

  React.useEffect(() => {
    let cancelled = false;
    listAdminOrganizations({ status: statusFilter, page, limit: 20 })
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 403) {
          setState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [statusFilter, page]);

  const handleStatusChange = (nextStatus: OrganizationVerificationStatus) => {
    setState({ status: 'loading' });
    setStatusFilter(nextStatus);
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setState({ status: 'loading' });
    setPage(nextPage);
  };

  const handleRetry = () => {
    setState({ status: 'loading' });
    void fetchOrganizations(statusFilter, page);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Organization Administration
            </span>
            <CardTitle className="th-h1">Organization Verification</CardTitle>
            <CardDescription>
              Review submitted organization verification requests and inspect audit history.
            </CardDescription>
          </div>

          <div className="w-full space-y-1.5 sm:w-56">
            <label
              htmlFor="admin-org-status-filter"
              className="text-xs font-medium text-muted-foreground"
            >
              Verification Status
            </label>
            <select
              id="admin-org-status-filter"
              value={statusFilter}
              onChange={(event) =>
                handleStatusChange(event.target.value as OrganizationVerificationStatus)
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
      </Card>

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading organizations..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {state.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={state.message} />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load organizations"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' ? (
        state.data.organizations.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title="No organizations found"
            description={`No organizations currently match the ${STATUS_BADGE_META[statusFilter].label} status.`}
          />
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              {state.data.organizations.map((org) => {
                const statusMeta = STATUS_BADGE_META[org.verificationStatus];
                return (
                  <Card key={org.id}>
                    <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="th-h3 break-words">{org.name}</h2>
                          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        </div>
                        <p className="th-caption">
                          Slug: <span className="font-mono text-foreground">{org.slug}</span> ·{' '}
                          {formatOrganizationType(org.organizationType)} · Owner:{' '}
                          {org.ownerFullName}
                        </p>
                        <p className="th-caption">
                          Submitted: {formatUtcTimestamp(org.verificationSubmittedAt)}
                          {org.verifiedAt
                            ? ` · Verified: ${formatUtcTimestamp(org.verifiedAt)}`
                            : ''}
                        </p>
                      </div>

                      <div className="shrink-0">
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/admin/organizations/${encodeURIComponent(org.id)}`}>
                            Review Request
                          </Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {state.data.pagination.totalPages > 1 ? (
              <div className="flex items-center justify-between rounded-md border border-border bg-card px-4 py-3 text-sm">
                <span className="th-caption">
                  Page {state.data.pagination.page} of {state.data.pagination.totalPages} (
                  {state.data.pagination.total} total)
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
        )
      ) : null}
    </div>
  );
}

export function AdminOrganizationsListView() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'organization:verify']}
      >
        <AdminOrganizationsListContent />
      </RoleGuard>
    </main>
  );
}
