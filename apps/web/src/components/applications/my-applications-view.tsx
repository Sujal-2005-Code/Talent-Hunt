'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MapPin,
} from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { getErrorMessage } from '@/lib/errors';
import {
  type CreatorApplicationsListResponse,
  type CreatorOpportunityApplicationItem,
  formatOpportunityType,
  listMyApplications,
} from '@/lib/opportunities-api';

const PAGE_LIMIT = 12;

type ApplicationsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CreatorApplicationsListResponse };

function formatUtcDate(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function MyApplicationsView() {
  return (
    <RoleGuard roles={['TALENT']} permissions={['opportunity:apply']}>
      <MyApplicationsContent />
    </RoleGuard>
  );
}

function MyApplicationsContent() {
  const [page, setPage] = React.useState(1);
  const [retryToken, setRetryToken] = React.useState(0);
  const [state, setState] = React.useState<ApplicationsState>({ status: 'loading' });
  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    const controller = new AbortController();
    const requestId = ++requestIdRef.current;

    listMyApplications({ page, limit: PAGE_LIMIT }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted || requestId !== requestIdRef.current) {
          return;
        }
        if (
          page > 1 &&
          data.pagination.total > 0 &&
          data.pagination.totalPages > 0 &&
          page > data.pagination.totalPages
        ) {
          setPage(data.pagination.totalPages);
          return;
        }
        setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          isAbortError(error) ||
          requestId !== requestIdRef.current
        ) {
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      controller.abort();
    };
  }, [page, retryToken]);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Opportunities Marketplace
          </span>
          <h1 className="th-h1">My Applications</h1>
          <p className="text-sm text-muted-foreground">
            Track the status of your submitted opportunity applications.
          </p>
        </div>

        <Button variant="outline" size="sm" asChild>
          <Link href="/opportunities">Browse Opportunities</Link>
        </Button>
      </header>

      {state.status === 'loading' ? (
        <div className="space-y-4">
          <LoadingIndicator showLabel label="Loading your applications..." />
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card key={index}>
                <CardHeader className="space-y-2">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-6 w-2/3" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-4 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load applications"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setRetryToken((prev) => prev + 1);
          }}
        />
      ) : null}

      {state.status === 'ready' && state.data.applications.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="No applications yet"
          description="When you apply to open opportunities, your submitted applications will appear here."
          action={
            <Button asChild>
              <Link href="/opportunities">Explore Opportunities</Link>
            </Button>
          }
        />
      ) : null}

      {state.status === 'ready' && state.data.applications.length > 0 ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Showing {state.data.applications.length} of {state.data.pagination.total}{' '}
              {state.data.pagination.total === 1 ? 'application' : 'applications'}
            </span>
            <span>
              Page {state.data.pagination.page} of {state.data.pagination.totalPages}
            </span>
          </div>

          <div className="space-y-4">
            {state.data.applications.map((application) => (
              <ApplicationCard key={application.id} application={application} />
            ))}
          </div>

          {state.data.pagination.totalPages > 1 ? (
            <nav
              aria-label="Applications pagination"
              className="flex items-center justify-between border-t border-border pt-4"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={state.data.pagination.page <= 1}
                onClick={() => {
                  setState({ status: 'loading' });
                  setPage((prev) => Math.max(1, prev - 1));
                }}
              >
                <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
                Previous
              </Button>

              <span className="text-xs font-medium text-muted-foreground">
                Page {state.data.pagination.page} of {state.data.pagination.totalPages}
              </span>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={state.data.pagination.page >= state.data.pagination.totalPages}
                onClick={() => {
                  setState({ status: 'loading' });
                  setPage((prev) => Math.min(state.data.pagination.totalPages, prev + 1));
                }}
              >
                Next
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
              </Button>
            </nav>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

function ApplicationCard({ application }: { application: CreatorOpportunityApplicationItem }) {
  const submittedLabel = formatUtcDate(application.createdAt);
  const deadlineLabel = formatUtcDate(application.opportunity.deadlineAt);
  const locationLabel = application.opportunity.location
    ? application.opportunity.isRemote
      ? `${application.opportunity.location} (Remote)`
      : application.opportunity.location
    : application.opportunity.isRemote
      ? 'Remote'
      : 'On-site';

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">{application.status}</Badge>
            <Badge variant="outline">{formatOpportunityType(application.opportunity.type)}</Badge>
            <Badge variant="secondary">{application.opportunity.status}</Badge>
          </div>
          {submittedLabel ? (
            <span className="text-xs text-muted-foreground">Submitted {submittedLabel}</span>
          ) : null}
        </div>

        <div className="space-y-1">
          <CardTitle className="text-lg">
            <Link
              href={`/opportunities/${application.opportunity.id}`}
              className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {application.opportunity.title}
            </Link>
          </CardTitle>

          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {application.opportunity.organization.logoUrl ? (
              <span className="h-5 w-5 shrink-0 overflow-hidden rounded border border-border">
                <TalentMedia
                  type="image"
                  src={application.opportunity.organization.logoUrl}
                  alt={`${application.opportunity.organization.name} logo`}
                  aspectRatio="1:1"
                  objectFit="cover"
                  className="h-full w-full border-0"
                />
              </span>
            ) : (
              <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <Link
              href={`/org/${application.opportunity.organization.slug}`}
              className="font-medium text-foreground hover:underline"
            >
              {application.opportunity.organization.name}
            </Link>
            {application.opportunity.organization.isVerified ? (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-foreground"
                aria-label="Verified Organization"
              />
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
          {application.coverNote}
        </p>

        {application.portfolioItems.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Attached Portfolio Highlights
            </p>
            <div className="flex flex-wrap gap-2">
              {application.portfolioItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded border border-border bg-muted/20 p-1.5 pr-2.5"
                >
                  {item.thumbnailUrl || item.mediaUrl ? (
                    <span className="h-8 w-8 shrink-0 overflow-hidden rounded border border-border">
                      <TalentMedia
                        type={item.resourceType === 'VIDEO' ? 'video' : 'image'}
                        src={item.thumbnailUrl ?? item.mediaUrl}
                        alt={item.title}
                        aspectRatio="1:1"
                        objectFit="cover"
                        className="h-full w-full border-0"
                      />
                    </span>
                  ) : null}
                  <span className="text-xs font-medium text-foreground">{item.title}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {locationLabel}
            </span>
            {deadlineLabel ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Deadline {deadlineLabel}
              </span>
            ) : null}
          </div>

          <Button variant="outline" size="sm" asChild>
            <Link href={`/opportunities/${application.opportunity.id}`}>View Opportunity</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
