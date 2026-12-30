'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { TalentMedia } from '@/components/media/talent-media';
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
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  type AdminOrganizationDetailResponse,
  approveAdminOrganizationVerification,
  getAdminOrganizationDetail,
  rejectAdminOrganizationVerification,
} from '@/lib/organizations-admin-api';
import {
  formatOrganizationType,
  type OrganizationVerificationStatus,
} from '@/lib/organizations-api';

export interface AdminOrganizationReviewDetailViewProps {
  organizationId: string;
}

type DetailLoadState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: AdminOrganizationDetailResponse };

const MAX_NOTE_LENGTH = 500;
const MAX_REASON_LENGTH = 500;

const STATUS_BADGE_META: Record<
  OrganizationVerificationStatus,
  { label: string; variant: 'default' | 'secondary' | 'outline' }
> = {
  PENDING: { label: 'PENDING', variant: 'secondary' },
  VERIFIED: { label: 'VERIFIED', variant: 'default' },
  REJECTED: { label: 'REJECTED', variant: 'outline' },
  UNVERIFIED: { label: 'UNVERIFIED', variant: 'outline' },
};

function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (!value) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatUtcTimestamp(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function AdminOrganizationReviewDetailContent({
  organizationId,
}: AdminOrganizationReviewDetailViewProps) {
  const [state, setState] = React.useState<DetailLoadState>({ status: 'loading' });
  const [approvalNote, setApprovalNote] = React.useState('');
  const [rejectionReason, setRejectionReason] = React.useState('');
  const [confirmAction, setConfirmAction] = React.useState<'approve' | 'reject' | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);

  const loadDetail = React.useCallback(async () => {
    try {
      const data = await getAdminOrganizationDetail(organizationId);
      setState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        setState({ status: 'not_found' });
        return;
      }
      if (error instanceof ApiError && error.statusCode === 403) {
        setState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [organizationId]);

  React.useEffect(() => {
    let cancelled = false;
    getAdminOrganizationDetail(organizationId)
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
        if (error instanceof ApiError && error.statusCode === 403) {
          setState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  const handleRetry = () => {
    setState({ status: 'loading' });
    void loadDetail();
  };

  const handleOpenApproveConfirm = () => {
    if (isSubmitting) {
      return;
    }
    const trimmedNote = approvalNote.trim();
    if (trimmedNote.length > MAX_NOTE_LENGTH) {
      setActionError(`Review note must not exceed ${MAX_NOTE_LENGTH} characters.`);
      return;
    }
    setActionError(null);
    setActionNotice(null);
    setConfirmAction('approve');
  };

  const handleOpenRejectConfirm = () => {
    if (isSubmitting) {
      return;
    }
    const trimmedReason = rejectionReason.trim();
    if (trimmedReason.length < 1 || trimmedReason.length > MAX_REASON_LENGTH) {
      setActionError(`Rejection reason must be between 1 and ${MAX_REASON_LENGTH} characters.`);
      return;
    }
    setActionError(null);
    setActionNotice(null);
    setConfirmAction('reject');
  };

  const handleConfirmAction = async () => {
    if (!confirmAction || isSubmitting) {
      return;
    }

    setActionError(null);
    setActionNotice(null);
    setIsSubmitting(true);

    try {
      if (confirmAction === 'approve') {
        const trimmedNote = approvalNote.trim();
        const updated = await approveAdminOrganizationVerification(
          organizationId,
          trimmedNote ? { note: trimmedNote } : {},
        );
        setState({ status: 'ready', data: updated });
        setApprovalNote('');
        setConfirmAction(null);
        setActionNotice('Organization verification approved.');
      } else {
        const trimmedReason = rejectionReason.trim();
        const updated = await rejectAdminOrganizationVerification(organizationId, {
          reason: trimmedReason,
        });
        setState({ status: 'ready', data: updated });
        setRejectionReason('');
        setConfirmAction(null);
        setActionNotice('Organization verification rejected.');
      }
    } catch (error) {
      setConfirmAction(null);
      setActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await loadDetail();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Button variant="outline" size="sm" asChild>
          <Link href="/admin/organizations">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Verification Queue
          </Link>
        </Button>
      </div>

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading organization verification details..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {state.status === 'not_found' ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="Organization not found"
          description="The requested organization could not be found."
        />
      ) : null}

      {state.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={state.message} />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Unable to load organization details"
          message={state.message}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === 'ready' ? (
        <>
          <Card>
            <CardHeader className="space-y-4">
              <div className="flex items-start gap-4">
                {state.data.organization.logoUrl ? (
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-border">
                    <TalentMedia
                      type="image"
                      src={state.data.organization.logoUrl}
                      alt={`${state.data.organization.name} logo`}
                      aspectRatio="1:1"
                      objectFit="cover"
                      className="h-full w-full border-0"
                    />
                  </div>
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-foreground"
                  >
                    <Building2 className="h-7 w-7" />
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {formatOrganizationType(state.data.organization.organizationType)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="th-h1 break-words">
                      {state.data.organization.name}
                    </CardTitle>
                    <Badge
                      variant={
                        STATUS_BADGE_META[state.data.organization.verificationStatus].variant
                      }
                    >
                      {STATUS_BADGE_META[state.data.organization.verificationStatus].label}
                    </Badge>
                  </div>
                  <CardDescription>
                    Slug:{' '}
                    <span className="font-mono text-foreground">
                      {state.data.organization.slug}
                    </span>{' '}
                    · Owner: {state.data.organization.ownerFullName}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Organization Description
                </p>
                <p className="text-sm text-foreground">
                  {state.data.organization.description || 'No description provided.'}
                </p>
              </div>

              <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Website
                  </p>
                  {isSafeHttpUrl(state.data.organization.websiteUrl) ? (
                    <a
                      href={state.data.organization.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 break-all text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                    >
                      <span>{state.data.organization.websiteUrl}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <p className="text-sm text-muted-foreground">No valid website listed.</p>
                  )}
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Submitted At
                  </p>
                  <p className="text-sm text-foreground">
                    {formatUtcTimestamp(state.data.organization.verificationSubmittedAt)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-1">
              <CardTitle className="th-h3">Verification Submission</CardTitle>
              <CardDescription>
                Review the official contact email, supporting evidence link, and summary.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Official Contact Email
                  </p>
                  <p className="text-sm text-foreground">
                    {state.data.organization.verificationContactEmail || '—'}
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Supporting Evidence URL
                  </p>
                  {state.data.organization.verificationEvidenceUrl ? (
                    isSafeHttpUrl(state.data.organization.verificationEvidenceUrl) ? (
                      <a
                        href={state.data.organization.verificationEvidenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 break-all text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                      >
                        <span>{state.data.organization.verificationEvidenceUrl}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Unsupported evidence URL scheme blocked.</span>
                      </div>
                    )
                  ) : (
                    <p className="text-sm text-muted-foreground">—</p>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Verification Summary
                </p>
                <p className="text-sm text-foreground">
                  {state.data.organization.verificationSummary || '—'}
                </p>
              </div>

              {state.data.organization.verificationStatus === 'VERIFIED' ? (
                <div className="flex items-center gap-2 rounded-md border border-border bg-muted/20 px-3.5 py-2.5 text-sm text-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Verified on {formatUtcTimestamp(state.data.organization.verifiedAt)}.</span>
                </div>
              ) : null}

              {state.data.organization.verificationStatus === 'REJECTED' &&
              state.data.organization.rejectionReason ? (
                <div className="flex items-start gap-2 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-medium">Rejection Reason:</strong>{' '}
                    {state.data.organization.rejectionReason}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-1">
              <CardTitle className="th-h3">Verification Decision</CardTitle>
              <CardDescription>
                Only organizations in PENDING status can be approved or rejected.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {actionNotice ? (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{actionNotice}</span>
                </div>
              ) : null}

              {actionError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{actionError}</span>
                </div>
              ) : null}

              {state.data.organization.verificationStatus === 'PENDING' ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="space-y-3 rounded-md border border-border p-4">
                    <h4 className="text-sm font-medium text-foreground">Approve Verification</h4>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="admin-approve-note"
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Review Note (optional, max 500 characters)
                      </label>
                      <Textarea
                        id="admin-approve-note"
                        value={approvalNote}
                        onChange={(event) => setApprovalNote(event.target.value)}
                        placeholder="Optional internal approval note."
                        maxLength={MAX_NOTE_LENGTH}
                        rows={3}
                        disabled={isSubmitting}
                      />
                    </div>
                    <Button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleOpenApproveConfirm}
                    >
                      Approve Verification
                    </Button>
                  </div>

                  <div className="space-y-3 rounded-md border border-border p-4">
                    <h4 className="text-sm font-medium text-foreground">Reject Verification</h4>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="admin-reject-reason"
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Rejection Reason (required, 1–500 characters)
                      </label>
                      <Textarea
                        id="admin-reject-reason"
                        value={rejectionReason}
                        onChange={(event) => setRejectionReason(event.target.value)}
                        placeholder="Explain why verification was rejected so the organization can address it."
                        maxLength={MAX_REASON_LENGTH}
                        rows={3}
                        disabled={isSubmitting}
                        required
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSubmitting}
                      onClick={handleOpenRejectConfirm}
                    >
                      Reject Verification
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="rounded-md border border-border bg-muted/20 px-3.5 py-2.5 text-sm text-muted-foreground">
                  Review actions are disabled because this organization is currently{' '}
                  <strong className="text-foreground">
                    {state.data.organization.verificationStatus}
                  </strong>
                  .
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-1">
              <CardTitle className="th-h3">Verification Audit Trail</CardTitle>
              <CardDescription>Immutable chronological log of review actions.</CardDescription>
            </CardHeader>
            <CardContent>
              {state.data.audits.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit entries recorded yet.</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {state.data.audits.map((audit) => (
                    <li key={audit.id} className="space-y-1 px-4 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{audit.action}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {audit.previousStatus} → {audit.newStatus}
                          </span>
                        </div>
                        <span className="th-caption">{formatUtcTimestamp(audit.createdAt)}</span>
                      </div>
                      <p className="th-caption">Actor: {audit.actorFullName}</p>
                      {audit.reason ? (
                        <p className="text-sm text-foreground">{audit.reason}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      <Dialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) {
            setConfirmAction(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmAction === 'approve'
                ? 'Confirm Organization Approval'
                : 'Confirm Organization Rejection'}
            </DialogTitle>
            <DialogDescription>
              {confirmAction === 'approve'
                ? 'Approve this organization as VERIFIED? This action will be recorded in the immutable verification audit log.'
                : 'Reject this verification request with the entered reason? The organization will be able to update and resubmit.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAction(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleConfirmAction()}
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Submitting...'
                : confirmAction === 'approve'
                  ? 'Confirm Approve'
                  : 'Confirm Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminOrganizationReviewDetailView(props: AdminOrganizationReviewDetailViewProps) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <RoleGuard
        roles={['ADMIN', 'SUPER_ADMIN']}
        permissions={['admin:access', 'organization:verify']}
      >
        <AdminOrganizationReviewDetailContent {...props} />
      </RoleGuard>
    </main>
  );
}
