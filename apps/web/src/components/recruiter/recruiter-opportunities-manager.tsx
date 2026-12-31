'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Eye,
  Lock,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
} from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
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
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  closeRecruiterOpportunity,
  createRecruiterOpportunity,
  formatOpportunityType,
  getRecruiterOpportunity,
  listRecruiterOpportunities,
  OPPORTUNITY_ID_REGEX,
  OPPORTUNITY_STATUS_OPTIONS,
  OPPORTUNITY_TYPE_OPTIONS,
  type OpportunityStatus,
  type OpportunityType,
  pauseRecruiterOpportunity,
  publishRecruiterOpportunity,
  type RecruiterOpportunitiesListResponse,
  type RecruiterOpportunity,
  updateRecruiterOpportunity,
} from '@/lib/opportunities-api';
import { listMyOrganizations, type MyOrganization } from '@/lib/organizations-api';

type OrgsLoadState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; organizations: MyOrganization[] };

type OppsLoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: RecruiterOpportunitiesListResponse };

const STATUS_BADGE_META: Record<
  OpportunityStatus,
  { label: string; variant: 'default' | 'secondary' | 'outline' }
> = {
  DRAFT: { label: 'DRAFT', variant: 'outline' },
  OPEN: { label: 'OPEN', variant: 'default' },
  PAUSED: { label: 'PAUSED', variant: 'secondary' },
  CLOSED: { label: 'CLOSED', variant: 'outline' },
};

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

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const offsetMs = parsed.getTimezoneOffset() * 60_000;
  return new Date(parsed.getTime() - offsetMs).toISOString().slice(0, 16);
}

