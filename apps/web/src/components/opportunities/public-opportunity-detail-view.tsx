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
import { useAuth } from '@/components/auth/auth-provider';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  applyToOpportunity,
  type CreatorOpportunityApplicationItem,
  formatOpportunityType,
  getMyOpportunityApplication,
  getPublicOpportunity,
  OPPORTUNITY_ID_REGEX,
  type PublicOpportunityItem,
} from '@/lib/opportunities-api';
import { formatOrganizationType } from '@/lib/organizations-api';
import { fetchMyPortfolio, type OwnedPortfolioItem } from '@/lib/portfolio';
import { isAuthorized } from '@/lib/rbac';

export interface PublicOpportunityDetailViewProps {
  opportunityId: string;
}

const MAX_COVER_NOTE_LENGTH = 3000;
const MAX_PORTFOLIO_SELECTIONS = 6;

type DetailState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; opportunity: PublicOpportunityItem };

type ApplicationLookupState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; application: CreatorOpportunityApplicationItem | null };

type PortfolioLoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: OwnedPortfolioItem[] };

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
  const { user, status: authStatus } = useAuth();
  const authLoading = authStatus === 'loading';
  const isAuthenticated = authStatus === 'authenticated';
  const canApply =
    isAuthenticated &&
    isAuthorized(user, {
      roles: ['TALENT'],
      permissions: ['opportunity:apply'],
    });

  const [appState, setAppState] = React.useState<ApplicationLookupState>({ status: 'idle' });
  const [appReloadToken, setAppReloadToken] = React.useState(0);
  const [submitSuccess, setSubmitSuccess] = React.useState<string | null>(null);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [coverNote, setCoverNote] = React.useState('');
  const [selectedPortfolioIds, setSelectedPortfolioIds] = React.useState<string[]>([]);
  const [portfolioState, setPortfolioState] = React.useState<PortfolioLoadState>({
    status: 'idle',
  });
  const [portfolioRetryToken, setPortfolioRetryToken] = React.useState(0);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const appRequestIdRef = React.useRef(0);

  React.useEffect(() => {
    if (!canApply) {
      return;
    }

    const controller = new AbortController();
    const requestId = ++appRequestIdRef.current;

    getMyOpportunityApplication(opportunity.id, controller.signal)
      .then(({ application }) => {
        if (controller.signal.aborted || requestId !== appRequestIdRef.current) {
          return;
        }
        setAppState({ status: 'ready', application });
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          isAbortError(error) ||
          requestId !== appRequestIdRef.current
        ) {
          return;
        }
        setAppState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      controller.abort();
    };
  }, [canApply, opportunity.id, appReloadToken]);

  React.useEffect(() => {
    if (!modalOpen || !canApply) {
      return;
    }

    let cancelled = false;

    fetchMyPortfolio()
      .then((items) => {
        if (!cancelled) {
          setPortfolioState({ status: 'ready', items });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPortfolioState({ status: 'error', message: getErrorMessage(error) });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [modalOpen, canApply, portfolioRetryToken]);

  const handleOpenModal = () => {
    setFormError(null);
    setPortfolioState({ status: 'loading' });
    setModalOpen(true);
  };

  const togglePortfolioItem = (itemId: string) => {
    setSelectedPortfolioIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((id) => id !== itemId);
      }
      if (prev.length >= MAX_PORTFOLIO_SELECTIONS) {
        return prev;
      }
      return [...prev, itemId];
    });
  };

  const handleSubmitApplication = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedNote = coverNote.trim();
    if (!trimmedNote) {
      setFormError('Cover note is required.');
      return;
    }
    if (trimmedNote.length > MAX_COVER_NOTE_LENGTH) {
      setFormError(`Cover note cannot exceed ${MAX_COVER_NOTE_LENGTH} characters.`);
      return;
    }
    if (selectedPortfolioIds.length > MAX_PORTFOLIO_SELECTIONS) {
      setFormError(`You can attach at most ${MAX_PORTFOLIO_SELECTIONS} portfolio items.`);
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    try {
      await applyToOpportunity(opportunity.id, {
        coverNote: trimmedNote,
        portfolioItemIds: selectedPortfolioIds,
      });

      const refreshed = await getMyOpportunityApplication(opportunity.id);
      setAppState({ status: 'ready', application: refreshed.application });
      setModalOpen(false);
      setCoverNote('');
      setSelectedPortfolioIds([]);
      setSubmitSuccess('Your application has been submitted.');
    } catch (error: unknown) {
      if (error instanceof ApiError && error.statusCode === 409) {
        try {
          const refreshed = await getMyOpportunityApplication(opportunity.id);
          if (refreshed.application) {
            setAppState({ status: 'ready', application: refreshed.application });
            setModalOpen(false);
            setFormError(null);
            setSubmitSuccess('You have already applied to this opportunity.');
            return;
          }
        } catch {
          // Fall through to showing the 409 conflict message.
        }
      }
      setFormError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const publishedLabel = formatUtcDate(opportunity.publishedAt ?? opportunity.createdAt);
  const deadlineLabel = formatUtcDate(opportunity.deadlineAt);
  const locationLabel = opportunity.location
    ? opportunity.isRemote
      ? `${opportunity.location} · Remote eligible`
      : opportunity.location
    : opportunity.isRemote
      ? 'Remote'
      : 'On-site';

  const trimmedNoteLength = coverNote.trim().length;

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
            {submitSuccess ? (
              <div
                role="status"
                className="rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground"
              >
                {submitSuccess}
              </div>
            ) : null}

            {authLoading ? (
              <LoadingIndicator showLabel label="Checking account status..." />
            ) : !isAuthenticated ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">Apply for this role</h2>
                  <p className="text-xs text-muted-foreground">
                    Sign in with a Talent account to submit your cover note and portfolio items.
                  </p>
                </div>
                <Button asChild className="shrink-0">
                  <Link href="/login">Sign In to Apply</Link>
                </Button>
              </div>
            ) : !canApply ? (
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-foreground">Apply for this role</h2>
                <p className="text-xs text-muted-foreground">
                  Only Talent accounts with application access can apply for opportunities.
                </p>
              </div>
            ) : appState.status === 'loading' || appState.status === 'idle' ? (
              <LoadingIndicator showLabel label="Checking application status..." />
            ) : appState.status === 'error' ? (
              <ErrorState
                title="Unable to check application status"
                message={appState.message}
                onRetry={() => {
                  setAppState({ status: 'loading' });
                  setAppReloadToken((prev) => prev + 1);
                }}
              />
            ) : appState.application ? (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">Application Status</h2>
                      <Badge variant="default">{appState.application.status}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Submitted on {formatUtcDate(appState.application.createdAt)}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" asChild className="shrink-0">
                    <Link href="/applications">View My Applications</Link>
                  </Button>
                </div>
                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {appState.application.coverNote}
                </p>
                {appState.application.portfolioItems.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {appState.application.portfolioItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 rounded border border-border bg-background p-1.5 pr-2.5"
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
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">Apply for this role</h2>
                  <p className="text-xs text-muted-foreground">
                    Submit a cover note and attach up to {MAX_PORTFOLIO_SELECTIONS} portfolio
                    highlights.
                  </p>
                </div>
                <Button type="button" onClick={handleOpenModal} className="shrink-0">
                  Apply Now
                </Button>
              </div>
            )}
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

      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          if (!isSubmitting) {
            setModalOpen(open);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Apply to {opportunity.title}</DialogTitle>
            <DialogDescription>
              {opportunity.organization.name} · Include a cover note and optionally select up to{' '}
              {MAX_PORTFOLIO_SELECTIONS} portfolio items.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitApplication} className="space-y-5">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-foreground bg-muted/40 px-3 py-2 text-xs font-medium text-foreground"
              >
                {formError}
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="application-cover-note"
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Cover Note
                </label>
                <span className="text-xs text-muted-foreground">
                  {trimmedNoteLength}/{MAX_COVER_NOTE_LENGTH} characters
                </span>
              </div>
              <Textarea
                id="application-cover-note"
                value={coverNote}
                onChange={(event) => setCoverNote(event.target.value)}
                placeholder="Introduce your relevant experience, strengths, and interest in this role..."
                rows={5}
                maxLength={MAX_COVER_NOTE_LENGTH}
                disabled={isSubmitting}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Portfolio Highlights (Optional)
                </span>
                <span className="text-xs text-muted-foreground">
                  Selected {selectedPortfolioIds.length} / {MAX_PORTFOLIO_SELECTIONS}
                </span>
              </div>

              {portfolioState.status === 'loading' || portfolioState.status === 'idle' ? (
                <div className="space-y-2">
                  <LoadingIndicator showLabel label="Loading your portfolio..." />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : portfolioState.status === 'error' ? (
                <ErrorState
                  title="Unable to load portfolio items"
                  message={portfolioState.message}
                  onRetry={() => {
                    setPortfolioState({ status: 'loading' });
                    setPortfolioRetryToken((prev) => prev + 1);
                  }}
                />
              ) : portfolioState.items.length === 0 ? (
                <p className="rounded-md border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                  No portfolio items found. You can still submit your application with your cover
                  note.
                </p>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border p-2">
                  {portfolioState.items.map((item) => {
                    const checked = selectedPortfolioIds.includes(item.id);
                    const disabled =
                      isSubmitting ||
                      (!checked && selectedPortfolioIds.length >= MAX_PORTFOLIO_SELECTIONS);
                    const previewUrl = item.media?.thumbnailUrl || item.media?.mediaUrl || null;

                    return (
                      <label
                        key={item.id}
                        className="flex cursor-pointer items-center gap-3 rounded border border-border bg-background p-2 hover:bg-muted/30"
                      >
                        <Checkbox
                          checked={checked}
                          disabled={disabled}
                          onCheckedChange={() => togglePortfolioItem(item.id)}
                          aria-label={`Select portfolio item ${item.title}`}
                        />
                        {previewUrl ? (
                          <span className="h-10 w-10 shrink-0 overflow-hidden rounded border border-border">
                            <TalentMedia
                              type={item.media.resourceType === 'VIDEO' ? 'video' : 'image'}
                              src={previewUrl}
                              alt={item.title}
                              aspectRatio="1:1"
                              objectFit="cover"
                              className="h-full w-full border-0"
                            />
                          </span>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-border bg-muted/30 text-xs text-muted-foreground"
                          >
                            N/A
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {item.title}
                          </span>
                          {item.category ? (
                            <span className="block text-xs text-muted-foreground">
                              {item.category.name}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Submitting...' : 'Submit Application'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
