'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
} from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  formatOpportunityType,
  getPublicOpportunity,
  OPPORTUNITY_ID_REGEX,
  type PublicOpportunityItem,
} from '@/lib/opportunities-api';
import { formatOrganizationType } from '@/lib/organizations-api';

export interface PublicOpportunityDetailViewProps {
  opportunityId: string;
}

type DetailState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; opportunity: PublicOpportunityItem };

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
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function PublicOpportunityDetailView({ opportunityId }: PublicOpportunityDetailViewProps) {
  const normalizedId = opportunityId.trim();
  const isIdValid = OPPORTUNITY_ID_REGEX.test(normalizedId);

  const [state, setState] = React.useState<DetailState>(
    isIdValid ? { status: 'loading' } : { status: 'not_found' },
  );
  const [retryToken, setRetryToken] = React.useState(0);
  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    if (!isIdValid) {
      return;
    }

    const controller = new AbortController();
    const requestId = ++requestIdRef.current;

    getPublicOpportunity(normalizedId, controller.signal)
      .then(({ opportunity }) => {
        if (controller.signal.aborted || requestId !== requestIdRef.current) {
          return;
        }
        setState({ status: 'ready', opportunity });
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          isAbortError(error) ||
          requestId !== requestIdRef.current
        ) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setState({ status: 'not_found' });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      controller.abort();
    };
  }, [isIdValid, normalizedId, retryToken]);

  const effectiveState: DetailState = isIdValid ? state : { status: 'not_found' };

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/opportunities" className="inline-flex items-center gap-1.5">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Opportunities
          </Link>
        </Button>
      </div>

      {effectiveState.status === 'loading' ? (
        <Card>
          <CardHeader className="space-y-3">
            <LoadingIndicator showLabel label="Loading opportunity details..." />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-8 w-3/4" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {effectiveState.status === 'not_found' ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="Opportunity not found"
          description="This opportunity may have been closed, expired, or removed."
          action={
            <Button asChild>
              <Link href="/opportunities">Browse Open Opportunities</Link>
            </Button>
          }
        />
      ) : null}

      {effectiveState.status === 'error' ? (
        <ErrorState
          title="Unable to load opportunity"
          message={effectiveState.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setRetryToken((prev) => prev + 1);
          }}
        />
      ) : null}

      {effectiveState.status === 'ready' ? (
        <OpportunityDetailContent opportunity={effectiveState.opportunity} />
      ) : null}
    </main>
  );
}

function OpportunityDetailContent({ opportunity }: { opportunity: PublicOpportunityItem }) {
  const publishedLabel = formatUtcDate(opportunity.publishedAt ?? opportunity.createdAt);
  const deadlineLabel = formatUtcDate(opportunity.deadlineAt);
  const locationLabel = opportunity.location
    ? opportunity.isRemote
      ? `${opportunity.location} · Remote eligible`
      : opportunity.location
    : opportunity.isRemote
      ? 'Remote'
      : 'On-site';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-4 border-b border-border">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">{formatOpportunityType(opportunity.type)}</Badge>
            <Badge variant={opportunity.isRemote ? 'secondary' : 'outline'}>
              {opportunity.isRemote ? 'Remote' : 'On-site'}
            </Badge>
            {opportunity.category ? (
              <Badge variant="outline">{opportunity.category.name}</Badge>
            ) : null}
          </div>

          <div className="space-y-2">
            <h1 className="th-h1 break-words">{opportunity.title}</h1>
            <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Building2 className="h-4 w-4" aria-hidden="true" />
                {opportunity.organization.name}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {locationLabel}
              </span>
              {publishedLabel ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  Published {publishedLabel}
                </span>
              ) : null}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-6">
          <dl className="grid gap-4 rounded-md border border-border bg-muted/30 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Compensation
              </dt>
              <dd className="text-sm font-medium text-foreground">
                {opportunity.compensationText || 'Not specified'}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Category
              </dt>
              <dd className="text-sm font-medium text-foreground">
                {opportunity.category?.name || 'Uncategorized'}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Work Mode
              </dt>
              <dd className="text-sm font-medium text-foreground">{locationLabel}</dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Application Deadline
              </dt>
              <dd className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {deadlineLabel || 'No deadline specified'}
              </dd>
            </div>
          </dl>

          <section className="space-y-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Description
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
              {opportunity.description}
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-5">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Requirements
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
              {opportunity.requirements || 'No specific requirements listed.'}
            </p>
          </section>

          <section
            aria-label="Apply for this opportunity"
            className="space-y-3 rounded-md border border-border bg-muted/20 p-4"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-foreground">Apply for this role</h2>
                <p className="text-xs text-muted-foreground">
                  Application submission is not available yet and will be implemented in Task 7.4.
                </p>
              </div>
              <Button type="button" disabled aria-disabled="true" className="shrink-0">
                Apply (Coming Soon)
              </Button>
            </div>
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            {opportunity.organization.logoUrl ? (
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-border">
                <TalentMedia
                  type="image"
                  src={opportunity.organization.logoUrl}
                  alt={`${opportunity.organization.name} logo`}
                  aspectRatio="1:1"
                  objectFit="cover"
                  className="h-full w-full border-0"
                />
              </div>
            ) : (
              <div
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-foreground"
              >
                <Building2 className="h-6 w-6" />
              </div>
            )}

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{opportunity.organization.name}</CardTitle>
                {opportunity.organization.isVerified ? (
                  <Badge variant="default" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Verified Organization
                  </Badge>
                ) : null}
              </div>
              <CardDescription className="text-xs">
                {formatOrganizationType(opportunity.organization.organizationType)} · @
                {opportunity.organization.slug}
              </CardDescription>
            </div>
          </div>

          <Button variant="outline" size="sm" asChild className="shrink-0">
            <Link href={`/org/${opportunity.organization.slug}`}>View Organization Profile</Link>
          </Button>
        </CardHeader>
      </Card>
    </div>
  );
}
