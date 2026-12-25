'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { AppShell } from '@/components/layout/app-shell';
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
import {
  type CompetitionRubricListResponse,
  createAdminCompetitionCriterion,
  deactivateAdminCompetitionCriterion,
  type EvaluationCriterionItem,
  listAdminCompetitionCriteria,
  updateAdminCompetitionCriterion,
} from '@/lib/competitions-admin-api';
import { ApiError, getErrorMessage } from '@/lib/errors';

export interface AdminRubricManagerProps {
  competitionId: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CompetitionRubricListResponse };

interface CriterionFormValues {
  name: string;
  description: string;
  maxScore: string;
  weightBps: string;
  sortOrder: string;
  isRequired: boolean;
}

const EMPTY_FORM: CriterionFormValues = {
  name: '',
  description: '',
  maxScore: '100',
  weightBps: '2500',
  sortOrder: '0',
  isRequired: true,
};

const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_SCORE_LIMIT = 1000;
const MAX_WEIGHT_BPS = 10000;

function validateCriterionForm(values: CriterionFormValues): {
  payload?: {
    name: string;
    description: string | null;
    maxScore: number;
    weightBps: number;
    sortOrder: number;
    isRequired: boolean;
  };
  error: string | null;
} {
  const name = values.name.trim();
  if (name.length < 1) {
    return { error: 'Criterion name is required.' };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return { error: `Criterion name must not exceed ${MAX_NAME_LENGTH} characters.` };
  }

  const trimmedDescription = values.description.trim();
  if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
    return { error: `Description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.` };
  }

  const maxScore = Number(values.maxScore.trim());
  if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > MAX_SCORE_LIMIT) {
    return { error: `Max score must be a whole number between 1 and ${MAX_SCORE_LIMIT}.` };
  }

  const weightBps = Number(values.weightBps.trim());
  if (!Number.isInteger(weightBps) || weightBps < 1 || weightBps > MAX_WEIGHT_BPS) {
    return { error: `Weight must be a whole number between 1 and ${MAX_WEIGHT_BPS} bps.` };
  }

  const sortOrder = values.sortOrder.trim() === '' ? 0 : Number(values.sortOrder.trim());
  if (!Number.isInteger(sortOrder) || sortOrder < 0) {
    return { error: 'Sort order must be a non-negative whole number.' };
  }

  return {
    payload: {
      name,
      description: trimmedDescription.length > 0 ? trimmedDescription : null,
      maxScore,
      weightBps,
      sortOrder,
      isRequired: values.isRequired,
    },
    error: null,
  };
}

