'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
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
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  addOrganizationMember,
  type AssignableOrganizationMemberRole,
  createOrganization,
  formatOrganizationType,
  listMyOrganizations,
  listOrganizationMembers,
  MEDIA_ID_REGEX,
  type MyOrganization,
  ORGANIZATION_SLUG_REGEX,
  ORGANIZATION_TYPE_OPTIONS,
  type OrganizationMemberRole,
  type OrganizationMemberSummary,
  type OrganizationType,
  type OrganizationVerificationStatus,
  removeOrganizationMember,
  submitOrganizationVerification,
  updateOrganization,
  USER_ID_REGEX,
} from '@/lib/organizations-api';

type OrgsLoadState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; organizations: MyOrganization[] };

type MembersLoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; members: OrganizationMemberSummary[] };

const VERIFICATION_STATUS_META: Record<
  OrganizationVerificationStatus,
  { label: string; variant: 'default' | 'secondary' | 'outline' }
> = {
  UNVERIFIED: { label: 'Unverified', variant: 'outline' },
  PENDING: { label: 'Pending Review', variant: 'secondary' },
  VERIFIED: { label: 'Verified', variant: 'default' },
  REJECTED: { label: 'Rejected', variant: 'outline' },
};

const MEMBER_ROLE_LABELS: Record<OrganizationMemberRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
};

