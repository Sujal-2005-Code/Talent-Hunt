'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, FileText, Lock, ShieldAlert, Trash2, Trophy, Upload, X } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { AppShell } from '@/components/layout/app-shell';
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
import {
  getPublicCompetitionBySlug,
  type PublicCompetitionDetails,
} from '@/lib/competitions-public-api';
import {
  getMyRegistrations,
  type IndividualRegistrationSummary,
  type MyRegistrationsResponse,
} from '@/lib/competitions-registration-api';

type TeamMembershipSummary = MyRegistrationsResponse['teamMemberships'][number];
import {
  attachSubmissionMedia,
  createSubmissionDraft,
  detachSubmissionMedia,
  getMySubmission,
  type SubmissionDraftResponse,
  submitSubmissionDraft,
  updateSubmissionDraft,
} from '@/lib/competitions-submissions-api';
import { ApiError, getErrorMessage } from '@/lib/errors';
import {
  fetchMediaCapabilities,
  formatBytesCompact,
  type MediaAssetData,
  type MediaCapabilitiesData,
  uploadSignedMediaAsset,
  validateClientMediaFile,
} from '@/lib/media-upload';

export interface IndividualSubmissionManagerProps {
  slug: string;
}

const MAX_TITLE_LENGTH = 160;
const MAX_SUMMARY_LENGTH = 500;
const MAX_DESCRIPTION_LENGTH = 8000;
const MAX_EXTERNAL_LINKS = 5;
const MAX_EXTERNAL_LINK_LENGTH = 500;
const MAX_MEDIA_ATTACHMENTS = 10;
const MAX_MEDIA_CAPTION_LENGTH = 300;

type SubmissionUploadCategory =
  'PORTFOLIO_PHOTO' | 'PORTFOLIO_ARTWORK' | 'GENERAL_TALENT' | 'PORTFOLIO_VIDEO';

const SUBMISSION_MEDIA_CATEGORY_LABELS: ReadonlyArray<{
  value: SubmissionUploadCategory;
  label: string;
}> = [
  { value: 'PORTFOLIO_PHOTO', label: 'Photo' },
  { value: 'PORTFOLIO_ARTWORK', label: 'Artwork' },
  { value: 'GENERAL_TALENT', label: 'General Talent' },
  { value: 'PORTFOLIO_VIDEO', label: 'Video' },
];

interface PendingAttachState {
  asset: MediaAssetData;
  caption: string | null;
  statusUnknown: boolean;
}

function isSubmissionEditableAt(
  competition: PublicCompetitionDetails,
  submission: SubmissionDraftResponse | null,
  nowMs: number,
): boolean {
  if (!submission || submission.status !== 'DRAFT') {
    return false;
  }
  if (submission.reopenUntil !== null) {
    const reopenUntilMs = new Date(submission.reopenUntil).getTime();
    const judgingStartMs = new Date(competition.judgingStart).getTime();
    return (
      !Number.isNaN(reopenUntilMs) &&
      !Number.isNaN(judgingStartMs) &&
      nowMs < reopenUntilMs &&
      nowMs < judgingStartMs
    );
  }
  const compStartMs = new Date(competition.competitionStart).getTime();
  const subEndMs = new Date(competition.submissionEnd).getTime();
  return (
    !Number.isNaN(compStartMs) &&
    !Number.isNaN(subEndMs) &&
    nowMs >= compStartMs &&
    nowMs < subEndMs
  );
}

interface FormValues {
  title: string;
  summary: string;
  description: string;
  externalLinksText: string;
}

const EMPTY_FORM: FormValues = {
  title: '',
  summary: '',
  description: '',
  externalLinksText: '',
};

type SubmissionAccess =
  | {
      kind: 'INDIVIDUAL';
      registration: IndividualRegistrationSummary;
      canManageTextAndSubmit: boolean;
      canAttachMedia: boolean;
      canDetachMedia: boolean;
    }
  | {
      kind: 'TEAM';
      teamMembership: TeamMembershipSummary;
      isLeader: boolean;
      canManageTextAndSubmit: boolean;
      canAttachMedia: boolean;
      canDetachMedia: boolean;
    };

type LoadState =
  | { status: 'loading' }
  | { status: 'unavailable'; title: string; message: string }
  | { status: 'ineligible'; title: string; message: string; competition?: PublicCompetitionDetails }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      competition: PublicCompetitionDetails;
      access: SubmissionAccess;
      submission: SubmissionDraftResponse | null;
      evaluatedAtMs: number;
    };

function formatUtcTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function selectCompetitionRegistration(
  registrations: IndividualRegistrationSummary[],
  competition: PublicCompetitionDetails,
): IndividualRegistrationSummary | null {
  const matching = registrations.filter(
    (item) => item.competition.id === competition.id || item.competition.slug === competition.slug,
  );
  if (matching.length === 0) {
    return null;
  }
  return matching.find((item) => item.status === 'REGISTERED') ?? matching[0] ?? null;
}

