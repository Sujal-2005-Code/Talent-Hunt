'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, Award, CheckCircle2, Download, ExternalLink, ShieldX } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import {
  downloadMyCertificatePdf,
  listMyCertificates,
  type ListMyCertificatesResponse,
  type RecipientCertificateItem,
} from '@/lib/certificates-api';
import { getErrorMessage } from '@/lib/errors';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: ListMyCertificatesResponse };

function formatUtcDate(iso: string): string {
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

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(objectUrl);
}

function MyCertificatesContent() {
  const [state, setState] = React.useState<LoadState>({ status: 'loading' });
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [downloadError, setDownloadError] = React.useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = React.useState<string | null>(null);

  const fetchCertificates = React.useCallback(async () => {
    try {
      const data = await listMyCertificates();
      setState({ status: 'ready', data });
    } catch (error) {
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    listMyCertificates()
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
  }, []);

  const handleRetry = React.useCallback(() => {
    setDownloadError(null);
    setState({ status: 'loading' });
    void fetchCertificates();
  }, [fetchCertificates]);

  const handleDownloadPdf = React.useCallback(
    async (cert: RecipientCertificateItem) => {
      if (cert.status === 'REVOKED' || downloadingId !== null) {
        return;
      }

      setDownloadingId(cert.id);
      setDownloadError(null);
      setDownloadNotice(null);

      try {
        const result = await downloadMyCertificatePdf(cert.id, cert.verificationCode);
        triggerBrowserDownload(result.blob, result.filename);
        setDownloadNotice(`Downloaded ${result.filename}.`);
      } catch (error) {
        setDownloadError(getErrorMessage(error));
      } finally {
        setDownloadingId(null);
      }
    },
    [downloadingId],
  );

  const certificates = state.status === 'ready' ? state.data.certificates : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link href="/competitions">Browse competitions</Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href="/competitions/registrations">My Registrations</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Talent Arena
          </span>
          <CardTitle className="th-h1">My Certificates</CardTitle>
          <CardDescription>
            View your official competition certificates, download PDFs, and share public
            verification links.
          </CardDescription>
        </CardHeader>
      </Card>

      {downloadNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{downloadNotice}</span>
        </div>
      ) : null}

      {downloadError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-foreground bg-background px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{downloadError}</span>
        </div>
      ) : null}

      {state.status === 'loading' ? (
        <Card aria-busy="true">
          <CardHeader>
            <LoadingIndicator showLabel label="Loading your certificates..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load certificates"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' && certificates.length === 0 ? (
        <EmptyState
          icon={<Award className="h-5 w-5" aria-hidden="true" />}
          title="No certificates yet"
          description="Official digital certificates will appear here once competition results are published and issued."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" asChild>
                <Link href="/competitions/registrations">My Registrations</Link>
              </Button>
              <Button asChild>
                <Link href="/competitions">Browse Competitions</Link>
              </Button>
            </div>
          }
        />
      ) : null}

      {state.status === 'ready' && certificates.length > 0 ? (
        <div className="space-y-3">
          {certificates.map((cert) => {
            const isDownloading = downloadingId === cert.id;
            const isRevoked = cert.status === 'REVOKED';

            return (
              <Card key={cert.id}>
                <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-foreground">
                        {cert.competitionTitle}
                      </span>
                      <Badge variant={isRevoked ? 'outline' : 'default'}>{cert.status}</Badge>
                      <Badge variant="outline">{cert.participantType}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span>
                        {cert.awardTitle
                          ? `${cert.awardTitle} · Rank #${cert.rank}`
                          : `Rank #${cert.rank} Recognition`}
                      </span>
                      {cert.teamName ? <span>Team: {cert.teamName}</span> : null}
                      <span>Issued: {formatUtcDate(cert.issuedAt)}</span>
                    </div>

                    <div className="text-xs text-muted-foreground">
                      Verification Code:{' '}
                      <span className="font-mono font-medium text-foreground">
                        {cert.verificationCode}
                      </span>
                    </div>

                    {isRevoked ? (
                      <div className="flex items-start gap-2 border-l-2 border-foreground pl-3 text-xs text-muted-foreground">
                        <ShieldX
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground"
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground">
                            Revoked certificates cannot be downloaded.
                          </p>
                          {cert.revokedAt ? (
                            <p>Revoked on {formatUtcDate(cert.revokedAt)}</p>
                          ) : null}
                          {cert.revokedReason ? <p>Reason: {cert.revokedReason}</p> : null}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" asChild className="gap-1.5">
                      <Link href={`/certificates/${encodeURIComponent(cert.verificationCode)}`}>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Verify Publicly
                      </Link>
                    </Button>
                    {!isRevoked ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={downloadingId !== null}
                        onClick={() => void handleDownloadPdf(cert)}
                        className="gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {isDownloading ? 'Downloading PDF...' : 'Download PDF'}
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function MyCertificatesView() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard roles={['TALENT', 'JUDGE', 'RECRUITER', 'ADMIN', 'SUPER_ADMIN']}>
        <MyCertificatesContent />
      </RoleGuard>
    </main>
  );
}
