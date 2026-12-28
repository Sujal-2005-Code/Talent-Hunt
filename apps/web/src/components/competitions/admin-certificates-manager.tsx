'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, Award, CheckCircle2, ShieldAlert, ShieldX } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  type AdminCertificateItem,
  type CertificateIssuanceScope,
  issueAdminCompetitionCertificates,
  type IssueCertificatesResponse,
  listAdminCompetitionCertificates,
  type ListAdminCertificatesResponse,
  revokeAdminCompetitionCertificate,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminCertificatesManagerProps {
  competitionId: string;
}

const MAX_REVOKE_REASON_LENGTH = 500;

const SCOPE_OPTIONS: ReadonlyArray<{
  value: CertificateIssuanceScope;
  label: string;
  description: string;
}> = [
  {
    value: 'AWARDED',
    label: 'Awarded entries only (AWARDED)',
    description: 'Issues certificates only for published results that have an award title.',
  },
  {
    value: 'TOP_3',
    label: 'Top 3 & awarded entries (TOP_3)',
    description: 'Issues certificates for ranks 1–3 as well as any awarded entries.',
  },
  {
    value: 'ALL_RANKED',
    label: 'All ranked entries (ALL_RANKED)',
    description: 'Issues certificates for all eligible officially ranked entries.',
  },
];

type LoadState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: ListAdminCertificatesResponse };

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