function selectCompetitionTeamMembership(
  memberships: TeamMembershipSummary[],
  competition: PublicCompetitionDetails,
): TeamMembershipSummary | null {
  const matching = memberships.filter(
    (item) =>
      item.team.competition.id === competition.id ||
      item.team.competition.slug === competition.slug,
  );
  if (matching.length === 0) {
    return null;
  }
  return (
    matching.find((item) => item.status === 'ACCEPTED' && item.team.status === 'REGISTERED') ??
    matching.find((item) => item.status === 'ACCEPTED') ??
    matching[0] ??
    null
  );
}

type SubmissionAccessResolution =
  | { eligible: true; access: SubmissionAccess }
  | { eligible: false; title: string; message: string };

function resolveSubmissionAccess(
  competition: PublicCompetitionDetails,
  registrations: MyRegistrationsResponse,
): SubmissionAccessResolution {
  if (competition.status !== 'PUBLISHED' && competition.status !== 'COMPLETED') {
    return {
      eligible: false,
      title: 'Submission workspace unavailable',
      message: `Submissions can only be accessed while the competition is PUBLISHED or COMPLETED (current status: ${competition.status}).`,
    };
  }

  const isCompleted = competition.status === 'COMPLETED';

  const individualReg = selectCompetitionRegistration(
    registrations.individualRegistrations,
    competition,
  );
  const teamMembership = selectCompetitionTeamMembership(
    registrations.teamMemberships,
    competition,
  );

  if (competition.participationMode === 'INDIVIDUAL') {
    if (!individualReg || individualReg.status !== 'REGISTERED') {
      return {
        eligible: false,
        title: 'Active registration required',
        message:
          individualReg?.status === 'DISQUALIFIED'
            ? 'Your participation in this competition is disqualified and cannot manage submissions.'
            : 'An active individual registration is required before managing a submission.',
      };
    }

    return {
      eligible: true,
      access: {
        kind: 'INDIVIDUAL',
        registration: individualReg,
        canManageTextAndSubmit: !isCompleted,
        canAttachMedia: !isCompleted,
        canDetachMedia: !isCompleted,
      },
    };
  }

  if (competition.participationMode === 'TEAM') {
    if (
      !teamMembership ||
      teamMembership.status !== 'ACCEPTED' ||
      teamMembership.team.status !== 'REGISTERED'
    ) {
      return {
        eligible: false,
        title: 'Registered team required',
        message:
          'An accepted membership in a registered team is required before managing a team submission.',
      };
    }

    const isLeader = teamMembership.role === 'LEADER';
    return {
      eligible: true,
      access: {
        kind: 'TEAM',
        teamMembership,
        isLeader,
        canManageTextAndSubmit: !isCompleted && isLeader,
        canAttachMedia: !isCompleted,
        canDetachMedia: !isCompleted && isLeader,
      },
    };
  }

  if (competition.participationMode === 'BOTH') {
    if (teamMembership && teamMembership.status === 'ACCEPTED') {
      if (teamMembership.team.status !== 'REGISTERED') {
        return {
          eligible: false,
          title: 'Registered team required',
          message:
            'An accepted membership in a registered team is required before managing a team submission.',
        };
      }

      const isLeader = teamMembership.role === 'LEADER';
      return {
        eligible: true,
        access: {
          kind: 'TEAM',
          teamMembership,
          isLeader,
          canManageTextAndSubmit: !isCompleted && isLeader,
          canAttachMedia: !isCompleted,
          canDetachMedia: !isCompleted && isLeader,
        },
      };
    }

    if (individualReg?.status === 'REGISTERED') {
      return {
        eligible: true,
        access: {
          kind: 'INDIVIDUAL',
          registration: individualReg,
          canManageTextAndSubmit: !isCompleted,
          canAttachMedia: !isCompleted,
          canDetachMedia: !isCompleted,
        },
      };
    }

    return {
      eligible: false,
      title: 'Active registration required',
      message:
        individualReg?.status === 'DISQUALIFIED'
          ? 'Your participation in this competition is disqualified and cannot manage submissions.'
          : 'An active individual registration or accepted membership in a registered team is required before managing a submission.',
    };
  }

  return {
    eligible: false,
    title: 'Submission workspace unavailable',
    message: 'Submissions are not supported for this competition participation mode.',
  };
}

function formValuesFromSubmission(submission: SubmissionDraftResponse | null): FormValues {
  if (!submission) {
    return EMPTY_FORM;
  }
  return {
    title: submission.title,
    summary: submission.summary,
    description: submission.description ?? '',
    externalLinksText: submission.externalLinks.join('\n'),
  };
}

function parseExternalLinks(text: string): { links: string[]; error: string | null } {
  const rawLines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const uniqueLinks: string[] = [];
  const seen = new Set<string>();
  for (const line of rawLines) {
    if (line.length > MAX_EXTERNAL_LINK_LENGTH) {
      return {
        links: [],
        error: `Each external link must not exceed ${MAX_EXTERNAL_LINK_LENGTH} characters.`,
      };
    }
    let parsed: URL;
    try {
      parsed = new URL(line);
    } catch {
      return { links: [], error: 'Each external link must be a valid HTTPS URL.' };
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return { links: [], error: 'Each external link must use HTTPS.' };
    }
    if (!seen.has(line)) {
      seen.add(line);
      uniqueLinks.push(line);
    }
  }

  if (uniqueLinks.length > MAX_EXTERNAL_LINKS) {
    return {
      links: [],
      error: `A submission may include at most ${MAX_EXTERNAL_LINKS} external links.`,
    };
  }

  return { links: uniqueLinks, error: null };
}