function RecruiterOpportunitiesContent() {
  const [orgsState, setOrgsState] = React.useState<OrgsLoadState>({ status: 'loading' });
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | null>(null);
  const orgEpochRef = React.useRef(0);

  const [statusFilter, setStatusFilter] = React.useState<OpportunityStatus | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = React.useState<OpportunityType | 'ALL'>('ALL');
  const [page, setPage] = React.useState(1);
  const [oppsState, setOppsState] = React.useState<OppsLoadState>({ status: 'loading' });

  // Global notice & error
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [pendingActionId, setPendingActionId] = React.useState<string | null>(null);

  // Create form state
  const [showCreateForm, setShowCreateForm] = React.useState(false);
  const [createType, setCreateType] = React.useState<OpportunityType>('JOB');
  const [createTitle, setCreateTitle] = React.useState('');
  const [createDescription, setCreateDescription] = React.useState('');
  const [createRequirements, setCreateRequirements] = React.useState('');
  const [createCategoryId, setCreateCategoryId] = React.useState('');
  const [createLocation, setCreateLocation] = React.useState('');
  const [createIsRemote, setCreateIsRemote] = React.useState(false);
  const [createCompensation, setCreateCompensation] = React.useState('');
  const [createDeadline, setCreateDeadline] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  // Edit form state
  const [editingOpp, setEditingOpp] = React.useState<RecruiterOpportunity | null>(null);
  const [editType, setEditType] = React.useState<OpportunityType>('JOB');
  const [editTitle, setEditTitle] = React.useState('');
  const [editDescription, setEditDescription] = React.useState('');
  const [editRequirements, setEditRequirements] = React.useState('');
  const [editCategoryId, setEditCategoryId] = React.useState('');
  const [editLocation, setEditLocation] = React.useState('');
  const [editIsRemote, setEditIsRemote] = React.useState(false);
  const [editCompensation, setEditCompensation] = React.useState('');
  const [editDeadline, setEditDeadline] = React.useState('');
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);
  const [editError, setEditError] = React.useState<string | null>(null);

  // Detail & close confirmation state
  const [detailOpp, setDetailOpp] = React.useState<RecruiterOpportunity | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = React.useState(false);
  const [oppToClose, setOppToClose] = React.useState<RecruiterOpportunity | null>(null);
  const [isClosing, setIsClosing] = React.useState(false);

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

  const fetchOpportunities = React.useCallback(
    async (
      organizationId: string,
      targetStatus: OpportunityStatus | 'ALL',
      targetType: OpportunityType | 'ALL',
      targetPage: number,
    ) => {
      try {
        const data = await listRecruiterOpportunities({
          organizationId,
          ...(targetStatus !== 'ALL' ? { status: targetStatus } : {}),
          ...(targetType !== 'ALL' ? { type: targetType } : {}),
          page: targetPage,
          limit: 20,
        });
        setOppsState({ status: 'ready', data });
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 403) {
          setOppsState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setOppsState({ status: 'error', message: getErrorMessage(error) });
      }
    },
    [],
  );

  React.useEffect(() => {
    const orgId = selectedOrg?.id;
    if (!orgId) {
      return;
    }

    let cancelled = false;
    listRecruiterOpportunities({
      organizationId: orgId,
      ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      ...(typeFilter !== 'ALL' ? { type: typeFilter } : {}),
      page,
      limit: 20,
    })
      .then((data) => {
        if (!cancelled) {
          setOppsState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.statusCode === 403) {
          setOppsState({ status: 'forbidden', message: getErrorMessage(error) });
          return;
        }
        setOppsState({ status: 'error', message: getErrorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [selectedOrg?.id, statusFilter, typeFilter, page]);

  const resetForOrganizationChange = () => {
    orgEpochRef.current += 1;
    setStatusFilter('ALL');
    setTypeFilter('ALL');
    setPage(1);
    setShowCreateForm(false);
    setCreateType('JOB');
    setCreateTitle('');
    setCreateDescription('');
    setCreateRequirements('');
    setCreateCategoryId('');
    setCreateLocation('');
    setCreateIsRemote(false);
    setCreateCompensation('');
    setCreateDeadline('');
    setIsCreating(false);
    setCreateError(null);
    setEditingOpp(null);
    setIsSavingEdit(false);
    setEditError(null);
    setDetailOpp(null);
    setIsLoadingDetail(false);
    setPendingActionId(null);
    setActionError(null);
    setActionNotice(null);
    setOppToClose(null);
    setIsClosing(false);
    setOppsState({ status: 'loading' });
  };

  const handleRetryOrgs = () => {
    setOrgsState({ status: 'loading' });
    void fetchOrganizations();
  };

  const handleRetryOpps = () => {
    if (!selectedOrg) {
      return;
    }
    setOppsState({ status: 'loading' });
    void fetchOpportunities(selectedOrg.id, statusFilter, typeFilter, page);
  };

  const refreshCurrentList = async () => {
    if (!selectedOrg) {
      return;
    }
    await fetchOpportunities(selectedOrg.id, statusFilter, typeFilter, page);
  };

  const handleCreateSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedOrg || isCreating) {
      return;
    }

    const normalizedTitle = createTitle.trim().replace(/\s+/g, ' ');
    const trimmedDescription = createDescription.trim();
    const trimmedRequirements = createRequirements.trim();
    const trimmedCategoryId = createCategoryId.trim();
    const trimmedLocation = createLocation.trim();
    const trimmedCompensation = createCompensation.trim();

    if (normalizedTitle.length < 2 || normalizedTitle.length > 140) {
      setCreateError('Opportunity title must be between 2 and 140 characters.');
      return;
    }
    if (trimmedDescription.length < 10 || trimmedDescription.length > 5000) {
      setCreateError('Opportunity description must be between 10 and 5000 characters.');
      return;
    }
    if (trimmedRequirements.length > 3000) {
      setCreateError('Requirements must not exceed 3000 characters.');
      return;
    }
    if (trimmedCategoryId.length > 0 && !OPPORTUNITY_ID_REGEX.test(trimmedCategoryId)) {
      setCreateError('Category ID must be 8–64 letters, numbers, hyphens, or underscores.');
      return;
    }
    if (trimmedLocation.length > 160) {
      setCreateError('Location must not exceed 160 characters.');
      return;
    }
    if (trimmedCompensation.length > 160) {
      setCreateError('Compensation details must not exceed 160 characters.');
      return;
    }

    let deadlineIso: string | undefined;
    if (createDeadline.trim().length > 0) {
      const parsed = new Date(createDeadline);
      if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
        setCreateError('Application deadline must be a valid future date and time.');
        return;
      }
      deadlineIso = parsed.toISOString();
    }

    setCreateError(null);
    setActionNotice(null);
    setActionError(null);
    setIsCreating(true);

    const requestEpoch = orgEpochRef.current;

    try {
      const result = await createRecruiterOpportunity({
        organizationId: selectedOrg.id,
        type: createType,
        title: normalizedTitle,
        description: trimmedDescription,
        ...(trimmedRequirements ? { requirements: trimmedRequirements } : {}),
        ...(trimmedCategoryId ? { categoryId: trimmedCategoryId } : {}),
        ...(trimmedLocation ? { location: trimmedLocation } : {}),
        isRemote: createIsRemote,
        ...(trimmedCompensation ? { compensationText: trimmedCompensation } : {}),
        ...(deadlineIso ? { deadlineAt: deadlineIso } : {}),
      });

      if (orgEpochRef.current !== requestEpoch) {
        return;
      }

      setCreateTitle('');
      setCreateDescription('');
      setCreateRequirements('');
      setCreateCategoryId('');
      setCreateLocation('');
      setCreateIsRemote(false);
      setCreateCompensation('');
      setCreateDeadline('');
      setShowCreateForm(false);
      setActionNotice(`Created draft opportunity "${result.opportunity.title}".`);
      setDetailOpp(result.opportunity);
      await refreshCurrentList();
    } catch (error) {
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }
      setCreateError(getErrorMessage(error));
    } finally {
      if (orgEpochRef.current === requestEpoch) {
        setIsCreating(false);
      }
    }
  };

  const openEditForm = (opp: RecruiterOpportunity) => {
    setEditingOpp(opp);
    setEditType(opp.type);
    setEditTitle(opp.title);
    setEditDescription(opp.description);
    setEditRequirements(opp.requirements ?? '');
    setEditCategoryId(opp.category?.id ?? '');
    setEditLocation(opp.location ?? '');
    setEditIsRemote(opp.isRemote);
    setEditCompensation(opp.compensationText ?? '');
    setEditDeadline(toDatetimeLocalValue(opp.deadlineAt));
    setEditError(null);
    setActionNotice(null);
    setActionError(null);
  };

  const handleEditSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingOpp || isSavingEdit) {
      return;
    }

    const normalizedTitle = editTitle.trim().replace(/\s+/g, ' ');
    const trimmedDescription = editDescription.trim();
    const trimmedRequirements = editRequirements.trim();
    const trimmedCategoryId = editCategoryId.trim();
    const trimmedLocation = editLocation.trim();
    const trimmedCompensation = editCompensation.trim();

    if (normalizedTitle.length < 2 || normalizedTitle.length > 140) {
      setEditError('Opportunity title must be between 2 and 140 characters.');
      return;
    }
    if (trimmedDescription.length < 10 || trimmedDescription.length > 5000) {
      setEditError('Opportunity description must be between 10 and 5000 characters.');
      return;
    }
    if (trimmedRequirements.length > 3000) {
      setEditError('Requirements must not exceed 3000 characters.');
      return;
    }
    if (trimmedCategoryId.length > 0 && !OPPORTUNITY_ID_REGEX.test(trimmedCategoryId)) {
      setEditError('Category ID must be 8–64 letters, numbers, hyphens, or underscores.');
      return;
    }
    if (trimmedLocation.length > 160) {
      setEditError('Location must not exceed 160 characters.');
      return;
    }
    if (trimmedCompensation.length > 160) {
      setEditError('Compensation details must not exceed 160 characters.');
      return;
    }

    let deadlinePayload: string | null = null;
    if (editDeadline.trim().length > 0) {
      const parsed = new Date(editDeadline);
      if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
        setEditError('Application deadline must be a valid future date and time.');
        return;
      }
      deadlinePayload = parsed.toISOString();
    }

    setEditError(null);
    setActionNotice(null);
    setActionError(null);
    setIsSavingEdit(true);

    const requestEpoch = orgEpochRef.current;
    const targetOppId = editingOpp.id;

    try {
      const result = await updateRecruiterOpportunity(targetOppId, {
        type: editType,
        title: normalizedTitle,
        description: trimmedDescription,
        requirements: trimmedRequirements.length > 0 ? trimmedRequirements : null,
        categoryId: trimmedCategoryId.length > 0 ? trimmedCategoryId : null,
        location: trimmedLocation.length > 0 ? trimmedLocation : null,
        isRemote: editIsRemote,
        compensationText: trimmedCompensation.length > 0 ? trimmedCompensation : null,
        deadlineAt: deadlinePayload,
        expectedVersion: editingOpp.version,
      });

      if (orgEpochRef.current !== requestEpoch) {
        return;
      }

      setEditingOpp(null);
      setDetailOpp(result.opportunity);
      setActionNotice(`Updated "${result.opportunity.title}" (v${result.opportunity.version}).`);
      await refreshCurrentList();
    } catch (error) {
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }

      const conflictMessage = getErrorMessage(error);
      setEditError(conflictMessage);

      if (error instanceof ApiError && error.statusCode === 409) {
        try {
          const [latest] = await Promise.all([
            getRecruiterOpportunity(targetOppId),
            refreshCurrentList(),
          ]);
          if (orgEpochRef.current !== requestEpoch) {
            return;
          }
          if (latest.opportunity.status === 'CLOSED') {
            setEditingOpp(null);
            setActionError('This opportunity is now CLOSED and can no longer be edited.');
          } else {
            setEditingOpp(latest.opportunity);
          }
          if (detailOpp?.id === targetOppId) {
            setDetailOpp(latest.opportunity);
          }
        } catch (refreshError) {
          if (orgEpochRef.current !== requestEpoch) {
            return;
          }
          if (refreshError instanceof ApiError && refreshError.statusCode === 404) {
            setEditingOpp(null);
            setActionError('This opportunity is no longer available.');
          }
        }
      }
    } finally {
      if (orgEpochRef.current === requestEpoch) {
        setIsSavingEdit(false);
      }
    }
  };

  const handleViewDetails = async (oppId: string) => {
    const requestEpoch = orgEpochRef.current;
    setActionError(null);
    setIsLoadingDetail(true);
    try {
      const result = await getRecruiterOpportunity(oppId);
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }
      setDetailOpp(result.opportunity);
    } catch (error) {
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }
      setActionError(getErrorMessage(error));
    } finally {
      if (orgEpochRef.current === requestEpoch) {
        setIsLoadingDetail(false);
      }
    }
  };

  const handleLifecycleAction = async (opp: RecruiterOpportunity, action: 'publish' | 'pause') => {
    if (pendingActionId) {
      return;
    }

    const requestEpoch = orgEpochRef.current;
    setActionError(null);
    setActionNotice(null);
    setPendingActionId(opp.id);

    try {
      const result =
        action === 'publish'
          ? await publishRecruiterOpportunity(opp.id)
          : await pauseRecruiterOpportunity(opp.id);

      if (orgEpochRef.current !== requestEpoch) {
        return;
      }

      if (detailOpp?.id === opp.id) {
        setDetailOpp(result.opportunity);
      }
      setActionNotice(
        action === 'publish'
          ? `Published "${result.opportunity.title}".`
          : `Paused "${result.opportunity.title}".`,
      );
      await refreshCurrentList();
    } catch (error) {
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }
      setActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await refreshCurrentList();
      }
    } finally {
      if (orgEpochRef.current === requestEpoch) {
        setPendingActionId(null);
      }
    }
  };

  const handleConfirmClose = async () => {
    if (!oppToClose || isClosing) {
      return;
    }

    const requestEpoch = orgEpochRef.current;
    const targetOppId = oppToClose.id;
    setActionError(null);
    setActionNotice(null);
    setIsClosing(true);

    try {
      const result = await closeRecruiterOpportunity(targetOppId);
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }
      if (detailOpp?.id === targetOppId) {
        setDetailOpp(result.opportunity);
      }
      if (editingOpp?.id === targetOppId) {
        setEditingOpp(null);
      }
      setOppToClose(null);
      setActionNotice(`Closed "${result.opportunity.title}".`);
      await refreshCurrentList();
    } catch (error) {
      if (orgEpochRef.current !== requestEpoch) {
        return;
      }
      setOppToClose(null);
      setActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await refreshCurrentList();
      }
    } finally {
      if (orgEpochRef.current === requestEpoch) {
        setIsClosing(false);
      }
    }
  };

  const canManageSelectedOrg =
    selectedOrg !== null &&
    (selectedOrg.membershipRole === 'OWNER' || selectedOrg.membershipRole === 'ADMIN');
  const isOrgVerified = selectedOrg?.verificationStatus === 'VERIFIED';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Recruiter Workspace
            </span>
            <CardTitle className="th-h1">Opportunities Management</CardTitle>
            <CardDescription>
              Create, edit, publish, pause, and close talent opportunities for your organization.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/recruiter">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Recruiter Dashboard
              </Link>
            </Button>
            {canManageSelectedOrg ? (
              <Button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setActionNotice(null);
                  setShowCreateForm((prev) => !prev);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {showCreateForm ? 'Close Create Form' : 'New Opportunity'}
              </Button>
            ) : null}
          </div>
        </CardHeader>
      </Card>

      {orgsState.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading your organizations..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-20 w-full" />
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
          onRetry={handleRetryOrgs}
        />
      ) : null}

      {orgsState.status === 'ready' && organizations.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No organization yet"
          description="Create or join an organization on the Recruiter Dashboard before managing opportunities."
          action={
            <Button asChild>
              <Link href="/recruiter">Go to Recruiter Dashboard</Link>
            </Button>
          }
        />
      ) : null}

      {orgsState.status === 'ready' && organizations.length > 0 && selectedOrg ? (
        <div className="space-y-6">
          {organizations.length > 1 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="th-h3">Select Organization</CardTitle>
                <CardDescription>
                  Opportunities are scoped to the selected organization.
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
                        resetForOrganizationChange();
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

          {!isOrgVerified ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-foreground"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>{selectedOrg.name}</strong> is currently{' '}
                <strong>{selectedOrg.verificationStatus}</strong>. You can prepare draft
                opportunities, but only <strong>VERIFIED</strong> organizations can publish
                opportunities.
              </span>
            </div>
          ) : null}

          {!canManageSelectedOrg ? (
            <div
              role="status"
              className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground"
            >
              You have read-only <strong className="text-foreground">MEMBER</strong> access for{' '}
              <strong className="text-foreground">{selectedOrg.name}</strong>. Only organization
              owners and admins can create, edit, or change opportunity status.
            </div>
          ) : null}

          {actionNotice ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{actionNotice}</span>
            </div>
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          ) : null}

          {showCreateForm && canManageSelectedOrg ? (
            <Card>
              <CardHeader className="space-y-1">
                <CardTitle className="th-h3">Create Draft Opportunity</CardTitle>
                <CardDescription>
                  New opportunities start in DRAFT status for {selectedOrg.name}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(event) => void handleCreateSubmit(event)}
                  className="space-y-4"
                  noValidate
                >
                  {createError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{createError}</span>
                    </div>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="create-opp-title"
                        className="text-sm font-medium text-foreground"
                      >
                        Title
                      </label>
                      <Input
                        id="create-opp-title"
                        value={createTitle}
                        onChange={(event) => setCreateTitle(event.target.value)}
                        placeholder="e.g. Lead Acoustic Vocalist"
                        maxLength={140}
                        disabled={isCreating}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="create-opp-type"
                        className="text-sm font-medium text-foreground"
                      >
                        Opportunity Type
                      </label>
                      <select
                        id="create-opp-type"
                        value={createType}
                        onChange={(event) => setCreateType(event.target.value as OpportunityType)}
                        disabled={isCreating}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        {OPPORTUNITY_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="create-opp-description"
                      className="text-sm font-medium text-foreground"
                    >
                      Description
                    </label>
                    <Textarea
                      id="create-opp-description"
                      value={createDescription}
                      onChange={(event) => setCreateDescription(event.target.value)}
                      placeholder="Describe the opportunity, scope, and responsibilities (10–5000 characters)."
                      maxLength={5000}
                      rows={4}
                      disabled={isCreating}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="create-opp-requirements"
                      className="text-sm font-medium text-foreground"
                    >
                      Requirements (optional)
                    </label>
                    <Textarea
                      id="create-opp-requirements"
                      value={createRequirements}
                      onChange={(event) => setCreateRequirements(event.target.value)}
                      placeholder="Experience, portfolio, or audition requirements."
                      maxLength={3000}
                      rows={2}
                      disabled={isCreating}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="create-opp-location"
                        className="text-sm font-medium text-foreground"
                      >
                        Location (optional)
                      </label>
                      <Input
                        id="create-opp-location"
                        value={createLocation}
                        onChange={(event) => setCreateLocation(event.target.value)}
                        placeholder="e.g. Mumbai, IN"
                        maxLength={160}
                        disabled={isCreating}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="create-opp-compensation"
                        className="text-sm font-medium text-foreground"
                      >
                        Compensation (optional)
                      </label>
                      <Input
                        id="create-opp-compensation"
                        value={createCompensation}
                        onChange={(event) => setCreateCompensation(event.target.value)}
                        placeholder="e.g. Paid per session"
                        maxLength={160}
                        disabled={isCreating}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="create-opp-deadline"
                        className="text-sm font-medium text-foreground"
                      >
                        Application Deadline (optional)
                      </label>
                      <Input
                        id="create-opp-deadline"
                        type="datetime-local"
                        value={createDeadline}
                        onChange={(event) => setCreateDeadline(event.target.value)}
                        disabled={isCreating}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="create-opp-category-id"
                        className="text-sm font-medium text-foreground"
                      >
                        Category ID (optional)
                      </label>
                      <Input
                        id="create-opp-category-id"
                        value={createCategoryId}
                        onChange={(event) => setCreateCategoryId(event.target.value)}
                        placeholder="TalentCategory ID"
                        maxLength={64}
                        disabled={isCreating}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="create-opp-remote"
                      checked={createIsRemote}
                      onCheckedChange={(checked) => setCreateIsRemote(checked === true)}
                      disabled={isCreating}
                    />
                    <label
                      htmlFor="create-opp-remote"
                      className="text-sm font-medium text-foreground"
                    >
                      Remote-friendly opportunity
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" disabled={isCreating}>
                      {isCreating ? 'Creating Opportunity...' : 'Create Draft Opportunity'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setShowCreateForm(false);
                        setCreateError(null);
                      }}
                      disabled={isCreating}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {editingOpp && canManageSelectedOrg ? (
            <Card>
              <CardHeader className="space-y-1">
                <CardTitle className="th-h3">
                  Edit Opportunity (Version {editingOpp.version})
                </CardTitle>
                <CardDescription>
                  Updates use optimistic version checks (expectedVersion={editingOpp.version}) to
                  prevent overwriting concurrent edits.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(event) => void handleEditSubmit(event)}
                  className="space-y-4"
                  noValidate
                >
                  {editError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{editError}</span>
                    </div>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-opp-title"
                        className="text-sm font-medium text-foreground"
                      >
                        Title
                      </label>
                      <Input
                        id="edit-opp-title"
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        maxLength={140}
                        disabled={isSavingEdit}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-opp-type"
                        className="text-sm font-medium text-foreground"
                      >
                        Opportunity Type
                      </label>
                      <select
                        id="edit-opp-type"
                        value={editType}
                        onChange={(event) => setEditType(event.target.value as OpportunityType)}
                        disabled={isSavingEdit}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        {OPPORTUNITY_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-opp-description"
                      className="text-sm font-medium text-foreground"
                    >
                      Description
                    </label>
                    <Textarea
                      id="edit-opp-description"
                      value={editDescription}
                      onChange={(event) => setEditDescription(event.target.value)}
                      maxLength={5000}
                      rows={4}
                      disabled={isSavingEdit}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-opp-requirements"
                      className="text-sm font-medium text-foreground"
                    >
                      Requirements
                    </label>
                    <Textarea
                      id="edit-opp-requirements"
                      value={editRequirements}
                      onChange={(event) => setEditRequirements(event.target.value)}
                      maxLength={3000}
                      rows={2}
                      disabled={isSavingEdit}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-opp-location"
                        className="text-sm font-medium text-foreground"
                      >
                        Location
                      </label>
                      <Input
                        id="edit-opp-location"
                        value={editLocation}
                        onChange={(event) => setEditLocation(event.target.value)}
                        maxLength={160}
                        disabled={isSavingEdit}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-opp-compensation"
                        className="text-sm font-medium text-foreground"
                      >
                        Compensation
                      </label>
                      <Input
                        id="edit-opp-compensation"
                        value={editCompensation}
                        onChange={(event) => setEditCompensation(event.target.value)}
                        maxLength={160}
                        disabled={isSavingEdit}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-opp-deadline"
                        className="text-sm font-medium text-foreground"
                      >
                        Application Deadline
                      </label>
                      <Input
                        id="edit-opp-deadline"
                        type="datetime-local"
                        value={editDeadline}
                        onChange={(event) => setEditDeadline(event.target.value)}
                        disabled={isSavingEdit}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-opp-category-id"
                        className="text-sm font-medium text-foreground"
                      >
                        Category ID
                      </label>
                      <Input
                        id="edit-opp-category-id"
                        value={editCategoryId}
                        onChange={(event) => setEditCategoryId(event.target.value)}
                        maxLength={64}
                        disabled={isSavingEdit}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="edit-opp-remote"
                      checked={editIsRemote}
                      onCheckedChange={(checked) => setEditIsRemote(checked === true)}
                      disabled={isSavingEdit}
                    />
                    <label
                      htmlFor="edit-opp-remote"
                      className="text-sm font-medium text-foreground"
                    >
                      Remote-friendly opportunity
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" disabled={isSavingEdit}>
                      {isSavingEdit ? 'Saving Changes...' : 'Save Changes'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingOpp(null);
                        setEditError(null);
                      }}
                      disabled={isSavingEdit}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {detailOpp ? (
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="th-h2">{detailOpp.title}</CardTitle>
                    <Badge variant={STATUS_BADGE_META[detailOpp.status].variant}>
                      {STATUS_BADGE_META[detailOpp.status].label}
                    </Badge>
                    <Badge variant="outline">{formatOpportunityType(detailOpp.type)}</Badge>
                  </div>
                  <CardDescription>
                    {detailOpp.organizationName} · Created by {detailOpp.createdByFullName} ·
                    Version {detailOpp.version}
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDetailOpp(null)}
                >
                  Close Details
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {isLoadingDetail ? (
                  <LoadingIndicator showLabel label="Refreshing details..." />
                ) : null}
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Description
                  </p>
                  <p className="text-sm text-foreground">{detailOpp.description}</p>
                </div>
                {detailOpp.requirements ? (
                  <div className="space-y-1">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Requirements
                    </p>
                    <p className="text-sm text-foreground">{detailOpp.requirements}</p>
                  </div>
                ) : null}
                <div className="grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <p className="th-caption">Location</p>
                    <p className="font-medium text-foreground">
                      {detailOpp.location || (detailOpp.isRemote ? 'Remote' : 'Unspecified')}
                      {detailOpp.location && detailOpp.isRemote ? ' (Remote available)' : ''}
                    </p>
                  </div>
                  <div>
                    <p className="th-caption">Compensation</p>
                    <p className="font-medium text-foreground">
                      {detailOpp.compensationText || 'Not specified'}
                    </p>
                  </div>
                  <div>
                    <p className="th-caption">Deadline</p>
                    <p className="font-medium text-foreground">
                      {formatUtcTimestamp(detailOpp.deadlineAt)}
                    </p>
                  </div>
                  <div>
                    <p className="th-caption">Published / Closed</p>
                    <p className="font-medium text-foreground">
                      {detailOpp.closedAt
                        ? `Closed: ${formatUtcTimestamp(detailOpp.closedAt)}`
                        : detailOpp.publishedAt
                          ? `Published: ${formatUtcTimestamp(detailOpp.publishedAt)}`
                          : 'Not yet published'}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Filters */}
          <Card>
            <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="filter-opp-status"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Filter by Status
                </label>
                <select
                  id="filter-opp-status"
                  value={statusFilter}
                  onChange={(event) => {
                    setOppsState({ status: 'loading' });
                    setStatusFilter(event.target.value as OpportunityStatus | 'ALL');
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <option value="ALL">All Statuses</option>
                  {OPPORTUNITY_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="filter-opp-type"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Filter by Type
                </label>
                <select
                  id="filter-opp-type"
                  value={typeFilter}
                  onChange={(event) => {
                    setOppsState({ status: 'loading' });
                    setTypeFilter(event.target.value as OpportunityType | 'ALL');
                    setPage(1);
                  }}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <option value="ALL">All Types</option>
                  {OPPORTUNITY_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>

          {oppsState.status === 'loading' ? (
            <Card>
              <CardHeader>
                <LoadingIndicator showLabel label="Loading opportunities..." />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ) : null}

          {oppsState.status === 'forbidden' ? (
            <ErrorState title="Access denied" message={oppsState.message} />
          ) : null}

          {oppsState.status === 'error' ? (
            <ErrorState
              title="Unable to load opportunities"
              message={oppsState.message}
              onRetry={handleRetryOpps}
            />
          ) : null}

          {oppsState.status === 'ready' ? (
            oppsState.data.opportunities.length === 0 ? (
              <EmptyState
                icon={<Briefcase className="h-5 w-5" />}
                title="No opportunities found"
                description="No opportunities match the selected organization and filters yet."
              />
            ) : (
              <div className="space-y-4">
                <div className="space-y-3">
                  {oppsState.data.opportunities.map((opp) => {
                    const statusMeta = STATUS_BADGE_META[opp.status];
                    const isRowPending = pendingActionId === opp.id;
                    const canPublish =
                      canManageSelectedOrg &&
                      isOrgVerified &&
                      (opp.status === 'DRAFT' || opp.status === 'PAUSED');
                    const canPause = canManageSelectedOrg && opp.status === 'OPEN';
                    const canClose = canManageSelectedOrg && opp.status !== 'CLOSED';
                    const canEdit = canManageSelectedOrg && opp.status !== 'CLOSED';

                    return (
                      <Card key={opp.id}>
                        <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="th-h3 break-words">{opp.title}</h2>
                              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                              <Badge variant="outline">{formatOpportunityType(opp.type)}</Badge>
                            </div>
                            <p className="th-caption">
                              {opp.location || (opp.isRemote ? 'Remote' : 'Location flexible')}
                              {opp.compensationText ? ` · ${opp.compensationText}` : ''} · Version{' '}
                              {opp.version}
                            </p>
                            <p className="th-caption">
                              Deadline: {formatUtcTimestamp(opp.deadlineAt)} · Updated:{' '}
                              {formatUtcTimestamp(opp.updatedAt)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void handleViewDetails(opp.id)}
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              View Details
                            </Button>

                            {canEdit ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isRowPending}
                                onClick={() => openEditForm(opp)}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                            ) : null}

                            {canManageSelectedOrg &&
                            (opp.status === 'DRAFT' || opp.status === 'PAUSED') ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={!canPublish || isRowPending}
                                onClick={() => void handleLifecycleAction(opp, 'publish')}
                              >
                                <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                {isRowPending ? 'Updating...' : 'Publish'}
                              </Button>
                            ) : null}

                            {canPause ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isRowPending}
                                onClick={() => void handleLifecycleAction(opp, 'pause')}
                              >
                                <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                {isRowPending ? 'Updating...' : 'Pause'}
                              </Button>
                            ) : null}

                            {canClose ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isRowPending}
                                onClick={() => setOppToClose(opp)}
                              >
                                Close
                              </Button>
                            ) : null}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>

                {oppsState.data.pagination.totalPages > 1 ? (
                  <div className="flex items-center justify-between rounded-md border border-border bg-card px-4 py-3 text-sm">
                    <span className="th-caption">
                      Page {oppsState.data.pagination.page} of{' '}
                      {oppsState.data.pagination.totalPages} ({oppsState.data.pagination.total}{' '}
                      total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={oppsState.data.pagination.page <= 1}
                        onClick={() => {
                          setOppsState({ status: 'loading' });
                          setPage(oppsState.data.pagination.page - 1);
                        }}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          oppsState.data.pagination.page >= oppsState.data.pagination.totalPages
                        }
                        onClick={() => {
                          setOppsState({ status: 'loading' });
                          setPage(oppsState.data.pagination.page + 1);
                        }}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          ) : null}
        </div>
      ) : null}

      <Dialog
        open={oppToClose !== null}
        onOpenChange={(open) => {
          if (!open && !isClosing) {
            setOppToClose(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close Opportunity</DialogTitle>
            <DialogDescription>
              {oppToClose
                ? `Close "${oppToClose.title}"? Closed opportunities cannot be edited or reopened.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOppToClose(null)}
              disabled={isClosing}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleConfirmClose()} disabled={isClosing}>
              {isClosing ? 'Closing...' : 'Confirm Close'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function RecruiterOpportunitiesManager() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <RoleGuard
        roles={['RECRUITER']}
        permissions={['recruiter:manage_org', 'opportunity:manage_self']}
      >
        <RecruiterOpportunitiesContent />
      </RoleGuard>
    </main>
  );
}
