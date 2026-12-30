'use client';

import * as React from 'react';
import Link from 'next/link';
import { Building2, CheckCircle2, Clock, ExternalLink, Globe, Shield } from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  formatOrganizationType,
  getPublicOrganizationBySlug,
  ORGANIZATION_SLUG_REGEX,
  type OrganizationVerificationStatus,
  type PublicOrganization,
} from '@/lib/organizations-api';

export interface PublicOrganizationProfileViewProps {
  slug: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; organization: PublicOrganization };

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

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

function getVerificationDisplay(
  status: OrganizationVerificationStatus,
  isVerified: boolean,
): {
  label: string;
  variant: 'default' | 'secondary' | 'outline';
  description: string;
} {
  if (isVerified || status === 'VERIFIED') {
    return {
      label: 'Verified Organization',
      variant: 'default',
      description: 'This organization has been verified by Talent Hunt.',
    };
  }
  if (status === 'PENDING') {
    return {
      label: 'Pending Verification',
      variant: 'secondary',
      description: 'Verification review is currently in progress.',
    };
  }
  return {
    label: 'Unverified',
    variant: 'outline',
    description: 'This organization has not completed verification.',
  };
}

export function PublicOrganizationProfileView({ slug }: PublicOrganizationProfileViewProps) {
  const normalizedSlug = slug.trim().toLowerCase();
  const isSlugValid =
    normalizedSlug.length >= 2 &&
    normalizedSlug.length <= 80 &&
    ORGANIZATION_SLUG_REGEX.test(normalizedSlug);

  const [state, setState] = React.useState<ViewState>(
    isSlugValid ? { status: 'loading' } : { status: 'not_found' },
  );

  const fetchOrganization = React.useCallback(async () => {
    if (!isSlugValid) {
      setState({ status: 'not_found' });
      return;
    }

    try {
      const organization = await getPublicOrganizationBySlug(normalizedSlug);
      setState({ status: 'ready', organization });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        setState({ status: 'not_found' });
        return;
      }
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [isSlugValid, normalizedSlug]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void fetchOrganization();
  }, [fetchOrganization]);

  React.useEffect(() => {
    if (!isSlugValid) {
      return;
    }

    let cancelled = false;
    getPublicOrganizationBySlug(normalizedSlug)
      .then((organization) => {
        if (!cancelled) {
          setState({ status: 'ready', organization });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setState({ status: 'not_found' });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [isSlugValid, normalizedSlug]);

  const effectiveState: ViewState = isSlugValid ? state : { status: 'not_found' };

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      {effectiveState.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading organization profile..." />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Skeleton className="h-20 w-20 rounded-md" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-6 w-56" />
                <Skeleton className="h-4 w-40" />
              </div>
            </div>
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {effectiveState.status === 'not_found' ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="Organization not found"
          description="The organization profile you requested does not exist or is unavailable."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild>
                <Link href="/">Return Home</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/competitions">Explore Talent Arena</Link>
              </Button>
            </div>
          }
        />
      ) : null}

      {effectiveState.status === 'error' ? (
        <ErrorState
          title="Unable to load organization"
          message={effectiveState.message}
          onRetry={handleRetry}
        />
      ) : null}

      {effectiveState.status === 'ready' ? (
        <OrganizationProfileCard organization={effectiveState.organization} />
      ) : null}
    </main>
  );
}

function OrganizationProfileCard({ organization }: { organization: PublicOrganization }) {
  const verification = getVerificationDisplay(
    organization.verificationStatus,
    organization.isVerified,
  );
  const formattedVerifiedAt = formatUtcDate(organization.verifiedAt);
  const safeWebsiteUrl =
    organization.websiteUrl && isSafeHttpUrl(organization.websiteUrl)
      ? organization.websiteUrl
      : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              {organization.logoUrl ? (
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-border">
                  <TalentMedia
                    type="image"
                    src={organization.logoUrl}
                    alt={`${organization.name} logo`}
                    aspectRatio="1:1"
                    objectFit="cover"
                    className="h-full w-full border-0"
                  />
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-foreground"
                >
                  <Building2 className="h-8 w-8" />
                </div>
              )}

              <div className="min-w-0 space-y-1.5">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {formatOrganizationType(organization.organizationType)}
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="th-h1 break-words">{organization.name}</h1>
                  <Badge variant={verification.variant} className="gap-1">
                    {organization.isVerified ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : organization.verificationStatus === 'PENDING' ? (
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {verification.label}
                  </Badge>
                </div>
                <CardDescription className="font-mono text-xs">
                  @{organization.slug}
                </CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          <section className="space-y-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              About
            </h2>
            <p className="text-sm leading-relaxed text-foreground">
              {organization.description || 'No public description provided yet.'}
            </p>
          </section>

          <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Verification Status
              </p>
              <p className="text-sm font-medium text-foreground">{verification.description}</p>
              {organization.isVerified && formattedVerifiedAt ? (
                <p className="th-caption">Verified on {formattedVerifiedAt}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Website
              </p>
              {safeWebsiteUrl ? (
                <a
                  href={safeWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 break-all text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{safeWebsiteUrl}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-sm text-muted-foreground">No website listed.</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