function validateAndNormalizeForm(values: FormValues): {
  payload?: {
    title: string;
    summary: string;
    description: string | null;
    externalLinks: string[];
  };
  error: string | null;
} {
  const title = values.title.trim();
  if (title.length < 1) {
    return { error: 'Title is required.' };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { error: `Title must not exceed ${MAX_TITLE_LENGTH} characters.` };
  }

  const summary = values.summary.trim();
  if (summary.length < 1) {
    return { error: 'Summary is required.' };
  }
  if (summary.length > MAX_SUMMARY_LENGTH) {
    return { error: `Summary must not exceed ${MAX_SUMMARY_LENGTH} characters.` };
  }

  const trimmedDescription = values.description.trim();
  if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
    return { error: `Description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.` };
  }

  const linksResult = parseExternalLinks(values.externalLinksText);
  if (linksResult.error) {
    return { error: linksResult.error };
  }

  return {
    payload: {
      title,
      summary,
      description: trimmedDescription.length > 0 ? trimmedDescription : null,
      externalLinks: linksResult.links,
    },
    error: null,
  };
}

function areFormValuesEqual(a: FormValues, b: FormValues): boolean {
  const aLinks = a.externalLinksText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const bLinks = b.externalLinksText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return (
    a.title.trim() === b.title.trim() &&
    a.summary.trim() === b.summary.trim() &&
    a.description.trim() === b.description.trim() &&
    aLinks.length === bLinks.length &&
    aLinks.every((val, idx) => val === bLinks[idx])
  );
}