function AdminCertificatesContent({ competitionId }: AdminCertificatesManagerProps) {
  const [loadState, setLoadState] = React.useState<LoadState>({ status: 'loading' });
  const [selectedScope, setSelectedScope] = React.useState<CertificateIssuanceScope>('TOP_3');
  const [issueConfirmOpen, setIssueConfirmOpen] = React.useState(false);
  const [isIssuing, setIsIssuing] = React.useState(false);
  const [issueSummary, setIssueSummary] = React.useState<IssueCertificatesResponse | null>(null);

  const [revokeTarget, setRevokeTarget] = React.useState<AdminCertificateItem | null>(null);
  const [revokeReason, setRevokeReason] = React.useState('');
  const [revokeValidationError, setRevokeValidationError] = React.useState<string | null>(null);
  const [isRevoking, setIsRevoking] = React.useState(false);

  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);

  const fetchCertificates = React.useCallback(async (): Promise<void> => {
    try {
      const data = await listAdminCompetitionCertificates(competitionId);
      setLoadState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        setLoadState({ status: 'not_found' });
        return;
      }
      if (error instanceof ApiError && error.statusCode === 403) {
        setLoadState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
      setLoadState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [competitionId]);

  const handleRetry = React.useCallback(() => {
    setActionError(null);
    setLoadState({ status: 'loading' });
    void fetchCertificates();
  }, [fetchCertificates]);

  React.useEffect(() => {
    let cancelled = false;
    listAdminCompetitionCertificates(competitionId)
      .then((data) => {
        if (!cancelled) {
          setLoadState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 404) {
          setLoadState({ status: 'not_found' });
          return;
        }
        if (error instanceof ApiError && error.statusCode === 403) {
          setLoadState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setLoadState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [competitionId]);

  const handleConfirmIssue = async () => {
    if (isIssuing) {
      return;
    }
    setIsIssuing(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const result = await issueAdminCompetitionCertificates(competitionId, selectedScope);
      setIssueConfirmOpen(false);
      setIssueSummary(result);
      setLoadState((prev) =>
        prev.status === 'ready'
          ? {
              status: 'ready',
              data: {
                ...prev.data,
                certificates: result.certificates,
              },
            }
          : prev,
      );
      await fetchCertificates();
    } catch (error) {
      setIssueConfirmOpen(false);
      setIssueSummary(null);
      setActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await fetchCertificates();
      }
    } finally {
      setIsIssuing(false);
    }
  };

  const openRevokeDialog = (certificate: AdminCertificateItem) => {
    if (certificate.status !== 'ISSUED') {
      return;
    }
    setRevokeTarget(certificate);
    setRevokeReason('');
    setRevokeValidationError(null);
    setActionError(null);
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || isRevoking) {
      return;
    }
    const trimmed = revokeReason.trim();
    if (trimmed.length === 0) {
      setRevokeValidationError('A revocation reason is required.');
      return;
    }
    if (trimmed.length > MAX_REVOKE_REASON_LENGTH) {
      setRevokeValidationError(
        `Revocation reason must not exceed ${MAX_REVOKE_REASON_LENGTH} characters.`,
      );
      return;
    }

    setIsRevoking(true);
    setRevokeValidationError(null);
    setActionError(null);
    setActionNotice(null);
    try {
      const result = await revokeAdminCompetitionCertificate(
        competitionId,
        revokeTarget.id,
        trimmed,
      );
      setRevokeTarget(null);
      setRevokeReason('');
      setActionNotice(
        `Revoked certificate ${result.certificate.verificationCode} for ${result.certificate.recipientFullName}.`,
      );
      await fetchCertificates();
    } catch (error) {
      setActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        setRevokeTarget(null);
        await fetchCertificates();
      }
    } finally {
      setIsRevoking(false);
    }
  };

  if (loadState.status === 'loading') {
    return (
      <Card aria-busy="true">
        <CardHeader>
          <LoadingIndicator showLabel label="Loading certificates..." />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (loadState.status === 'not_found') {
    return (
      <EmptyState
        icon={<Award className="h-5 w-5" aria-hidden="true" />}
        title="Competition not found"
        description="The requested competition could not be found."
        action={
          <Button variant="outline" asChild>
            <Link href="/admin/competitions">Back to Admin Competitions</Link>
          </Button>
        }
      />
    );
  }

  if (loadState.status === 'forbidden') {
    return <ErrorState title="Access restricted" message={loadState.message} />;
  }

  if (loadState.status === 'error') {
    return (
      <ErrorState
        title="Unable to load certificates"
        message={loadState.message}
        onRetry={handleRetry}
      />
    );
  }

  const { competitionTitle, competitionStatus, certificates } = loadState.data;
  const canIssue = competitionStatus === 'COMPLETED';
  const selectedScopeMeta =
    SCOPE_OPTIONS.find((option) => option.value === selectedScope) ?? SCOPE_OPTIONS[1];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Admin Certificates
            </span>
            <Badge variant="outline">{competitionStatus}</Badge>
          </div>
          <h1 className="th-h1">{competitionTitle}</h1>
          <p className="text-sm text-muted-foreground">
            Issue official digital certificates from published results and manage revocations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/competitions/${encodeURIComponent(competitionId)}/results`}>
              Results
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/competitions">All Competitions</Link>
          </Button>
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2 border border-foreground bg-background p-3 text-sm text-foreground"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {actionNotice ? (
        <div
          role="status"
          className="flex items-start gap-2 border border-border bg-muted/40 p-3 text-sm text-foreground"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
        </div>
      ) : null}

      {issueSummary ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 border border-border bg-muted/40 p-3 text-sm text-foreground"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Issuance complete ({issueSummary.scope}): {issueSummary.issuedCount} issued,{' '}
              {issueSummary.alreadyIssuedCount} already issued, {issueSummary.skippedCount} skipped.
            </span>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Issue Certificates</CardTitle>
          <CardDescription>
            Certificates are generated with immutable snapshots from officially published results.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!canIssue ? (
            <div className="flex items-start gap-2 border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
              <span>
                Certificates can only be issued for COMPLETED competitions (current status:{' '}
                {competitionStatus}).
              </span>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="certificate-issuance-scope"
                className="block text-sm font-medium text-foreground"
              >
                Recipient Scope
              </label>
              <select
                id="certificate-issuance-scope"
                value={selectedScope}
                disabled={!canIssue || isIssuing}
                onChange={(event) =>
                  setSelectedScope(event.target.value as CertificateIssuanceScope)
                }
                className="flex h-9 w-full border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {SCOPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {selectedScopeMeta?.description ?? ''}
              </p>
            </div>
            <Button
              type="button"
              disabled={!canIssue || isIssuing}
              onClick={() => {
                setActionError(null);
                setIssueConfirmOpen(true);
              }}
            >
              {isIssuing ? 'Issuing...' : 'Issue Certificates'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <section aria-label="Issued Certificates" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="th-h2">Certificates ({certificates.length})</h2>
        </div>

        {certificates.length === 0 ? (
          <EmptyState
            icon={<Award className="h-5 w-5" aria-hidden="true" />}
            title="No certificates issued yet"
            description="Select a recipient scope above to issue certificates once results are published."
          />
        ) : (
          <div className="space-y-3">
            {certificates.map((cert) => (
              <Card key={cert.id}>
                <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {cert.recipientFullName}
                      </span>
                      {cert.recipientUsername ? (
                        <span className="text-xs text-muted-foreground">
                          @{cert.recipientUsername}
                        </span>
                      ) : null}
                      <Badge variant={cert.status === 'ISSUED' ? 'default' : 'outline'}>
                        {cert.status}
                      </Badge>
                      <Badge variant="outline">{cert.participantType}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span>
                        {cert.awardTitle
                          ? `${cert.awardTitle} · Rank #${cert.rank}`
                          : `Rank #${cert.rank}`}
                      </span>
                      {cert.teamName ? <span>Team: {cert.teamName}</span> : null}
                      <span>Issued: {formatUtcDate(cert.issuedAt)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>
                        Code:{' '}
                        <span className="font-mono font-medium text-foreground">
                          {cert.verificationCode}
                        </span>
                      </span>
                      <Link
                        href={`/certificates/${encodeURIComponent(cert.verificationCode)}`}
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        Public Verification
                      </Link>
                    </div>

                    {cert.status === 'REVOKED' ? (
                      <div className="border-l-2 border-foreground pl-3 text-xs text-muted-foreground">
                        <p className="font-medium text-foreground">
                          Revoked {cert.revokedAt ? `on ${formatUtcDate(cert.revokedAt)}` : ''}
                        </p>
                        {cert.revokedReason ? <p>Reason: {cert.revokedReason}</p> : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {cert.status === 'ISSUED' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isRevoking}
                        onClick={() => openRevokeDialog(cert)}
                        className="gap-1.5"
                      >
                        <ShieldX className="h-3.5 w-3.5" aria-hidden="true" />
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Dialog open={issueConfirmOpen} onOpenChange={setIssueConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Certificate Issuance</DialogTitle>
            <DialogDescription>
              Issue certificates for{' '}
              <span className="font-medium text-foreground">{competitionTitle}</span> using scope{' '}
              <span className="font-mono font-medium text-foreground">{selectedScope}</span>?
              Already-issued and ineligible entries will be skipped.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isIssuing}
              onClick={() => setIssueConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isIssuing} onClick={() => void handleConfirmIssue()}>
              {isIssuing ? 'Issuing...' : 'Confirm Issuance'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={revokeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isRevoking) {
            setRevokeTarget(null);
            setRevokeValidationError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke Certificate</DialogTitle>
            <DialogDescription>
              Revoke certificate{' '}
              <span className="font-mono font-medium text-foreground">
                {revokeTarget?.verificationCode}
              </span>{' '}
              for{' '}
              <span className="font-medium text-foreground">{revokeTarget?.recipientFullName}</span>
              ? Revoked certificates fail public verification and cannot be downloaded as PDFs.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <label
              htmlFor="certificate-revoke-reason"
              className="block text-sm font-medium text-foreground"
            >
              Revocation Reason
            </label>
            <Textarea
              id="certificate-revoke-reason"
              value={revokeReason}
              onChange={(event) => {
                setRevokeReason(event.target.value);
                if (revokeValidationError) {
                  setRevokeValidationError(null);
                }
              }}
              maxLength={MAX_REVOKE_REASON_LENGTH}
              placeholder="Explain why this certificate is being revoked (1–500 characters)..."
              disabled={isRevoking}
            />
            {revokeValidationError ? (
              <p role="alert" className="text-xs text-foreground">
                {revokeValidationError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isRevoking}
              onClick={() => {
                setRevokeTarget(null);
                setRevokeValidationError(null);
              }}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isRevoking} onClick={() => void handleConfirmRevoke()}>
              {isRevoking ? 'Revoking...' : 'Confirm Revocation'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminCertificatesManager({ competitionId }: AdminCertificatesManagerProps) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'competition:manage']}
      >
        <AdminCertificatesContent competitionId={competitionId} />
      </RoleGuard>
    </main>
  );
}
