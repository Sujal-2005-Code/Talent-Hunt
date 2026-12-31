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
  Search,
} from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { getErrorMessage } from '@/lib/errors';
import { fetchPublicFeedCategories, type PublicFeedCategoryItem } from '@/lib/feed';
import {
  formatOpportunityType,
  listPublicOpportunities,
  OPPORTUNITY_TYPE_OPTIONS,
  type OpportunityType,
  type PublicOpportunitiesListResponse,
  type PublicOpportunityItem,
} from '@/lib/opportunities-api';

const PAGE_LIMIT = 12;
const SEARCH_DEBOUNCE_MS = 300;

type RemoteFilterValue = 'all' | 'remote' | 'onsite';

type BrowseState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: PublicOpportunitiesListResponse };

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

export function PublicOpportunitiesBrowseView() {
  const [searchInput, setSearchInput] = React.useState('');
  const [appliedQuery, setAppliedQuery] = React.useState('');
  const [selectedType, setSelectedType] = React.useState<OpportunityType | ''>('');
  const [selectedCategory, setSelectedCategory] = React.useState('');
  const [remoteFilter, setRemoteFilter] = React.useState<RemoteFilterValue>('all');
  const [page, setPage] = React.useState(1);
  const [retryToken, setRetryToken] = React.useState(0);

  const [categories, setCategories] = React.useState<PublicFeedCategoryItem[]>([]);
  const [state, setState] = React.useState<BrowseState>({ status: 'loading' });

  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchPublicFeedCategories(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setCategories(items);
        }
      })
      .catch(() => {
        // Keep category dropdown usable with "All categories" if metadata fetch fails.
      });

    return () => {
      controller.abort();
    };
  }, []);

  React.useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) {
      return;
    }

    const timer = setTimeout(() => {
      setState({ status: 'loading' });
      setAppliedQuery(trimmed);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [searchInput, appliedQuery]);

  React.useEffect(() => {
    const controller = new AbortController();
    const requestId = ++requestIdRef.current;

    const remote = remoteFilter === 'remote' ? true : remoteFilter === 'onsite' ? false : undefined;

    listPublicOpportunities(
      {
        type: selectedType || undefined,
        category: selectedCategory || undefined,
        remote,
        q: appliedQuery || undefined,
        page,
        limit: PAGE_LIMIT,
      },
      controller.signal,
    )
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
  }, [selectedType, selectedCategory, remoteFilter, appliedQuery, page, retryToken]);

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setState({ status: 'loading' });
    if (trimmed !== appliedQuery) {
      setAppliedQuery(trimmed);
      setPage(1);
    } else {
      setRetryToken((prev) => prev + 1);
    }
  };

  const handleResetFilters = () => {
    setState({ status: 'loading' });
    setSearchInput('');
    setAppliedQuery('');
    setSelectedType('');
    setSelectedCategory('');
    setRemoteFilter('all');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(appliedQuery) ||
    Boolean(searchInput.trim()) ||
    Boolean(selectedType) ||
    Boolean(selectedCategory) ||
    remoteFilter !== 'all';

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-2 border-b border-border pb-6">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Opportunities Marketplace
        </span>
        <h1 className="th-h1">Opportunities</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Browse verified jobs, internships, auditions, and freelance roles posted by organizations
          on Talent Hunt.
        </p>
      </header>

      <section
        aria-label="Filter opportunities"
        className="rounded-lg border border-border bg-card p-4"
      >
        <form onSubmit={handleSearchSubmit} className="grid gap-3 md:grid-cols-12 md:items-end">
          <div className="space-y-1.5 md:col-span-5">
            <label
              htmlFor="opportunities-search"
              className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              Search
            </label>
            <div className="flex gap-2">
              <Input
                id="opportunities-search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Role, skill, location, or organization..."
                maxLength={120}
              />
              <Button type="submit" variant="secondary" className="shrink-0">
                <Search className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Search
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="opportunities-type"
              className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              Type
            </label>
            <select
              id="opportunities-type"
              value={selectedType}
              onChange={(event) => {
                setState({ status: 'loading' });
                setSelectedType(event.target.value as OpportunityType | '');
                setPage(1);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="">All types</option>
              {OPPORTUNITY_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 md:col-span-3">
            <label
              htmlFor="opportunities-category"
              className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              Category
            </label>
            <select
              id="opportunities-category"
              value={selectedCategory}
              onChange={(event) => {
                setState({ status: 'loading' });
                setSelectedCategory(event.target.value);
                setPage(1);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="opportunities-remote"
              className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              Work Mode
            </label>
            <select
              id="opportunities-remote"
              value={remoteFilter}
              onChange={(event) => {
                setState({ status: 'loading' });
                setRemoteFilter(event.target.value as RemoteFilterValue);
                setPage(1);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="all">All locations</option>
              <option value="remote">Remote only</option>
              <option value="onsite">On-site</option>
            </select>
          </div>
        </form>

        {hasActiveFilters ? (
          <div className="mt-3 flex justify-end border-t border-border pt-3">
            <Button type="button" variant="ghost" size="sm" onClick={handleResetFilters}>
              Clear filters
            </Button>
          </div>
        ) : null}
      </section>

      {state.status === 'loading' ? (
        <div className="space-y-4">
          <LoadingIndicator showLabel label="Loading opportunities..." />
          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Card key={index}>
                <CardHeader className="space-y-3">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </CardHeader>
                <CardContent className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load opportunities"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setRetryToken((prev) => prev + 1);
          }}
        />
      ) : null}

      {state.status === 'ready' && state.data.opportunities.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="No opportunities found"
          description={
            hasActiveFilters
              ? 'No open opportunities match your current filters. Try adjusting or clearing them.'
              : 'There are no open opportunities available right now. Please check back soon.'
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={handleResetFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {state.status === 'ready' && state.data.opportunities.length > 0 ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Showing {state.data.opportunities.length} of {state.data.pagination.total}{' '}
              {state.data.pagination.total === 1 ? 'opportunity' : 'opportunities'}
            </span>
            <span>
              Page {state.data.pagination.page} of {state.data.pagination.totalPages}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {state.data.opportunities.map((opportunity) => (
              <OpportunityCard key={opportunity.id} opportunity={opportunity} />
            ))}
          </div>

          {state.data.pagination.totalPages > 1 ? (
            <nav
              aria-label="Opportunities pagination"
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

function OpportunityCard({ opportunity }: { opportunity: PublicOpportunityItem }) {
  const deadlineLabel = formatUtcDate(opportunity.deadlineAt);
  const locationLabel = opportunity.location
    ? opportunity.isRemote
      ? `${opportunity.location} (Remote)`
      : opportunity.location
    : opportunity.isRemote
      ? 'Remote'
      : 'On-site';

  return (
    <Card className="flex flex-col justify-between transition-colors hover:border-foreground/40">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">{formatOpportunityType(opportunity.type)}</Badge>
          <Badge variant={opportunity.isRemote ? 'secondary' : 'outline'}>
            {opportunity.isRemote ? 'Remote' : 'On-site'}
          </Badge>
          {opportunity.category ? (
            <Badge variant="outline">{opportunity.category.name}</Badge>
          ) : null}
        </div>

        <div className="space-y-1">
          <CardTitle className="text-lg leading-snug">
            <Link
              href={`/opportunities/${opportunity.id}`}
              className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {opportunity.title}
            </Link>
          </CardTitle>

          <div className="flex items-center gap-2 pt-1 text-sm text-muted-foreground">
            {opportunity.organization.logoUrl ? (
              <span className="h-6 w-6 shrink-0 overflow-hidden rounded border border-border">
                <TalentMedia
                  type="image"
                  src={opportunity.organization.logoUrl}
                  alt={`${opportunity.organization.name} logo`}
                  aspectRatio="1:1"
                  objectFit="cover"
                  className="h-full w-full border-0"
                />
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border bg-muted/40 text-foreground"
              >
                <Building2 className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="truncate font-medium text-foreground">
              {opportunity.organization.name}
            </span>
            {opportunity.organization.isVerified ? (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-foreground"
                aria-label="Verified Organization"
              />
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
          {opportunity.description}
        </p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            {locationLabel}
          </span>
          {opportunity.compensationText ? (
            <span className="font-medium text-foreground">{opportunity.compensationText}</span>
          ) : null}
          {deadlineLabel ? (
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Apply by {deadlineLabel}
            </span>
          ) : null}
        </div>

        <div className="pt-1">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/opportunities/${opportunity.id}`}>View Details</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
