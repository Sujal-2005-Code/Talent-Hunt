'use client';

import * as React from 'react';
import Link from 'next/link';
import { Award, Printer, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  verifyPublicCertificate,
  type PublicCertificateVerificationResponse,
} from '@/lib/certificates-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface PublicCertificateVerificationViewProps {
  code: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: PublicCertificateVerificationResponse };

function formatUtcDate(iso: string): string {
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

export function PublicCertificateVerificationView({
  code,
}: PublicCertificateVerificationViewProps) {
  const normalizedCode = code.trim();
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });
  const effectiveState: ViewState = normalizedCode.length === 0 ? { status: 'not_found' } : state;

  const loadVerification = React.useCallback(async () => {
    if (normalizedCode.length === 0) {
      setState({ status: 'not_found' });
      return;
    }

    try {
      const data = await verifyPublicCertificate(normalizedCode);
      setState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        setState({ status: 'not_found' });
        return;
      }
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [normalizedCode]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void loadVerification();
  }, [loadVerification]);

  React.useEffect(() => {
    if (normalizedCode.length === 0) {
      return;
    }

    let cancelled = false;
    verifyPublicCertificate(normalizedCode)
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
          setState({ status: 'not_found' });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedCode]);

  const handlePrint = React.useCallback(() => {
    window.print();
  }, []);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8 print:max-w-none print:p-0">
      {effectiveState.status === 'loading' ? (
        <Card aria-busy="true">
          <CardHeader>
            <LoadingIndicator showLabel label="Verifying certificate..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-12 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {effectiveState.status === 'not_found' ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
          title="Certificate not found"
          description="No official Talent Hunt certificate matches this verification code. Check the code and try again."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" asChild>
                <Link href="/competitions">Browse Competitions</Link>
              </Button>
              <Button asChild>
                <Link href="/">Return Home</Link>
              </Button>
            </div>
          }
        />
      ) : null}

      {effectiveState.status === 'error' ? (
        <ErrorState
          title="Unable to verify certificate"
          message={effectiveState.message}
          onRetry={handleRetry}
        />
      ) : null}

      {effectiveState.status === 'ready' ? (
        <div className="space-y-6">
          {effectiveState.data.verificationStatus === 'REVOKED' ? (
            <Card className="border-border" role="status" aria-live="polite">
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Certificate Verification
                  </span>
                  <Badge variant="outline" className="gap-1.5">
                    <ShieldX className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoked
                  </Badge>
                </div>
                <CardTitle className="th-h1">This certificate has been revoked</CardTitle>
                <CardDescription>
                  Verification code{' '}
                  <span className="font-mono font-medium text-foreground">
                    {effectiveState.data.verificationCode}
                  </span>{' '}
                  is no longer valid for official recognition.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <dl className="grid gap-4 border-t border-border pt-6 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Verification Status
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-foreground">Revoked</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Verification Code
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                      {effectiveState.data.verificationCode}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Recipient
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-foreground">
                      {effectiveState.data.recipientDisplayName}
                      {effectiveState.data.recipientUsername ? (
                        <span className="ml-2 text-muted-foreground">
                          @{effectiveState.data.recipientUsername}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Competition
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-foreground">
                      {effectiveState.data.competitionTitle}
                    </dd>
                  </div>
                  {effectiveState.data.revokedAt ? (
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Revoked On
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {formatUtcDate(effectiveState.data.revokedAt)}
                      </dd>
                    </div>
                  ) : null}
                  {effectiveState.data.revokedReason ? (
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Revocation Reason
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {effectiveState.data.revokedReason}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                <div className="flex flex-wrap items-center gap-3 print:hidden">
                  <Button variant="outline" asChild>
                    <Link
                      href={`/competitions/${encodeURIComponent(effectiveState.data.competitionSlug)}`}
                    >
                      View Competition
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <ShieldCheck className="h-4 w-4 text-foreground" aria-hidden="true" />
                  <span>Official verification record retrieved</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" asChild>
                    <Link
                      href={`/competitions/${encodeURIComponent(effectiveState.data.competitionSlug)}`}
                    >
                      View Competition
                    </Link>
                  </Button>
                  <Button type="button" onClick={handlePrint} className="gap-2">
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    Print Certificate
                  </Button>
                </div>
              </div>

              <article aria-label="Official Talent Hunt Certificate">
                <Card className="border-2 border-foreground print:border-black print:shadow-none">
                  <CardHeader className="space-y-4 border-b border-border pb-6 text-center">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
                        Talent Hunt · Official Certificate
                      </span>
                      <Badge className="gap-1.5 print:border print:border-black print:bg-transparent print:text-black">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Valid &amp; Issued
                      </Badge>
                    </div>

                    <div className="space-y-2 pt-2">
                      <div className="inline-flex items-center justify-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        <Award className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {effectiveState.data.awardTitle &&
                          effectiveState.data.awardTitle.trim().length > 0
                            ? 'Official Award'
                            : 'Official Recognition'}
                        </span>
                      </div>
                      <CardTitle className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                        {effectiveState.data.awardTitle &&
                        effectiveState.data.awardTitle.trim().length > 0
                          ? effectiveState.data.awardTitle
                          : `Rank #${effectiveState.data.rank} Recognition`}
                      </CardTitle>
                      <CardDescription className="text-sm text-muted-foreground">
                        Official Rank #{effectiveState.data.rank}
                      </CardDescription>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-8 pt-8">
                    <div className="space-y-2 text-center">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Awarded to
                      </p>
                      <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                        {effectiveState.data.recipientDisplayName}
                      </h1>
                      {effectiveState.data.recipientUsername ? (
                        <p className="text-sm text-muted-foreground">
                          @{effectiveState.data.recipientUsername}
                        </p>
                      ) : null}
                      {effectiveState.data.participantType === 'TEAM' &&
                      effectiveState.data.teamName ? (
                        <p className="text-sm font-medium text-foreground">
                          Team: {effectiveState.data.teamName}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1 text-center">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        For achievement in
                      </p>
                      <p className="text-lg font-semibold text-foreground">
                        {effectiveState.data.competitionTitle}
                      </p>
                    </div>

                    <dl className="grid gap-4 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Verification Status
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-foreground">
                          Valid &amp; Issued
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Official Rank / Award
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-foreground">
                          {effectiveState.data.awardTitle &&
                          effectiveState.data.awardTitle.trim().length > 0
                            ? `${effectiveState.data.awardTitle} (Rank #${effectiveState.data.rank})`
                            : `Rank #${effectiveState.data.rank}`}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Issue Date
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-foreground">
                          {formatUtcDate(effectiveState.data.issuedAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Verification Code
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                          {effectiveState.data.verificationCode}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>
              </article>
            </div>
          )}
        </div>
      ) : null}
    </main>
  );
}