function formatUtcTimestamp(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function slugifyOrganizationName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

interface OrganizationCreateFormProps {
  onCreated: (organization: MyOrganization) => void;
  onCancel?: () => void;
}

function OrganizationCreateForm({ onCreated, onCancel }: OrganizationCreateFormProps) {
  const [name, setName] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [organizationType, setOrganizationType] =
    React.useState<OrganizationType>('STUDIO_OR_AGENCY');
  const [description, setDescription] = React.useState('');
  const [websiteUrl, setWebsiteUrl] = React.useState('');
  const [logoMediaId, setLogoMediaId] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!slugTouched) {
      setSlug(slugifyOrganizationName(nextName));
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const normalizedName = name.trim().replace(/\s+/g, ' ');
    const normalizedSlug = slug.trim().toLowerCase();
    const trimmedDescription = description.trim();
    const trimmedWebsiteUrl = websiteUrl.trim();
    const trimmedLogoMediaId = logoMediaId.trim();

    if (normalizedName.length < 2 || normalizedName.length > 120) {
      setFormError('Organization name must be between 2 and 120 characters.');
      return;
    }
    if (
      normalizedSlug.length < 2 ||
      normalizedSlug.length > 80 ||
      !ORGANIZATION_SLUG_REGEX.test(normalizedSlug)
    ) {
      setFormError(
        'Organization slug must be 2–80 characters of lowercase letters, numbers, and single hyphens.',
      );
      return;
    }
    if (trimmedDescription.length > 1000) {
      setFormError('Description must not exceed 1000 characters.');
      return;
    }
    if (
      trimmedWebsiteUrl.length > 0 &&
      (!isSafeHttpUrl(trimmedWebsiteUrl) || trimmedWebsiteUrl.length > 300)
    ) {
      setFormError('Website URL must be a valid http or https URL (max 300 characters).');
      return;
    }
    if (trimmedLogoMediaId.length > 0 && !MEDIA_ID_REGEX.test(trimmedLogoMediaId)) {
      setFormError('Logo media ID must be 8–64 letters, numbers, hyphens, or underscores.');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    try {
      const result = await createOrganization({
        name: normalizedName,
        slug: normalizedSlug,
        organizationType,
        ...(trimmedDescription ? { description: trimmedDescription } : {}),
        ...(trimmedWebsiteUrl ? { websiteUrl: trimmedWebsiteUrl } : {}),
        ...(trimmedLogoMediaId ? { logoMediaId: trimmedLogoMediaId } : {}),
      });
      onCreated(result.organization);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="th-h3">Create Organization</CardTitle>
        <CardDescription>
          Register your studio, agency, company, or institution to manage team access and
          verification.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="create-org-name" className="text-sm font-medium text-foreground">
                Organization Name
              </label>
              <Input
                id="create-org-name"
                value={name}
                onChange={(event) => handleNameChange(event.target.value)}
                placeholder="e.g. Prism Acoustic Studio"
                maxLength={120}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="create-org-slug" className="text-sm font-medium text-foreground">
                Organization Slug
              </label>
              <Input
                id="create-org-slug"
                value={slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(event.target.value);
                }}
                placeholder="e.g. prism-acoustic"
                maxLength={80}
                disabled={isSubmitting}
                required
              />
              <p className="th-caption">Lowercase letters, numbers, and single hyphens only.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="create-org-type" className="text-sm font-medium text-foreground">
                Organization Type
              </label>
              <select
                id="create-org-type"
                value={organizationType}
                onChange={(event) => setOrganizationType(event.target.value as OrganizationType)}
                disabled={isSubmitting}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60"
              >
                {ORGANIZATION_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="create-org-website" className="text-sm font-medium text-foreground">
                Website URL (optional)
              </label>
              <Input
                id="create-org-website"
                type="url"
                value={websiteUrl}
                onChange={(event) => setWebsiteUrl(event.target.value)}
                placeholder="https://example.org"
                maxLength={300}
                disabled={isSubmitting}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-org-description" className="text-sm font-medium text-foreground">
              Description (optional)
            </label>
            <Textarea
              id="create-org-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Summarize your organization and talent focus."
              maxLength={1000}
              rows={3}
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-org-logo-id" className="text-sm font-medium text-foreground">
              Logo Media ID (optional)
            </label>
            <Input
              id="create-org-logo-id"
              value={logoMediaId}
              onChange={(event) => setLogoMediaId(event.target.value)}
              placeholder="Ready image MediaAsset ID"
              maxLength={64}
              disabled={isSubmitting}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating Organization...' : 'Create Organization'}
            </Button>
            {onCancel ? (
              <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function RecruiterDashboardContent() {
  const [orgsState, setOrgsState] = React.useState<OrgsLoadState>({ status: 'loading' });
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = React.useState(false);
  const [dashboardNotice, setDashboardNotice] = React.useState<string | null>(null);

  // Edit organization state
  const [isEditingOrg, setIsEditingOrg] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const [editType, setEditType] = React.useState<OrganizationType>('STUDIO_OR_AGENCY');
  const [editDescription, setEditDescription] = React.useState('');
  const [editWebsiteUrl, setEditWebsiteUrl] = React.useState('');
  const [editLogoMediaId, setEditLogoMediaId] = React.useState('');
  const [isSavingOrg, setIsSavingOrg] = React.useState(false);
  const [editOrgError, setEditOrgError] = React.useState<string | null>(null);

  // Members state
  const [membersState, setMembersState] = React.useState<MembersLoadState>({ status: 'idle' });
  const [identifierMode, setIdentifierMode] = React.useState<'email' | 'userId'>('email');
  const [memberIdentifier, setMemberIdentifier] = React.useState('');
  const [memberRole, setMemberRole] = React.useState<AssignableOrganizationMemberRole>('MEMBER');
  const [isAddingMember, setIsAddingMember] = React.useState(false);
  const [memberActionError, setMemberActionError] = React.useState<string | null>(null);
  const [memberActionNotice, setMemberActionNotice] = React.useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = React.useState<OrganizationMemberSummary | null>(
    null,
  );
  const [isRemovingMember, setIsRemovingMember] = React.useState(false);

  // Verification submission state
  const [contactEmail, setContactEmail] = React.useState('');
  const [evidenceUrl, setEvidenceUrl] = React.useState('');
  const [verificationSummary, setVerificationSummary] = React.useState('');
  const [isSubmittingVerification, setIsSubmittingVerification] = React.useState(false);
  const [verificationError, setVerificationError] = React.useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = React.useState<string | null>(null);

  const fetchOrganizations = React.useCallback(async () => {
    try {
      const data = await listMyOrganizations();
      setOrgsState({ status: 'ready', organizations: data.organizations });
      setSelectedOrgId((prev) => {
        if (prev && data.organizations.some((org) => org.id === prev)) {
          return prev;
        }
        return data.organizations[0]?.id ?? null;
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 403) {
        setOrgsState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
      setOrgsState({ status: 'error', message: getErrorMessage(error) });
    }
  }, []);

  const handleRetryOrganizations = React.useCallback(() => {
    setOrgsState({ status: 'loading' });
    void fetchOrganizations();
  }, [fetchOrganizations]);

  React.useEffect(() => {
    let cancelled = false;
    listMyOrganizations()
      .then((data) => {
        if (cancelled) {
          return;
        }
        setOrgsState({ status: 'ready', organizations: data.organizations });
        setSelectedOrgId((prev) => {
          if (prev && data.organizations.some((org) => org.id === prev)) {
            return prev;
          }
          return data.organizations[0]?.id ?? null;
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 403) {
          setOrgsState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setOrgsState({ status: 'error', message: getErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const organizations = React.useMemo(
    () => (orgsState.status === 'ready' ? orgsState.organizations : []),
    [orgsState],
  );
  const selectedOrg = React.useMemo(
    () => organizations.find((org) => org.id === selectedOrgId) ?? organizations[0] ?? null,
    [organizations, selectedOrgId],
  );

  const loadMembers = React.useCallback(async (organizationId: string) => {
    setMembersState({ status: 'loading' });
    try {
      const data = await listOrganizationMembers(organizationId);
      setMembersState({ status: 'ready', members: data.members });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 403) {
        setMembersState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
      setMembersState({ status: 'error', message: getErrorMessage(error) });
    }
  }, []);

  React.useEffect(() => {
    const orgId = selectedOrg?.id;
    if (!orgId) {
      return;
    }

    let cancelled = false;
    listOrganizationMembers(orgId)
      .then((data) => {
        if (!cancelled) {
          setMembersState({ status: 'ready', members: data.members });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 403) {
          setMembersState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setMembersState({ status: 'error', message: getErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrg?.id]);

  const updateOrganizationInList = React.useCallback((updatedOrg: MyOrganization) => {
    setOrgsState((prev) => {
      if (prev.status !== 'ready') {
        return prev;
      }
      const exists = prev.organizations.some((item) => item.id === updatedOrg.id);
      const nextList = exists
        ? prev.organizations.map((item) => (item.id === updatedOrg.id ? updatedOrg : item))
        : [...prev.organizations, updatedOrg];
      return { status: 'ready', organizations: nextList };
    });
  }, []);

  const resetSelectedOrgUI = React.useCallback(() => {
    setIsEditingOrg(false);
    setEditOrgError(null);
    setMemberIdentifier('');
    setMemberRole('MEMBER');
    setMemberToRemove(null);
    setMemberActionError(null);
    setMemberActionNotice(null);
    setContactEmail('');
    setEvidenceUrl('');
    setVerificationSummary('');
    setVerificationError(null);
    setVerificationNotice(null);
    setMembersState({ status: 'loading' });
  }, []);

  const handleOrganizationCreated = (created: MyOrganization) => {
    updateOrganizationInList(created);
    resetSelectedOrgUI();
    setSelectedOrgId(created.id);
    setShowCreateForm(false);
    setDashboardNotice(`Organization "${created.name}" created.`);
  };

  const openEditForm = (org: MyOrganization) => {
    setEditName(org.name);
    setEditType(org.organizationType);
    setEditDescription(org.description ?? '');
    setEditWebsiteUrl(org.websiteUrl ?? '');
    setEditLogoMediaId(org.logoMediaId ?? '');
    setEditOrgError(null);
    setDashboardNotice(null);
    setIsEditingOrg(true);
  };

  const handleSaveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedOrg || isSavingOrg) {
      return;
    }

    const normalizedName = editName.trim().replace(/\s+/g, ' ');
    const trimmedDescription = editDescription.trim();
    const trimmedWebsiteUrl = editWebsiteUrl.trim();
    const trimmedLogoMediaId = editLogoMediaId.trim();

    if (normalizedName.length < 2 || normalizedName.length > 120) {
      setEditOrgError('Organization name must be between 2 and 120 characters.');
      return;
    }
    if (trimmedDescription.length > 1000) {
      setEditOrgError('Description must not exceed 1000 characters.');
      return;
    }
    if (
      trimmedWebsiteUrl.length > 0 &&
      (!isSafeHttpUrl(trimmedWebsiteUrl) || trimmedWebsiteUrl.length > 300)
    ) {
      setEditOrgError('Website URL must be a valid http or https URL (max 300 characters).');
      return;
    }
    if (trimmedLogoMediaId.length > 0 && !MEDIA_ID_REGEX.test(trimmedLogoMediaId)) {
      setEditOrgError('Logo media ID must be 8–64 letters, numbers, hyphens, or underscores.');
      return;
    }

    setEditOrgError(null);
    setIsSavingOrg(true);

    try {
      const result = await updateOrganization(selectedOrg.id, {
        name: normalizedName,
        organizationType: editType,
        description: trimmedDescription.length > 0 ? trimmedDescription : null,
        websiteUrl: trimmedWebsiteUrl.length > 0 ? trimmedWebsiteUrl : null,
        logoMediaId: trimmedLogoMediaId.length > 0 ? trimmedLogoMediaId : null,
      });
      updateOrganizationInList(result.organization);
      setIsEditingOrg(false);
      setDashboardNotice('Organization profile updated.');
    } catch (error) {
      setEditOrgError(getErrorMessage(error));
    } finally {
      setIsSavingOrg(false);
    }
  };

  const handleAddMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedOrg || isAddingMember) {
      return;
    }

    const trimmedValue = memberIdentifier.trim();
    if (identifierMode === 'email') {
      const normalizedEmail = trimmedValue.toLowerCase();
      if (!isValidEmail(normalizedEmail) || normalizedEmail.length > 255) {
        setMemberActionError('Please enter a valid email address.');
        return;
      }
    } else if (!USER_ID_REGEX.test(trimmedValue)) {
      setMemberActionError('User ID must be 8–64 letters, numbers, hyphens, or underscores.');
      return;
    }

    setMemberActionError(null);
    setMemberActionNotice(null);
    setIsAddingMember(true);

    try {
      const payload =
        identifierMode === 'email'
          ? { email: trimmedValue.toLowerCase(), role: memberRole }
          : { userId: trimmedValue, role: memberRole };
      const result = await addOrganizationMember(selectedOrg.id, payload);
      setMemberIdentifier('');
      setMemberRole('MEMBER');
      setMemberActionNotice(
        `Added ${result.member.fullName} as ${MEMBER_ROLE_LABELS[result.member.role]}.`,
      );
      await loadMembers(selectedOrg.id);
    } catch (error) {
      setMemberActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await loadMembers(selectedOrg.id);
      }
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!selectedOrg || !memberToRemove || isRemovingMember) {
      return;
    }

    setMemberActionError(null);
    setMemberActionNotice(null);
    setIsRemovingMember(true);

    try {
      await removeOrganizationMember(selectedOrg.id, memberToRemove.id);
      const removedName = memberToRemove.fullName;
      setMemberToRemove(null);
      setMemberActionNotice(`Removed ${removedName} from the organization.`);
      await loadMembers(selectedOrg.id);
    } catch (error) {
      setMemberActionError(getErrorMessage(error));
      setMemberToRemove(null);
      if (error instanceof ApiError && (error.statusCode === 404 || error.statusCode === 409)) {
        await loadMembers(selectedOrg.id);
      }
    } finally {
      setIsRemovingMember(false);
    }
  };

  const handleSubmitVerification = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedOrg || isSubmittingVerification) {
      return;
    }

    const normalizedEmail = contactEmail.trim().toLowerCase();
    const trimmedEvidenceUrl = evidenceUrl.trim();
    const trimmedSummary = verificationSummary.trim();

    if (!isValidEmail(normalizedEmail) || normalizedEmail.length > 255) {
      setVerificationError('Official contact email must be a valid email address.');
      return;
    }
    if (!isSafeHttpUrl(trimmedEvidenceUrl) || trimmedEvidenceUrl.length > 500) {
      setVerificationError(
        'Supporting evidence URL must be a valid http or https URL (max 500 characters).',
      );
      return;
    }
    if (trimmedSummary.length < 10 || trimmedSummary.length > 1000) {
      setVerificationError('Verification summary must be between 10 and 1000 characters.');
      return;
    }

    setVerificationError(null);
    setVerificationNotice(null);
    setIsSubmittingVerification(true);

    try {
      const result = await submitOrganizationVerification(selectedOrg.id, {
        contactEmail: normalizedEmail,
        evidenceUrl: trimmedEvidenceUrl,
        summary: trimmedSummary,
      });
      updateOrganizationInList(result.organization);
      setContactEmail('');
      setEvidenceUrl('');
      setVerificationSummary('');
      setVerificationNotice('Verification request submitted and is now pending review.');
    } catch (error) {
      setVerificationError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await fetchOrganizations();
      }
    } finally {
      setIsSubmittingVerification(false);
    }
  };

  const canEditSelectedOrg =
    selectedOrg !== null &&
    (selectedOrg.membershipRole === 'OWNER' || selectedOrg.membershipRole === 'ADMIN');
  const isSelectedOrgOwner = selectedOrg !== null && selectedOrg.membershipRole === 'OWNER';
  const canViewVerificationDetails =
    selectedOrg !== null &&
    (selectedOrg.membershipRole === 'OWNER' || selectedOrg.membershipRole === 'ADMIN');
  const canSubmitVerification =
    canViewVerificationDetails &&
    selectedOrg !== null &&
    (selectedOrg.verificationStatus === 'UNVERIFIED' ||
      selectedOrg.verificationStatus === 'REJECTED');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Recruiter Workspace
            </span>
            <CardTitle className="th-h1">Recruiter Dashboard</CardTitle>
            <CardDescription>
              Manage your organization profile, team membership, and verification status.
            </CardDescription>
          </div>
          {orgsState.status === 'ready' && organizations.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" asChild>
                <Link href="/recruiter/opportunities">Manage Opportunities</Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDashboardNotice(null);
                  setShowCreateForm((prev) => !prev);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {showCreateForm ? 'Close Create Form' : 'New Organization'}
              </Button>
            </div>
          ) : null}
        </CardHeader>
      </Card>

      {dashboardNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{dashboardNotice}</span>
        </div>
      ) : null}

      {orgsState.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading your organizations..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {orgsState.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={orgsState.message} />
      ) : null}

      {orgsState.status === 'error' ? (
        <ErrorState
          title="Unable to load organizations"
          message={orgsState.message}
          onRetry={handleRetryOrganizations}
        />
      ) : null}

      {orgsState.status === 'ready' && organizations.length === 0 ? (
        <div className="space-y-6">
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title="No organization yet"
            description="Create an organization to establish your recruiter presence, invite team members, and apply for verification."
          />
          <OrganizationCreateForm onCreated={handleOrganizationCreated} />
        </div>
      ) : null}

      {orgsState.status === 'ready' && organizations.length > 0 && selectedOrg ? (
        <div className="space-y-6">
          {showCreateForm ? (
            <OrganizationCreateForm
              onCreated={handleOrganizationCreated}
              onCancel={() => setShowCreateForm(false)}
            />
          ) : null}

          {organizations.length > 1 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="th-h3">Your Organizations</CardTitle>
                <CardDescription>
                  Select an organization to view and manage its details.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {organizations.map((org) => {
                  const isActive = org.id === selectedOrg.id;
                  return (
                    <Button
                      key={org.id}
                      type="button"
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        setDashboardNotice(null);
                        resetSelectedOrgUI();
                        setSelectedOrgId(org.id);
                      }}
                    >
                      {org.name}
                      <span className="ml-1.5 text-xs opacity-80">({org.membershipRole})</span>
                    </Button>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {/* Organization Overview & Edit Card */}
          <Card>
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-4">
                {selectedOrg.logoUrl ? (
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-border">
                    <TalentMedia
                      type="image"
                      src={selectedOrg.logoUrl}
                      alt={`${selectedOrg.name} logo`}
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

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="th-h2">{selectedOrg.name}</CardTitle>
                    <Badge variant="secondary">{selectedOrg.membershipRole}</Badge>
                    <Badge
                      variant={VERIFICATION_STATUS_META[selectedOrg.verificationStatus].variant}
                    >
                      {VERIFICATION_STATUS_META[selectedOrg.verificationStatus].label}
                    </Badge>
                  </div>
                  <p className="th-caption">
                    Slug: <span className="font-mono text-foreground">{selectedOrg.slug}</span> ·{' '}
                    {formatOrganizationType(selectedOrg.organizationType)}
                  </p>
                </div>
              </div>

              {canEditSelectedOrg && !isEditingOrg ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openEditForm(selectedOrg)}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit Organization
                </Button>
              ) : null}
            </CardHeader>

            <CardContent className="space-y-4">
              {!isEditingOrg ? (
                <>
                  <div className="space-y-2">
                    <p className="text-sm text-foreground">
                      {selectedOrg.description || 'No organization description provided yet.'}
                    </p>
                    {selectedOrg.websiteUrl ? (
                      <p className="th-body-sm">
                        Website:{' '}
                        {isSafeHttpUrl(selectedOrg.websiteUrl) ? (
                          <a
                            href={selectedOrg.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline underline-offset-4 hover:text-foreground"
                          >
                            {selectedOrg.websiteUrl}
                          </a>
                        ) : (
                          selectedOrg.websiteUrl
                        )}
                      </p>
                    ) : null}
                  </div>

                  {!canEditSelectedOrg ? (
                    <p className="rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-muted-foreground">
                      You have read-only <strong className="text-foreground">MEMBER</strong> access.
                      Only organization owners and admins can edit organization details.
                    </p>
                  ) : null}
                </>
              ) : (
                <form
                  onSubmit={(event) => void handleSaveEdit(event)}
                  className="space-y-4"
                  noValidate
                >
                  {editOrgError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{editOrgError}</span>
                    </div>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-org-name"
                        className="text-sm font-medium text-foreground"
                      >
                        Organization Name
                      </label>
                      <Input
                        id="edit-org-name"
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        maxLength={120}
                        disabled={isSavingOrg}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-org-type"
                        className="text-sm font-medium text-foreground"
                      >
                        Organization Type
                      </label>
                      <select
                        id="edit-org-type"
                        value={editType}
                        onChange={(event) => setEditType(event.target.value as OrganizationType)}
                        disabled={isSavingOrg}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60"
                      >
                        {ORGANIZATION_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-org-website"
                        className="text-sm font-medium text-foreground"
                      >
                        Website URL
                      </label>
                      <Input
                        id="edit-org-website"
                        type="url"
                        value={editWebsiteUrl}
                        onChange={(event) => setEditWebsiteUrl(event.target.value)}
                        placeholder="https://example.org"
                        maxLength={300}
                        disabled={isSavingOrg}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-org-logo-id"
                        className="text-sm font-medium text-foreground"
                      >
                        Logo Media ID
                      </label>
                      <Input
                        id="edit-org-logo-id"
                        value={editLogoMediaId}
                        onChange={(event) => setEditLogoMediaId(event.target.value)}
                        placeholder="Leave blank to clear logo"
                        maxLength={64}
                        disabled={isSavingOrg}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-org-description"
                      className="text-sm font-medium text-foreground"
                    >
                      Description
                    </label>
                    <Textarea
                      id="edit-org-description"
                      value={editDescription}
                      onChange={(event) => setEditDescription(event.target.value)}
                      maxLength={1000}
                      rows={3}
                      disabled={isSavingOrg}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" disabled={isSavingOrg}>
                      {isSavingOrg ? 'Saving Changes...' : 'Save Changes'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsEditingOrg(false);
                        setEditOrgError(null);
                      }}
                      disabled={isSavingOrg}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Organization Members Card */}
            <Card>
              <CardHeader className="space-y-1">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <CardTitle className="th-h3">Organization Members</CardTitle>
                </div>
                <CardDescription>View active members and their organization roles.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {memberActionNotice ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{memberActionNotice}</span>
                  </div>
                ) : null}

                {memberActionError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{memberActionError}</span>
                  </div>
                ) : null}

                {membersState.status === 'loading' ? (
                  <div className="space-y-2.5">
                    <LoadingIndicator showLabel label="Loading members..." />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : null}

                {membersState.status === 'forbidden' ? (
                  <ErrorState title="Member list unavailable" message={membersState.message} />
                ) : null}

                {membersState.status === 'error' ? (
                  <ErrorState
                    title="Unable to load members"
                    message={membersState.message}
                    onRetry={() => void loadMembers(selectedOrg.id)}
                  />
                ) : null}

                {membersState.status === 'ready' ? (
                  membersState.members.length === 0 ? (
                    <EmptyState
                      title="No members found"
                      description="No active members are currently listed for this organization."
                    />
                  ) : (
                    <ul className="divide-y divide-border rounded-md border border-border">
                      {membersState.members.map((member) => (
                        <li
                          key={member.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {member.fullName}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge variant={member.role === 'OWNER' ? 'default' : 'outline'}>
                              {member.role}
                            </Badge>
                            {isSelectedOrgOwner ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Remove ${member.fullName}`}
                                onClick={() => {
                                  setMemberActionError(null);
                                  setMemberToRemove(member);
                                }}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only">Remove</span>
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}

                {isSelectedOrgOwner ? (
                  <form
                    onSubmit={(event) => void handleAddMember(event)}
                    className="space-y-3 border-t border-border pt-4"
                    noValidate
                  >
                    <h4 className="text-sm font-medium text-foreground">Add Member</h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="member-identifier-mode"
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Lookup By
                        </label>
                        <select
                          id="member-identifier-mode"
                          value={identifierMode}
                          onChange={(event) =>
                            setIdentifierMode(event.target.value as 'email' | 'userId')
                          }
                          disabled={isAddingMember}
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60"
                        >
                          <option value="email">Email</option>
                          <option value="userId">User ID</option>
                        </select>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <label
                          htmlFor="member-identifier-value"
                          className="text-xs font-medium text-muted-foreground"
                        >
                          {identifierMode === 'email' ? 'User Email' : 'User ID'}
                        </label>
                        <Input
                          id="member-identifier-value"
                          type={identifierMode === 'email' ? 'email' : 'text'}
                          value={memberIdentifier}
                          onChange={(event) => setMemberIdentifier(event.target.value)}
                          placeholder={
                            identifierMode === 'email' ? 'colleague@organization.org' : 'User ID'
                          }
                          disabled={isAddingMember}
                          required
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-3">
                      <div className="w-40 space-y-1">
                        <label
                          htmlFor="member-role-select"
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Role
                        </label>
                        <select
                          id="member-role-select"
                          value={memberRole}
                          onChange={(event) =>
                            setMemberRole(event.target.value as AssignableOrganizationMemberRole)
                          }
                          disabled={isAddingMember}
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60"
                        >
                          <option value="MEMBER">MEMBER</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </div>

                      <Button type="submit" disabled={isAddingMember}>
                        {isAddingMember ? 'Adding Member...' : 'Add Member'}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-muted-foreground">
                    Only organization owners can add or remove members.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Organization Verification Card */}
            <Card>
              <CardHeader className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <CardTitle className="th-h3">Organization Verification</CardTitle>
                </div>
                <CardDescription>
                  Official verification status for your organization.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/20 px-4 py-3">
                  <span className="text-sm font-medium text-foreground">Current Status</span>
                  <Badge variant={VERIFICATION_STATUS_META[selectedOrg.verificationStatus].variant}>
                    {selectedOrg.verificationStatus}
                  </Badge>
                </div>

                {verificationNotice ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{verificationNotice}</span>
                  </div>
                ) : null}

                {selectedOrg.verificationStatus === 'PENDING' ? (
                  <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/20 px-3.5 py-3 text-sm text-foreground">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-medium">Verification is pending review.</p>
                      {canViewVerificationDetails && selectedOrg.verificationSubmittedAt ? (
                        <p className="th-caption">
                          Submitted: {formatUtcTimestamp(selectedOrg.verificationSubmittedAt)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {selectedOrg.verificationStatus === 'VERIFIED' ? (
                  <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/20 px-3.5 py-3 text-sm text-foreground">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-medium">This organization is verified.</p>
                      {canViewVerificationDetails && selectedOrg.verifiedAt ? (
                        <p className="th-caption">
                          Verified: {formatUtcTimestamp(selectedOrg.verifiedAt)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {selectedOrg.verificationStatus === 'REJECTED' ? (
                  <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 px-3.5 py-3 text-sm text-foreground">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-medium">Verification request was rejected.</p>
                      {canViewVerificationDetails && selectedOrg.verificationSubmittedAt ? (
                        <p className="th-caption">
                          Last submitted: {formatUtcTimestamp(selectedOrg.verificationSubmittedAt)}
                        </p>
                      ) : null}
                      {canViewVerificationDetails && selectedOrg.rejectionReason ? (
                        <p className="text-sm text-foreground">
                          <span className="font-medium">Reason:</span> {selectedOrg.rejectionReason}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {selectedOrg.verificationStatus === 'UNVERIFIED' ? (
                  <p className="text-sm text-muted-foreground">
                    This organization has not been verified yet.
                  </p>
                ) : null}

                {canSubmitVerification ? (
                  <form
                    onSubmit={(event) => void handleSubmitVerification(event)}
                    className="space-y-3 border-t border-border pt-4"
                    noValidate
                  >
                    <h4 className="text-sm font-medium text-foreground">
                      {selectedOrg.verificationStatus === 'REJECTED'
                        ? 'Resubmit Verification Request'
                        : 'Submit Verification Request'}
                    </h4>

                    {verificationError ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{verificationError}</span>
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="verification-contact-email"
                        className="text-sm font-medium text-foreground"
                      >
                        Official Contact Email
                      </label>
                      <Input
                        id="verification-contact-email"
                        type="email"
                        value={contactEmail}
                        onChange={(event) => setContactEmail(event.target.value)}
                        placeholder="legal@organization.org"
                        maxLength={255}
                        disabled={isSubmittingVerification}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="verification-evidence-url"
                        className="text-sm font-medium text-foreground"
                      >
                        Supporting Evidence URL
                      </label>
                      <Input
                        id="verification-evidence-url"
                        type="url"
                        value={evidenceUrl}
                        onChange={(event) => setEvidenceUrl(event.target.value)}
                        placeholder="https://registry.example.org/company/123"
                        maxLength={500}
                        disabled={isSubmittingVerification}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="verification-summary"
                        className="text-sm font-medium text-foreground"
                      >
                        Verification Summary
                      </label>
                      <Textarea
                        id="verification-summary"
                        value={verificationSummary}
                        onChange={(event) => setVerificationSummary(event.target.value)}
                        placeholder="Describe your official registration and domain ownership (10–1000 characters)."
                        maxLength={1000}
                        rows={3}
                        disabled={isSubmittingVerification}
                        required
                      />
                    </div>

                    <Button type="submit" disabled={isSubmittingVerification}>
                      {isSubmittingVerification
                        ? 'Submitting Verification...'
                        : selectedOrg.verificationStatus === 'REJECTED'
                          ? 'Resubmit Verification'
                          : 'Submit Verification'}
                    </Button>
                  </form>
                ) : !canViewVerificationDetails ? (
                  <p className="rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-muted-foreground">
                    Only organization owners and admins can submit verification requests or view
                    review details.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      <Dialog
        open={memberToRemove !== null}
        onOpenChange={(open) => {
          if (!open && !isRemovingMember) {
            setMemberToRemove(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Organization Member</DialogTitle>
            <DialogDescription>
              {memberToRemove
                ? `Remove ${memberToRemove.fullName} (${memberToRemove.role}) from ${selectedOrg?.name ?? 'this organization'}? They will immediately lose organization access.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMemberToRemove(null)}
              disabled={isRemovingMember}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleConfirmRemoveMember()}
              disabled={isRemovingMember}
            >
              {isRemovingMember ? 'Removing...' : 'Confirm Remove'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function RecruiterDashboardView() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <RoleGuard roles={['RECRUITER']} permissions={['recruiter:manage_org']}>
        <RecruiterDashboardContent />
      </RoleGuard>
    </main>
  );
}