function AdminRubricContent({ competitionId }: AdminRubricManagerProps) {
  const [state, setState] = React.useState<ViewState>({ status: 'loading' });
  const [notice, setNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingCriterion, setEditingCriterion] = React.useState<EvaluationCriterionItem | null>(
    null,
  );
  const [formValues, setFormValues] = React.useState<CriterionFormValues>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  const [deactivateTarget, setDeactivateTarget] = React.useState<EvaluationCriterionItem | null>(
    null,
  );
  const [isDeactivating, setIsDeactivating] = React.useState(false);

  const fetchCriteria = React.useCallback(async () => {
    try {
      const data = await listAdminCompetitionCriteria(competitionId);
      setState({ status: 'ready', data });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 403) {
        setState({ status: 'forbidden', message: getErrorMessage(error) });
        return;
      }
      if (error instanceof ApiError && error.statusCode === 404) {
        setState({ status: 'not_found', message: getErrorMessage(error) });
        return;
      }
      setState({ status: 'error', message: getErrorMessage(error) });
    }
  }, [competitionId]);

  React.useEffect(() => {
    let cancelled = false;
    listAdminCompetitionCriteria(competitionId)
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          if (error instanceof ApiError && error.statusCode === 403) {
            setState({ status: 'forbidden', message: getErrorMessage(error) });
            return;
          }
          if (error instanceof ApiError && error.statusCode === 404) {
            setState({ status: 'not_found', message: getErrorMessage(error) });
            return;
          }
          setState({ status: 'error', message: getErrorMessage(error) });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [competitionId]);

  const handleRetry = React.useCallback(() => {
    setState({ status: 'loading' });
    void fetchCriteria();
  }, [fetchCriteria]);

  const handleOpenCreate = React.useCallback(() => {
    setEditingCriterion(null);
    setFormValues(EMPTY_FORM);
    setFormError(null);
    setNotice(null);
    setActionError(null);
    setFormOpen(true);
  }, []);

  const handleOpenEdit = React.useCallback((criterion: EvaluationCriterionItem) => {
    setEditingCriterion(criterion);
    setFormValues({
      name: criterion.name,
      description: criterion.description ?? '',
      maxScore: String(criterion.maxScore),
      weightBps: String(criterion.weightBps),
      sortOrder: String(criterion.sortOrder),
      isRequired: criterion.isRequired,
    });
    setFormError(null);
    setNotice(null);
    setActionError(null);
    setFormOpen(true);
  }, []);

  const handleCloseForm = React.useCallback(() => {
    if (isSaving) return;
    setFormOpen(false);
    setFormError(null);
  }, [isSaving]);

  const handleSubmitForm = React.useCallback(async () => {
    if (isSaving || isDeactivating || state.status !== 'ready' || state.data.isFrozen) {
      return;
    }

    const validated = validateCriterionForm(formValues);
    if (validated.error || !validated.payload) {
      setFormError(validated.error ?? 'Please check your rubric criterion inputs.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    setNotice(null);
    setActionError(null);

    try {
      if (editingCriterion) {
        const result = await updateAdminCompetitionCriterion(
          competitionId,
          editingCriterion.id,
          validated.payload,
        );
        setFormOpen(false);
        setEditingCriterion(null);
        setNotice(`Criterion "${result.criterion.name}" updated.`);
      } else {
        const result = await createAdminCompetitionCriterion(competitionId, validated.payload);
        setFormOpen(false);
        setFormValues(EMPTY_FORM);
        setNotice(`Criterion "${result.criterion.name}" created.`);
      }
      await fetchCriteria();
    } catch (error) {
      setFormError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await fetchCriteria();
      }
    } finally {
      setIsSaving(false);
    }
  }, [competitionId, editingCriterion, fetchCriteria, formValues, isDeactivating, isSaving, state]);

  const handleConfirmDeactivate = React.useCallback(async () => {
    if (
      isDeactivating ||
      isSaving ||
      !deactivateTarget ||
      state.status !== 'ready' ||
      state.data.isFrozen
    ) {
      return;
    }

    setIsDeactivating(true);
    setActionError(null);
    setNotice(null);

    try {
      const result = await deactivateAdminCompetitionCriterion(competitionId, deactivateTarget.id);
      setDeactivateTarget(null);
      setNotice(`Criterion "${result.criterion.name}" deactivated.`);
      await fetchCriteria();
    } catch (error) {
      setDeactivateTarget(null);
      setActionError(getErrorMessage(error));
      if (error instanceof ApiError && error.statusCode === 409) {
        await fetchCriteria();
      }
    } finally {
      setIsDeactivating(false);
    }
  }, [competitionId, deactivateTarget, fetchCriteria, isDeactivating, isSaving, state]);

  const isFrozen = state.status === 'ready' && state.data.isFrozen;

  return (
    <div className="space-y-6">
      <div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/admin/competitions">Back to Admin Competitions</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Competition Administration
          </span>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="th-h1">Evaluation Rubric</CardTitle>
            {state.status === 'ready' ? (
              <Badge variant={isFrozen ? 'default' : 'outline'}>
                {isFrozen ? 'FROZEN' : 'EDITABLE'}
              </Badge>
            ) : null}
          </div>
          {state.status === 'ready' ? (
            <CardDescription>
              Competition ID: <span className="font-mono">{state.data.competitionId}</span> · Total
              active weight:{' '}
              <span className="font-mono">
                {state.data.totalActiveWeightBps} bps (
                {(state.data.totalActiveWeightBps / 100).toFixed(2)}%)
              </span>
            </CardDescription>
          ) : (
            <CardDescription>
              Manage evaluation criteria, maximum scores, and rubric weights.
            </CardDescription>
          )}
        </CardHeader>
        {state.status === 'ready' ? (
          <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-xs text-muted-foreground">
              {isFrozen
                ? 'Evaluation rubric is frozen after the first judge assignment.'
                : 'Active criteria can be added, edited, or deactivated before the first judge assignment.'}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFrozen || isSaving || isDeactivating}
              onClick={handleOpenCreate}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Criterion
            </Button>
          </CardContent>
        ) : null}
      </Card>

      {notice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
        >
          {actionError}
        </div>
      ) : null}

      {state.status === 'loading' ? (
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading rubric criteria..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : null}

      {state.status === 'forbidden' ? (
        <ErrorState title="Access denied" message={state.message} onRetry={handleRetry} />
      ) : null}

      {state.status === 'not_found' ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Competition not found"
          description={state.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/admin/competitions">Return to Admin Competitions</Link>
            </Button>
          }
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState title="Unable to load rubric" message={state.message} onRetry={handleRetry} />
      ) : null}

      {state.status === 'ready' && state.data.criteria.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="No rubric criteria yet"
          description="Add evaluation criteria to define how judges score submissions."
        />
      ) : null}

      {state.status === 'ready' && state.data.criteria.length > 0 ? (
        <div className="space-y-3">
          {state.data.criteria.map((criterion) => (
            <Card key={criterion.id}>
              <CardHeader className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={criterion.isActive ? 'default' : 'outline'}>
                      {criterion.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                    <Badge variant="outline">
                      {criterion.isRequired ? 'REQUIRED' : 'OPTIONAL'}
                    </Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      Order {criterion.sortOrder}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">
                    Max {criterion.maxScore} · {criterion.weightBps} bps (
                    {(criterion.weightBps / 100).toFixed(2)}%)
                  </span>
                </div>
                <CardTitle className="th-h3">{criterion.name}</CardTitle>
                {criterion.description ? (
                  <CardDescription className="whitespace-pre-line">
                    {criterion.description}
                  </CardDescription>
                ) : null}
              </CardHeader>
              {criterion.isActive && !isFrozen ? (
                <CardContent className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSaving || isDeactivating}
                    onClick={() => handleOpenEdit(criterion)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSaving || isDeactivating}
                    onClick={() => {
                      setActionError(null);
                      setNotice(null);
                      setDeactivateTarget(criterion);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Deactivate
                  </Button>
                </CardContent>
              ) : null}
            </Card>
          ))}
        </div>
      ) : null}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseForm();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCriterion ? 'Edit Evaluation Criterion' : 'Add Evaluation Criterion'}
            </DialogTitle>
            <DialogDescription>
              Configure scoring bounds and weight in basis points (10000 bps = 100%).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="criterion-name" className="text-xs font-medium text-foreground">
                Name (required, 1–120 characters)
              </label>
              <Input
                id="criterion-name"
                value={formValues.name}
                maxLength={MAX_NAME_LENGTH}
                disabled={isSaving}
                placeholder="e.g. Technical Execution"
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, name: event.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="criterion-description"
                className="text-xs font-medium text-foreground"
              >
                Description (optional, max 2000 characters)
              </label>
              <Textarea
                id="criterion-description"
                value={formValues.description}
                maxLength={MAX_DESCRIPTION_LENGTH}
                disabled={isSaving}
                placeholder="Guidance for judges evaluating this criterion"
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, description: event.target.value }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="criterion-max-score"
                  className="text-xs font-medium text-foreground"
                >
                  Max score (1–1000)
                </label>
                <Input
                  id="criterion-max-score"
                  type="number"
                  min={1}
                  max={MAX_SCORE_LIMIT}
                  value={formValues.maxScore}
                  disabled={isSaving}
                  onChange={(event) =>
                    setFormValues((prev) => ({ ...prev, maxScore: event.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="criterion-weight-bps"
                  className="text-xs font-medium text-foreground"
                >
                  Weight bps (1–10000)
                </label>
                <Input
                  id="criterion-weight-bps"
                  type="number"
                  min={1}
                  max={MAX_WEIGHT_BPS}
                  value={formValues.weightBps}
                  disabled={isSaving}
                  onChange={(event) =>
                    setFormValues((prev) => ({ ...prev, weightBps: event.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="criterion-sort-order"
                  className="text-xs font-medium text-foreground"
                >
                  Sort order (&gt;= 0)
                </label>
                <Input
                  id="criterion-sort-order"
                  type="number"
                  min={0}
                  value={formValues.sortOrder}
                  disabled={isSaving}
                  onChange={(event) =>
                    setFormValues((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="criterion-is-required"
                checked={formValues.isRequired}
                disabled={isSaving}
                onCheckedChange={(checked) =>
                  setFormValues((prev) => ({ ...prev, isRequired: checked === true }))
                }
              />
              <label htmlFor="criterion-is-required" className="text-xs text-foreground">
                Required for score finalization
              </label>
            </div>

            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {formError}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSaving} onClick={handleCloseForm}>
              Cancel
            </Button>
            <Button type="button" disabled={isSaving} onClick={() => void handleSubmitForm()}>
              {isSaving
                ? editingCriterion
                  ? 'Saving...'
                  : 'Creating...'
                : editingCriterion
                  ? 'Save Changes'
                  : 'Create Criterion'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isDeactivating) setDeactivateTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Criterion Deactivation</DialogTitle>
            <DialogDescription>
              Deactivate &ldquo;{deactivateTarget?.name}&rdquo;? Deactivated criteria cannot be
              edited or used for new score drafts.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isDeactivating}
              onClick={() => setDeactivateTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isDeactivating}
              onClick={() => void handleConfirmDeactivate()}
            >
              {isDeactivating ? 'Deactivating...' : 'Confirm Deactivation'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminRubricManager({ competitionId }: AdminRubricManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard
          roles={['ADMIN', 'SUPER_ADMIN']}
          permissions={['admin:access', 'competition:manage']}
        >
          <AdminRubricContent competitionId={competitionId} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