function IndividualSubmissionContent({ slug }: IndividualSubmissionManagerProps) {
  const [loadState, setLoadState] = React.useState<LoadState>({ status: 'loading' });
  const [formValues, setFormValues] = React.useState<FormValues>(EMPTY_FORM);
  const [savedFormValues, setSavedFormValues] = React.useState<FormValues>(EMPTY_FORM);
  const [isMutating, setIsMutating] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [actionNotice, setActionNotice] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const [capabilities, setCapabilities] = React.useState<MediaCapabilitiesData | null>(null);
  const [mediaCategory, setMediaCategory] =
    React.useState<SubmissionUploadCategory>('PORTFOLIO_PHOTO');
  const [mediaCaption, setMediaCaption] = React.useState('');
  const [isUploadingMedia, setIsUploadingMedia] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [isMutatingMedia, setIsMutatingMedia] = React.useState(false);
  const [removingMediaId, setRemovingMediaId] = React.useState<string | null>(null);
  const [pendingAttach, setPendingAttach] = React.useState<PendingAttachState | null>(null);
  const [mediaError, setMediaError] = React.useState<string | null>(null);
  const uploadCancelRef = React.useRef<(() => void) | null>(null);

  const loadWorkspace = React.useCallback(
    async (options?: { preserveForm?: boolean; preserveNotice?: boolean }) => {
      if (!options?.preserveNotice) {
        setActionNotice(null);
      }

      let competition: PublicCompetitionDetails;
      try {
        competition = await getPublicCompetitionBySlug(slug);
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 404) {
          setLoadState({
            status: 'unavailable',
            title: 'Competition not found',
            message: 'This competition could not be found or is not publicly available.',
          });
          return;
        }
        setLoadState({ status: 'error', message: getErrorMessage(error) });
        return;
      }

      let registrations;
      try {
        registrations = await getMyRegistrations();
      } catch (error) {
        setLoadState({ status: 'error', message: getErrorMessage(error) });
        return;
      }

      const accessResolution = resolveSubmissionAccess(competition, registrations);
      if (!accessResolution.eligible) {
        setLoadState({
          status: 'ineligible',
          title: accessResolution.title,
          message: accessResolution.message,
          competition,
        });
        return;
      }

      let submission: SubmissionDraftResponse | null = null;
      try {
        submission = await getMySubmission(slug);
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 404) {
          submission = null;
        } else {
          setLoadState({ status: 'error', message: getErrorMessage(error) });
          return;
        }
      }

      const nextCaps = await fetchMediaCapabilities().catch(() => null);
      if (nextCaps) {
        setCapabilities(nextCaps);
      }

      const nextSaved = formValuesFromSubmission(submission);
      setSavedFormValues(nextSaved);
      if (!options?.preserveForm) {
        setFormValues(nextSaved);
      }
      setLoadState({
        status: 'ready',
        competition,
        access: accessResolution.access,
        submission,
        evaluatedAtMs: Date.now(),
      });
    },
    [slug],
  );

  React.useEffect(() => {
    let cancelled = false;

    async function runInitialLoad() {
      let competition: PublicCompetitionDetails;
      try {
        competition = await getPublicCompetitionBySlug(slug);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.statusCode === 404) {
          setLoadState({
            status: 'unavailable',
            title: 'Competition not found',
            message: 'This competition could not be found or is not publicly available.',
          });
          return;
        }
        setLoadState({ status: 'error', message: getErrorMessage(error) });
        return;
      }

      let registrations;
      try {
        registrations = await getMyRegistrations();
      } catch (error) {
        if (!cancelled) {
          setLoadState({ status: 'error', message: getErrorMessage(error) });
        }
        return;
      }

      if (cancelled) return;

      const accessResolution = resolveSubmissionAccess(competition, registrations);
      if (!accessResolution.eligible) {
        setLoadState({
          status: 'ineligible',
          title: accessResolution.title,
          message: accessResolution.message,
          competition,
        });
        return;
      }

      let submission: SubmissionDraftResponse | null = null;
      try {
        submission = await getMySubmission(slug);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.statusCode === 404) {
          submission = null;
        } else {
          setLoadState({ status: 'error', message: getErrorMessage(error) });
          return;
        }
      }

      if (cancelled) return;

      const nextCaps = await fetchMediaCapabilities().catch(() => null);
      if (cancelled) return;
      if (nextCaps) {
        setCapabilities(nextCaps);
      }

      const nextSaved = formValuesFromSubmission(submission);
      setSavedFormValues(nextSaved);
      setFormValues(nextSaved);
      setLoadState({
        status: 'ready',
        competition,
        access: accessResolution.access,
        submission,
        evaluatedAtMs: Date.now(),
      });
    }

    void runInitialLoad();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleRetry = React.useCallback(() => {
    setActionError(null);
    setLoadState({ status: 'loading' });
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleSaveDraft = React.useCallback(async () => {
    if (
      isMutating ||
      isUploadingMedia ||
      isMutatingMedia ||
      loadState.status !== 'ready' ||
      !loadState.access.canManageTextAndSubmit
    ) {
      return;
    }

    const validated = validateAndNormalizeForm(formValues);
    if (validated.error || !validated.payload) {
      setActionError(validated.error ?? 'Please check your submission inputs.');
      return;
    }

    setIsMutating(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const saved =
        loadState.submission === null
          ? await createSubmissionDraft(slug, validated.payload)
          : await updateSubmissionDraft(slug, validated.payload);

      const synced = formValuesFromSubmission(saved);
      setSavedFormValues(synced);
      setFormValues(synced);
      setLoadState({
        ...loadState,
        submission: saved,
        evaluatedAtMs: Date.now(),
      });
      setActionNotice(
        loadState.submission === null ? 'Submission draft created.' : 'Submission draft saved.',
      );
    } catch (error) {
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveForm: true, preserveNotice: true });
    } finally {
      setIsMutating(false);
    }
  }, [formValues, isMutating, isMutatingMedia, isUploadingMedia, loadState, loadWorkspace, slug]);

  const handleConfirmSubmit = React.useCallback(async () => {
    if (
      isMutating ||
      isUploadingMedia ||
      isMutatingMedia ||
      pendingAttach !== null ||
      loadState.status !== 'ready' ||
      !loadState.access.canManageTextAndSubmit ||
      !loadState.submission
    ) {
      return;
    }

    setIsMutating(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const result = await submitSubmissionDraft(slug);
      const synced = formValuesFromSubmission(result.submission);
      setSavedFormValues(synced);
      setFormValues(synced);
      setLoadState({
        ...loadState,
        submission: result.submission,
        evaluatedAtMs: Date.now(),
      });
      setConfirmOpen(false);
      setActionNotice(
        `Submission finalized as version ${result.version.versionNumber}. Editing is now frozen.`,
      );
    } catch (error) {
      setConfirmOpen(false);
      setActionError(getErrorMessage(error));
      await loadWorkspace({ preserveForm: true, preserveNotice: true });
    } finally {
      setIsMutating(false);
    }
  }, [
    isMutating,
    isMutatingMedia,
    isUploadingMedia,
    loadState,
    loadWorkspace,
    pendingAttach,
    slug,
  ]);

  const attemptAttachAsset = React.useCallback(
    async (asset: MediaAssetData, caption: string | null, options?: { checkFirst?: boolean }) => {
      setIsMutatingMedia(true);
      setMediaError(null);
      setActionNotice(null);

      try {
        if (options?.checkFirst) {
          let refreshed: SubmissionDraftResponse;
          try {
            refreshed = await getMySubmission(slug);
          } catch (refreshError) {
            setPendingAttach({ asset, caption, statusUnknown: true });
            setMediaError(getErrorMessage(refreshError));
            return;
          }

          const checkMs = Date.now();
          setLoadState((prev) =>
            prev.status === 'ready'
              ? { ...prev, submission: refreshed, evaluatedAtMs: checkMs }
              : prev,
          );

          if (refreshed.media.some((item) => item.mediaAssetId === asset.id)) {
            setPendingAttach(null);
            setMediaCaption('');
            setActionNotice('Media attachment confirmed.');
            return;
          }

          if (
            loadState.status !== 'ready' ||
            !isSubmissionEditableAt(loadState.competition, refreshed, checkMs)
          ) {
            setPendingAttach(null);
            setMediaError('Submission is no longer editable; media was not attached.');
            return;
          }
        }

        const updated = await attachSubmissionMedia(slug, {
          items: [{ mediaAssetId: asset.id, caption }],
        });
        setPendingAttach(null);
        setMediaCaption('');
        setLoadState((prev) =>
          prev.status === 'ready'
            ? { ...prev, submission: updated, evaluatedAtMs: Date.now() }
            : prev,
        );
        setActionNotice('Media attached to submission draft.');
      } catch (error) {
        const isAmbiguous =
          !(error instanceof ApiError) ||
          error.statusCode >= 500 ||
          error.statusCode === 408 ||
          error.statusCode === 504;

        if (isAmbiguous) {
          try {
            const refreshed = await getMySubmission(slug);
            setLoadState((prev) =>
              prev.status === 'ready'
                ? { ...prev, submission: refreshed, evaluatedAtMs: Date.now() }
                : prev,
            );
            if (refreshed.media.some((item) => item.mediaAssetId === asset.id)) {
              setPendingAttach(null);
              setMediaCaption('');
              setActionNotice('Media attachment confirmed.');
              return;
            }
            setPendingAttach({ asset, caption, statusUnknown: false });
            setMediaError(getErrorMessage(error));
            return;
          } catch {
            setPendingAttach({ asset, caption, statusUnknown: true });
            setMediaError(getErrorMessage(error));
            return;
          }
        }

        setPendingAttach({ asset, caption, statusUnknown: false });
        setMediaError(getErrorMessage(error));
      } finally {
        setIsMutatingMedia(false);
      }
    },
    [loadState, slug],
  );

  const handleMediaFileChange = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (
        !file ||
        isMutating ||
        isUploadingMedia ||
        isMutatingMedia ||
        loadState.status !== 'ready' ||
        loadState.submission === null
      ) {
        return;
      }

      if (loadState.submission.media.length >= MAX_MEDIA_ATTACHMENTS) {
        setMediaError(
          `A submission may include at most ${MAX_MEDIA_ATTACHMENTS} media attachments.`,
        );
        return;
      }

      if (capabilities !== null && !capabilities.enabled) {
        setMediaError(
          'Cloud media storage is not configured in this environment. Uploading is disabled.',
        );
        return;
      }

      const trimmedCaption = mediaCaption.trim();
      if (trimmedCaption.length > MAX_MEDIA_CAPTION_LENGTH) {
        setMediaError(`Caption must not exceed ${MAX_MEDIA_CAPTION_LENGTH} characters.`);
        return;
      }

      const validationError = validateClientMediaFile(file, mediaCategory, capabilities);
      if (validationError) {
        setMediaError(validationError);
        return;
      }

      setMediaError(null);
      setActionNotice(null);
      setPendingAttach(null);
      setIsUploadingMedia(true);
      setUploadProgress(5);

      let uploadedAsset: MediaAssetData;
      try {
        uploadedAsset = await uploadSignedMediaAsset({
          file,
          category: mediaCategory,
          onProgress: setUploadProgress,
          onCancelHandle: (cancelFn) => {
            uploadCancelRef.current = cancelFn;
          },
        });
      } catch (error) {
        setMediaError(getErrorMessage(error));
        return;
      } finally {
        uploadCancelRef.current = null;
        setIsUploadingMedia(false);
      }

      await attemptAttachAsset(uploadedAsset, trimmedCaption.length > 0 ? trimmedCaption : null);
    },
    [
      attemptAttachAsset,
      capabilities,
      isMutating,
      isMutatingMedia,
      isUploadingMedia,
      loadState,
      mediaCaption,
      mediaCategory,
    ],
  );

  const handleRetryPendingAttach = React.useCallback(async () => {
    if (!pendingAttach || isMutating || isUploadingMedia || isMutatingMedia) {
      return;
    }
    await attemptAttachAsset(pendingAttach.asset, pendingAttach.caption, {
      checkFirst: pendingAttach.statusUnknown,
    });
  }, [attemptAttachAsset, isMutating, isMutatingMedia, isUploadingMedia, pendingAttach]);

  const handleDismissPendingAttach = React.useCallback(() => {
    if (isMutatingMedia || !pendingAttach || pendingAttach.statusUnknown) return;
    setPendingAttach(null);
    setMediaError(null);
  }, [isMutatingMedia, pendingAttach]);

  const handleDetachMedia = React.useCallback(
    async (submissionMediaId: string) => {
      if (
        isMutating ||
        isUploadingMedia ||
        isMutatingMedia ||
        loadState.status !== 'ready' ||
        !loadState.access.canDetachMedia ||
        loadState.submission === null
      ) {
        return;
      }

      setIsMutatingMedia(true);
      setRemovingMediaId(submissionMediaId);
      setMediaError(null);
      setActionNotice(null);

      try {
        const updated = await detachSubmissionMedia(slug, submissionMediaId);
        setLoadState((prev) =>
          prev.status === 'ready'
            ? { ...prev, submission: updated, evaluatedAtMs: Date.now() }
            : prev,
        );
        setActionNotice('Media attachment removed from submission.');
      } catch (error) {
        setMediaError(getErrorMessage(error));
        await loadWorkspace({ preserveForm: true, preserveNotice: true });
      } finally {
        setRemovingMediaId(null);
        setIsMutatingMedia(false);
      }
    },
    [isMutating, isMutatingMedia, isUploadingMedia, loadState, loadWorkspace, slug],
  );

  const detailHref = `/competitions/${encodeURIComponent(slug)}`;

  if (loadState.status === 'loading') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
        <Card>
          <CardHeader>
            <LoadingIndicator showLabel label="Loading submission workspace..." />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadState.status === 'unavailable') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href="/competitions">Back to competitions</Link>
        </Button>
        <EmptyState
          icon={<Trophy className="h-5 w-5" />}
          title={loadState.title}
          description={loadState.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/competitions">Browse competitions</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (loadState.status === 'ineligible') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title={loadState.title}
          description={loadState.message}
          action={
            <Button variant="outline" asChild>
              <Link href={detailHref}>Return to competition details</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (loadState.status === 'error') {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
        <ErrorState
          title="Unable to load submission workspace"
          message={loadState.message}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  const { competition, access, submission, evaluatedAtMs } = loadState;
  const nowMs = evaluatedAtMs;
  const compStartMs = new Date(competition.competitionStart).getTime();
  const subEndMs = new Date(competition.submissionEnd).getTime();
  const judgingStartMs = new Date(competition.judgingStart).getTime();
  const isNormalWindowOpen =
    !Number.isNaN(compStartMs) &&
    !Number.isNaN(subEndMs) &&
    nowMs >= compStartMs &&
    nowMs < subEndMs;

  const reopenUntilMs = submission?.reopenUntil ? new Date(submission.reopenUntil).getTime() : null;
  const isReopenedWindowOpen =
    reopenUntilMs !== null &&
    !Number.isNaN(reopenUntilMs) &&
    !Number.isNaN(judgingStartMs) &&
    nowMs < reopenUntilMs &&
    nowMs < judgingStartMs;

  const isCompetitionCompleted = competition.status === 'COMPLETED';
  const isDraftWindowOpen =
    !isCompetitionCompleted &&
    submission !== null &&
    submission.status === 'DRAFT' &&
    (submission.reopenUntil !== null ? isReopenedWindowOpen : isNormalWindowOpen);

  const canCreateDraft =
    !isCompetitionCompleted &&
    access.canManageTextAndSubmit &&
    submission === null &&
    isNormalWindowOpen;
  const canEditOrSubmitDraft = access.canManageTextAndSubmit && isDraftWindowOpen;
  const canAttachMedia = access.canAttachMedia && isDraftWindowOpen;
  const canDetachMedia = access.canDetachMedia && isDraftWindowOpen;

  const isDirty = submission !== null && !areFormValuesEqual(formValues, savedFormValues);
  const canFinalize =
    canEditOrSubmitDraft &&
    !isDirty &&
    !isMutating &&
    !isUploadingMedia &&
    !isMutatingMedia &&
    pendingAttach === null;
  const sortedMedia = submission
    ? [...submission.media].sort((a, b) => a.sortOrder - b.sortOrder)
    : [];
  const storageDisabled = capabilities !== null && !capabilities.enabled;
  const atAttachmentLimit = sortedMedia.length >= MAX_MEDIA_ATTACHMENTS;
  const activeCategoryRule = capabilities?.limits?.[mediaCategory];

  return (
    <div className="space-y-6">
      <div>
        <Button variant="outline" size="sm" asChild>
          <Link href={detailHref}>Back to competition</Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{competition.status}</Badge>
            <Badge variant="outline">{competition.phase}</Badge>
            <Badge variant={submission?.status === 'SUBMITTED' ? 'default' : 'outline'}>
              {submission ? submission.status : 'NO_DRAFT'}
            </Badge>
            {access.kind === 'TEAM' ? (
              <Badge variant="outline">TEAM · {access.teamMembership.role}</Badge>
            ) : null}
          </div>
          <CardTitle className="th-h1">{competition.title} — Submission</CardTitle>
          <CardDescription>
            {access.kind === 'TEAM' ? `Team: ${access.teamMembership.team.name} · ` : ''}
            Submissions close: {formatUtcTimestamp(competition.submissionEnd)}
          </CardDescription>
        </CardHeader>
        {submission ? (
          <CardContent className="flex flex-wrap items-center gap-4 border-t border-border pt-4 text-xs text-muted-foreground">
            <span>Version: {submission.currentVersion}</span>
            <span>Attached media: {submission.media.length}</span>
            {submission.submittedAt ? (
              <span>Submitted: {formatUtcTimestamp(submission.submittedAt)}</span>
            ) : null}
            {submission.lockedAt ? (
              <span>Locked: {formatUtcTimestamp(submission.lockedAt)}</span>
            ) : null}
            {submission.reopenUntil ? (
              <span>Reopened until: {formatUtcTimestamp(submission.reopenUntil)}</span>
            ) : null}
          </CardContent>
        ) : null}
      </Card>

      {actionNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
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

      {submission === null && !canCreateDraft ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title={
            isCompetitionCompleted
              ? 'No submission recorded'
              : access.kind === 'TEAM' && !access.isLeader && isNormalWindowOpen
                ? 'Team draft not created yet'
                : 'Submission window closed'
          }
          description={
            isCompetitionCompleted
              ? 'This competition has completed and no submission was recorded for your participation.'
              : access.kind === 'TEAM' && !access.isLeader && isNormalWindowOpen
                ? 'Only the team leader can create the initial submission draft. Once created, accepted team members can view it and attach media.'
                : 'No submission draft was created while the submission window was open.'
          }
          action={
            <Button variant="outline" asChild>
              <Link href={detailHref}>Return to competition details</Link>
            </Button>
          }
        />
      ) : canCreateDraft || canEditOrSubmitDraft ? (
        <Card>
          <CardHeader>
            <CardTitle className="th-h3">
              {submission === null ? 'Create Submission Draft' : 'Edit Submission Draft'}
            </CardTitle>
            <CardDescription>
              {submission?.reopenUntil
                ? `Reopened for editing until ${formatUtcTimestamp(submission.reopenUntil)} (before judging starts at ${formatUtcTimestamp(competition.judgingStart)}).`
                : 'Save your draft before finalizing your submission.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="submission-title" className="text-xs font-medium text-foreground">
                Title (required, max 160 characters)
              </label>
              <Input
                id="submission-title"
                value={formValues.title}
                maxLength={MAX_TITLE_LENGTH}
                disabled={isMutating}
                placeholder="Enter your submission title"
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, title: event.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="submission-summary" className="text-xs font-medium text-foreground">
                Summary (required, max 500 characters)
              </label>
              <Textarea
                id="submission-summary"
                value={formValues.summary}
                maxLength={MAX_SUMMARY_LENGTH}
                disabled={isMutating}
                placeholder="Summarize your competition entry"
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, summary: event.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="submission-description"
                className="text-xs font-medium text-foreground"
              >
                Description (optional, max 8000 characters)
              </label>
              <Textarea
                id="submission-description"
                value={formValues.description}
                maxLength={MAX_DESCRIPTION_LENGTH}
                disabled={isMutating}
                placeholder="Optional detailed notes about your submission"
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, description: event.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="submission-external-links"
                className="text-xs font-medium text-foreground"
              >
                External HTTPS links (optional, one per line, max 5)
              </label>
              <Textarea
                id="submission-external-links"
                value={formValues.externalLinksText}
                disabled={isMutating}
                placeholder="https://example.com/demo"
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, externalLinksText: event.target.value }))
                }
              />
            </div>

            {isDirty ? (
              <p className="text-xs text-muted-foreground">
                You have unsaved changes. Save your draft before finalizing.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="button" disabled={isMutating} onClick={() => void handleSaveDraft()}>
                {isMutating ? 'Saving...' : submission === null ? 'Create Draft' : 'Save Draft'}
              </Button>
              {submission !== null ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canFinalize}
                  onClick={() => setConfirmOpen(true)}
                >
                  Finalize Submission
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : submission !== null ? (
        <Card>
          <CardHeader className="space-y-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <CardTitle className="th-h3">Read-Only Submission</CardTitle>
            </div>
            <CardDescription>
              {submission.status === 'SUBMITTED'
                ? 'This submission has been finalized and cannot be edited unless reopened by an administrator.'
                : submission.status === 'LOCKED'
                  ? 'This submission is permanently locked for judging.'
                  : submission.status === 'DISQUALIFIED'
                    ? 'This submission has been disqualified and is read-only.'
                    : isCompetitionCompleted
                      ? 'This competition has completed; this draft is read-only and can no longer be edited or finalized.'
                      : !access.canManageTextAndSubmit && isDraftWindowOpen
                        ? 'Only the team leader can edit draft text, detach media, or finalize the submission. Accepted team members can attach their own media while the draft is open.'
                        : 'The submission editing window is closed; this draft can no longer be edited or finalized.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Title
              </p>
              <p className="mt-1 text-sm font-medium text-foreground">{submission.title}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Summary
              </p>
              <p className="mt-1 whitespace-pre-line text-sm text-foreground">
                {submission.summary}
              </p>
            </div>
            {submission.description ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Description
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-foreground">
                  {submission.description}
                </p>
              </div>
            ) : null}
            {submission.externalLinks.length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  External Links
                </p>
                <ul className="mt-1 space-y-1 text-sm">
                  {submission.externalLinks.map((link) => (
                    <li key={link} className="break-all font-mono text-xs text-foreground">
                      {link}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {submission !== null ? (
        <Card>
          <CardHeader>
            <CardTitle className="th-h3">Submission Media</CardTitle>
            <CardDescription>
              {sortedMedia.length} of {MAX_MEDIA_ATTACHMENTS} attachments.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {mediaError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
              >
                {mediaError}
              </div>
            ) : null}

            {pendingAttach ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm">
                <span>
                  {pendingAttach.statusUnknown
                    ? 'Attachment status is unknown after an error. Check status before finalizing.'
                    : 'Upload completed, but attachment failed. Retry attaching this asset without re-uploading.'}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isMutatingMedia}
                    onClick={() => void handleRetryPendingAttach()}
                  >
                    {isMutatingMedia
                      ? pendingAttach.statusUnknown
                        ? 'Checking...'
                        : 'Retrying...'
                      : pendingAttach.statusUnknown
                        ? 'Check Status'
                        : 'Retry Attach'}
                  </Button>
                  {!pendingAttach.statusUnknown ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isMutatingMedia}
                      onClick={handleDismissPendingAttach}
                    >
                      Dismiss
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {canAttachMedia ? (
              <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4">
                {storageDisabled ? (
                  <p className="text-xs text-muted-foreground">
                    Cloud media storage is not configured in this environment. Uploading is
                    disabled.
                  </p>
                ) : null}
                {atAttachmentLimit ? (
                  <p className="text-xs text-muted-foreground">
                    Maximum of {MAX_MEDIA_ATTACHMENTS} media attachments reached. Remove an existing
                    attachment to upload another.
                  </p>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="submission-media-category"
                      className="text-xs font-medium text-foreground"
                    >
                      Media category
                    </label>
                    <select
                      id="submission-media-category"
                      value={mediaCategory}
                      disabled={isUploadingMedia || isMutatingMedia || isMutating}
                      onChange={(event) =>
                        setMediaCategory(event.target.value as SubmissionUploadCategory)
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {SUBMISSION_MEDIA_CATEGORY_LABELS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="submission-media-caption"
                      className="text-xs font-medium text-foreground"
                    >
                      Caption (optional, max 300 characters)
                    </label>
                    <Input
                      id="submission-media-caption"
                      value={mediaCaption}
                      maxLength={MAX_MEDIA_CAPTION_LENGTH}
                      disabled={isUploadingMedia || isMutatingMedia || isMutating}
                      placeholder="Optional caption for this file"
                      onChange={(event) => setMediaCaption(event.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="submission-media-file"
                      className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Upload media file</span>
                    </label>
                    <input
                      id="submission-media-file"
                      type="file"
                      accept={activeCategoryRule?.mimeTypes.join(',')}
                      disabled={
                        isUploadingMedia ||
                        isMutatingMedia ||
                        isMutating ||
                        storageDisabled ||
                        atAttachmentLimit
                      }
                      onChange={(event) => void handleMediaFileChange(event)}
                      className="block text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground"
                    />
                    {activeCategoryRule ? (
                      <p className="text-xs text-muted-foreground">
                        Max {formatBytesCompact(activeCategoryRule.maxBytes)} (
                        {activeCategoryRule.mimeTypes.join(', ')})
                      </p>
                    ) : null}
                  </div>

                  {isUploadingMedia ? (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-foreground">
                        Uploading {uploadProgress}%
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => uploadCancelRef.current?.()}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel Upload
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {sortedMedia.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No media files attached to this submission.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {sortedMedia.map((item) => (
                  <div
                    key={item.id}
                    className="space-y-3 rounded-md border border-border bg-card p-3"
                  >
                    <TalentMedia
                      type={item.resourceType === 'VIDEO' ? 'video' : 'image'}
                      src={item.secureUrl ?? item.thumbnailUrl ?? ''}
                      poster={item.thumbnailUrl ?? undefined}
                      alt={item.caption ?? `Submission media ${item.sortOrder + 1}`}
                      caption={item.caption ?? undefined}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{item.category}</Badge>
                        <span className="text-xs text-muted-foreground">#{item.sortOrder + 1}</span>
                      </div>
                      {canDetachMedia ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isMutatingMedia || isUploadingMedia || isMutating}
                          onClick={() => void handleDetachMedia(item.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {removingMediaId === item.id ? 'Removing...' : 'Remove'}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Dialog open={confirmOpen} onOpenChange={(open) => !isMutating && setConfirmOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Submission Finalization</DialogTitle>
            <DialogDescription>
              Finalizing transitions your submission to SUBMITTED, creates an immutable version
              snapshot, and freezes editing unless an administrator reopens your submission before
              judging starts.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isMutating}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isMutating} onClick={() => void handleConfirmSubmit()}>
              {isMutating ? 'Finalizing...' : 'Confirm & Finalize'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function IndividualSubmissionManager({ slug }: IndividualSubmissionManagerProps) {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <RoleGuard roles={['TALENT']} permissions={['competition:participate']}>
          <IndividualSubmissionContent slug={slug} />
        </RoleGuard>
      </main>
    </AppShell>
  );
}
