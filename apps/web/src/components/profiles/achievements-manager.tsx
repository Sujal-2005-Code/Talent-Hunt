'use client';

import * as React from 'react';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FolderCheck,
  Layers,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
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
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/errors';
import {
  fetchMediaCapabilities,
  formatBytesCompact,
  uploadSignedMediaAsset,
  validateClientMediaFile,
  type MediaAssetData,
  type MediaCapabilitiesData,
} from '@/lib/media-upload';
import { fetchMyMediaAssets } from '@/lib/portfolio';
import {
  formatAchievementType,
  formatBadgeCategory,
  formatRecognitionDate,
  isSafeHttpUrl,
  type AchievementTypeValue,
  type AchievementVerificationStatusValue,
} from '@/lib/public-profiles';
import {
  createAchievement,
  deleteAchievement,
  fetchAvailableBadges,
  fetchMyAchievements,
  fetchMyEarnedBadges,
  submitAchievementForVerification,
  updateAchievement,
  updateAchievementVisibility,
  type BadgeCatalogItem,
  type EarnedBadge,
  type OwnedAchievement,
} from '@/lib/recognition';
import {
  ACHIEVEMENT_TYPE_OPTIONS,
  achievementFormSchema,
  extractAchievementFieldErrors,
} from '@/lib/validations/recognition';

interface AchievementsManagerProps {
  initialAchievements?: OwnedAchievement[];
  initialEarnedBadges?: EarnedBadge[];
  initialAvailableBadges?: BadgeCatalogItem[];
  mediaCapabilities?: MediaCapabilitiesData | null;
  standaloneLoad?: boolean;
  onAchievementsUpdated?: () => void;
}

type FeedbackState = {
  type: 'success' | 'error';
  message: string;
} | null;

function renderBadgeIcon(iconKey: string) {
  switch (iconKey) {
    case 'folder-check':
      return <FolderCheck className="h-4 w-4" aria-hidden="true" />;
    case 'trophy':
      return <Trophy className="h-4 w-4" aria-hidden="true" />;
    case 'shield-check':
      return <ShieldCheck className="h-4 w-4" aria-hidden="true" />;
    case 'layers':
      return <Layers className="h-4 w-4" aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className="h-4 w-4" aria-hidden="true" />;
    default:
      return <Award className="h-4 w-4" aria-hidden="true" />;
  }
}

function VerificationStatusBadge({ status }: { status: AchievementVerificationStatusValue }) {
  switch (status) {
    case 'VERIFIED':
      return (
        <Badge variant="default" className="gap-1">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          <span>Verified</span>
        </Badge>
      );
    case 'PENDING_REVIEW':
      return (
        <Badge variant="secondary" className="gap-1">
          <Clock className="h-3 w-3" aria-hidden="true" />
          <span>Pending Review</span>
        </Badge>
      );
    case 'REJECTED':
      return (
        <Badge variant="outline" className="gap-1">
          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
          <span>Rejected</span>
        </Badge>
      );
    default:
      return <Badge variant="outline">Unverified · Self-Reported</Badge>;
  }
}

export function AchievementsManager({
  initialAchievements,
  initialEarnedBadges,
  initialAvailableBadges,
  mediaCapabilities = null,
  standaloneLoad = false,
  onAchievementsUpdated,
}: AchievementsManagerProps) {
  const [achievementsState, setAchievementsState] = React.useState<OwnedAchievement[] | null>(
    standaloneLoad ? [] : null,
  );
  const [earnedBadgesState, setEarnedBadgesState] = React.useState<EarnedBadge[] | null>(
    standaloneLoad ? [] : null,
  );
  const [availableBadgesState, setAvailableBadgesState] = React.useState<BadgeCatalogItem[] | null>(
    standaloneLoad ? [] : null,
  );
  const [loadedCapabilities, setLoadedCapabilities] = React.useState<MediaCapabilitiesData | null>(
    null,
  );
  const [mediaAssets, setMediaAssets] = React.useState<MediaAssetData[]>([]);
  const [mediaAssetsLoaded, setMediaAssetsLoaded] = React.useState(false);

  const achievements = achievementsState ?? initialAchievements ?? [];
  const earnedBadges = earnedBadgesState ?? initialEarnedBadges ?? [];
  const availableBadges = availableBadgesState ?? initialAvailableBadges ?? [];
  const capabilities = loadedCapabilities ?? mediaCapabilities;

  const [isLoading, setIsLoading] = React.useState(standaloneLoad);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [viewMode, setViewMode] = React.useState<'grid' | 'list'>('grid');
  const [showBadgeCatalog, setShowBadgeCatalog] = React.useState(false);
  const [feedback, setFeedback] = React.useState<FeedbackState>(null);

  React.useEffect(() => {
    if (!standaloneLoad) return;
    let active = true;

    Promise.all([
      fetchMyAchievements(),
      fetchMyEarnedBadges(),
      fetchAvailableBadges(),
      fetchMediaCapabilities().catch(() => null),
    ])
      .then(([achievementList, earnedList, catalogList, caps]) => {
        if (!active) return;
        setAchievementsState(achievementList);
        setEarnedBadgesState(earnedList);
        setAvailableBadgesState(catalogList);
        if (caps) {
          setLoadedCapabilities(caps);
        }
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof Error ? error.message : 'Unable to load achievements and badges.',
        );
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [standaloneLoad, reloadNonce]);

  // Add/Edit Dialog state
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<OwnedAchievement | null>(null);
  const [title, setTitle] = React.useState('');
  const [achievementType, setAchievementType] = React.useState<AchievementTypeValue>('CERTIFICATE');
  const [issuingOrganization, setIssuingOrganization] = React.useState('');
  const [issueDate, setIssueDate] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [achievementUrl, setAchievementUrl] = React.useState('');
  const [supportingMediaAssetId, setSupportingMediaAssetId] = React.useState('');
  const [visibility, setVisibility] = React.useState<'PRIVATE' | 'PUBLIC'>('PRIVATE');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  // Supporting media picker/upload state inside dialog
  const [mediaPickerOpen, setMediaPickerOpen] = React.useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const uploadCancelRef = React.useRef<(() => void) | null>(null);

  // Action busy states
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<OwnedAchievement | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const ensureMediaAssetsLoaded = React.useCallback(async () => {
    if (mediaAssetsLoaded) return;
    try {
      const assets = await fetchMyMediaAssets();
      setMediaAssets(assets);
      setMediaAssetsLoaded(true);
    } catch {
      // Non-fatal if media endpoint isn't needed
    }
  }, [mediaAssetsLoaded]);

  const openCreateDialog = () => {
    setEditingItem(null);
    setTitle('');
    setAchievementType('CERTIFICATE');
    setIssuingOrganization('');
    setIssueDate('');
    setDescription('');
    setAchievementUrl('');
    setSupportingMediaAssetId('');
    setVisibility('PRIVATE');
    setFieldErrors({});
    setFormError(null);
    setUploadError(null);
    setMediaPickerOpen(false);
    setEditorOpen(true);
    void ensureMediaAssetsLoaded();
  };

  const openEditDialog = (item: OwnedAchievement) => {
    setEditingItem(item);
    setTitle(item.title);
    setAchievementType(item.achievementType);
    setIssuingOrganization(item.issuingOrganization);
    setIssueDate(item.issueDate.slice(0, 10));
    setDescription(item.description ?? '');
    setAchievementUrl(item.achievementUrl ?? '');
    setSupportingMediaAssetId(item.supportingMedia?.id ?? '');
    setVisibility(item.visibility);
    setFieldErrors({});
    setFormError(null);
    setUploadError(null);
    setMediaPickerOpen(Boolean(item.supportingMedia));
    setEditorOpen(true);
    void ensureMediaAssetsLoaded();
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (!open && isUploadingMedia) {
      uploadCancelRef.current?.();
    }
    if (!open) {
      setEditorOpen(false);
      setEditingItem(null);
      setFormError(null);
      setFieldErrors({});
      setUploadError(null);
    } else {
      setEditorOpen(true);
    }
  };

  const handleUploadSupportingEvidence = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (event.target) {
      event.target.value = '';
    }
    if (!file) return;

    const validationError = validateClientMediaFile(file, 'GENERAL_TALENT', capabilities);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setUploadError(null);
    setIsUploadingMedia(true);
    setUploadProgress(5);

    try {
      const asset = await uploadSignedMediaAsset({
        file,
        category: 'GENERAL_TALENT',
        onProgress: setUploadProgress,
        onCancelHandle: (fn) => {
          uploadCancelRef.current = fn;
        },
      });
      setMediaAssets((prev) => [asset, ...prev.filter((entry) => entry.id !== asset.id)]);
      setMediaAssetsLoaded(true);
      setSupportingMediaAssetId(asset.id);
    } catch (error: unknown) {
      setUploadError(error instanceof Error ? error.message : 'Unable to upload certificate file.');
    } finally {
      uploadCancelRef.current = null;
      setIsUploadingMedia(false);
      setUploadProgress(0);
    }
  };

  const handleSubmitForm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const parsed = achievementFormSchema.safeParse({
      title,
      description,
      achievementType,
      issuingOrganization,
      issueDate,
      achievementUrl,
      supportingMediaAssetId,
      visibility,
    });

    if (!parsed.success) {
      setFieldErrors(extractAchievementFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setIsSaving(true);

    const payload = {
      title: parsed.data.title,
      description: parsed.data.description?.trim() ? parsed.data.description.trim() : null,
      achievementType: parsed.data.achievementType,
      issuingOrganization: parsed.data.issuingOrganization,
      issueDate: `${parsed.data.issueDate}T00:00:00.000Z`,
      achievementUrl: parsed.data.achievementUrl?.trim() ? parsed.data.achievementUrl.trim() : null,
      supportingMediaAssetId: parsed.data.supportingMediaAssetId?.trim()
        ? parsed.data.supportingMediaAssetId.trim()
        : null,
      visibility: parsed.data.visibility,
    };

    try {
      if (editingItem) {
        const updated = await updateAchievement(editingItem.id, payload);
        setAchievementsState(
          achievements.map((entry) => (entry.id === updated.id ? updated : entry)),
        );
        setFeedback({
          type: 'success',
          message:
            editingItem.verificationStatus !== 'UNVERIFIED' &&
            updated.verificationStatus === 'UNVERIFIED'
              ? `Updated "${updated.title}". Because claim details changed, verification status reset to UNVERIFIED.`
              : `Updated achievement "${updated.title}".`,
        });
      } else {
        const created = await createAchievement(payload);
        setAchievementsState([created, ...achievements]);
        setFeedback({
          type: 'success',
          message: `Added achievement "${created.title}".`,
        });
      }
      setEditorOpen(false);
      setEditingItem(null);
      onAchievementsUpdated?.();
    } catch (error: unknown) {
      setFormError(
        error instanceof ApiError ? error.message : 'Unable to save this achievement right now.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleVisibility = async (item: OwnedAchievement) => {
    const nextVisibility = item.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    setBusyId(item.id);
    setFeedback(null);

    try {
      const updated = await updateAchievementVisibility(item.id, nextVisibility);
      setAchievementsState(
        achievements.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setFeedback({
        type: 'success',
        message:
          nextVisibility === 'PUBLIC'
            ? `"${updated.title}" is now visible on eligible public profiles.`
            : `"${updated.title}" is now private.`,
      });
      onAchievementsUpdated?.();
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to update visibility.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitVerification = async (item: OwnedAchievement) => {
    setBusyId(item.id);
    setFeedback(null);

    try {
      const updated = await submitAchievementForVerification(item.id);
      setAchievementsState(
        achievements.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setFeedback({
        type: 'success',
        message: `"${updated.title}" was submitted for verification review.`,
      });
      onAchievementsUpdated?.();
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Unable to submit for verification right now.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setFeedback(null);

    try {
      const result = await deleteAchievement(deleteTarget.id);
      const removedTitle = deleteTarget.title;
      setAchievementsState(achievements.filter((entry) => entry.id !== result.id));
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: result.mediaDeleted
          ? `Deleted "${removedTitle}" and cleaned up its unused supporting attachment.`
          : `Deleted "${removedTitle}".`,
      });
      onAchievementsUpdated?.();
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to delete achievement.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[14rem] items-center justify-center rounded-lg border border-border bg-card p-6">
        <LoadingIndicator label="Loading achievements and recognition badges..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title="Unable to load achievements"
        message={loadError}
        onRetry={() => {
          setLoadError(null);
          setIsLoading(true);
          setReloadNonce((n) => n + 1);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Platform-Issued Badges (Separate from User-Submitted Achievements) */}
      <Card className="bg-background">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Official Platform Badges</CardTitle>
              <CardDescription>
                Platform-issued milestones granted by Talent Hunt verification rules and approved
                events. Self-reported claims never auto-award official badges.
              </CardDescription>
            </div>
            {availableBadges.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowBadgeCatalog((prev) => !prev)}
              >
                {showBadgeCatalog ? 'Hide Badge Criteria' : 'View Badge Criteria'}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {earnedBadges.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {earnedBadges.map((award) => (
                <div
                  key={award.id}
                  className="flex items-start gap-3 rounded-md border border-border bg-card p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-primary text-primary-foreground">
                    {renderBadgeIcon(award.badge.iconKey)}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-foreground">{award.badge.name}</p>
                      <Badge variant="secondary">{formatBadgeCategory(award.badge.category)}</Badge>
                    </div>
                    <p className="th-body-sm">{award.badge.description}</p>
                    <p className="th-caption">Awarded {formatRecognitionDate(award.awardedAt)}</p>
                    {award.relatedAchievement ? (
                      <p className="th-caption text-foreground">
                        Linked verified achievement: {award.relatedAchievement.title}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Award className="h-5 w-5" aria-hidden="true" />}
              title="No platform badges earned yet"
              description="Official badges appear here automatically when your creator milestones or submitted achievements are verified."
            />
          )}

          {showBadgeCatalog && availableBadges.length > 0 ? (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Platform Badge Criteria
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {availableBadges.map((badge) => {
                  const earned = earnedBadges.some((entry) => entry.badge.slug === badge.slug);
                  return (
                    <div
                      key={badge.id}
                      className="rounded-md border border-border bg-card p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">{badge.name}</span>
                        <Badge variant={earned ? 'default' : 'outline'}>
                          {earned ? 'Earned' : 'Locked'}
                        </Badge>
                      </div>
                      <p className="th-caption">{badge.criteriaSummary}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Creator Achievements Management */}
      <Card className="bg-background">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Achievements &amp; Credentials</CardTitle>
              <CardDescription>
                Add competition awards, certificates, hackathons, or career milestones. Newly added
                entries default to{' '}
                <strong className="font-medium text-foreground">UNVERIFIED</strong> and{' '}
                <strong className="font-medium text-foreground">PRIVATE</strong>.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-md border border-border bg-card p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === 'grid' ? 'default' : 'ghost'}
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => setViewMode('grid')}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  Grid
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  aria-pressed={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  List
                </Button>
              </div>
              <Button type="button" size="sm" onClick={openCreateDialog}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Achievement
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {feedback ? (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className="flex items-start gap-2.5 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : null}
              <span>{feedback.message}</span>
            </div>
          ) : null}

          {achievements.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
              title="No achievements added yet"
              description="Document verified awards, certificates, or creative milestones and optionally submit them for verification review."
              action={
                <Button type="button" size="sm" onClick={openCreateDialog}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add First Achievement
                </Button>
              }
            />
          ) : (
            <div
              className={
                viewMode === 'grid' ? 'grid grid-cols-1 gap-4 md:grid-cols-2' : 'space-y-4'
              }
            >
              {achievements.map((item) => {
                const isBusy = busyId === item.id;
                const safeExternalUrl = isSafeHttpUrl(item.achievementUrl)
                  ? item.achievementUrl
                  : null;
                const canSubmitVerification =
                  item.verificationStatus === 'UNVERIFIED' ||
                  item.verificationStatus === 'REJECTED';

                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-md border border-border bg-card p-4 space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary">
                              {formatAchievementType(item.achievementType)}
                            </Badge>
                            <VerificationStatusBadge status={item.verificationStatus} />
                            <Badge variant={item.visibility === 'PUBLIC' ? 'default' : 'outline'}>
                              {item.visibility}
                            </Badge>
                          </div>
                          <h3 className="text-base font-medium text-foreground pt-1">
                            {item.title}
                          </h3>
                          <p className="th-caption">
                            Issued by {item.issuingOrganization} ·{' '}
                            {formatRecognitionDate(item.issueDate)}
                          </p>
                        </div>
                      </div>

                      {item.supportingMedia ? (
                        <TalentMedia
                          type={item.supportingMedia.resourceType === 'VIDEO' ? 'video' : 'image'}
                          src={item.supportingMedia.mediaUrl}
                          poster={item.supportingMedia.thumbnailUrl ?? undefined}
                          alt={`${item.title} supporting credential`}
                          aspectRatio="4:3"
                          objectFit="contain"
                          controls={item.supportingMedia.resourceType === 'VIDEO'}
                          className="bg-background"
                        />
                      ) : null}

                      {item.description ? (
                        <p className="th-body-sm whitespace-pre-line">{item.description}</p>
                      ) : null}

                      {safeExternalUrl ? (
                        <a
                          href={safeExternalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4"
                        >
                          <span>View credential link</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : null}

                      {item.verificationStatus === 'REJECTED' && item.rejectionReason ? (
                        <div
                          role="note"
                          className="rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground"
                        >
                          <strong className="font-medium">Reviewer note:</strong>{' '}
                          {item.rejectionReason}
                        </div>
                      ) : null}

                      {item.verifiedAt ? (
                        <p className="th-caption">
                          Verified on {formatRecognitionDate(item.verifiedAt)}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canSubmitVerification ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleSubmitVerification(item)}
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Submit for Verification</span>
                          </Button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleToggleVisibility(item)}
                        >
                          {item.visibility === 'PUBLIC' ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Make Private</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Make Public</span>
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => openEditDialog(item)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${item.title}`}
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Achievement Dialog */}
      <Dialog open={editorOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit Achievement' : 'Add Achievement'}</DialogTitle>
            <DialogDescription>
              User-submitted achievements always remain UNVERIFIED until approved by an authorized
              platform reviewer.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitForm} noValidate className="space-y-4">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
              >
                {formError}
              </div>
            ) : null}

            {editingItem && editingItem.verificationStatus !== 'UNVERIFIED' ? (
              <div className="rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                Editing title, issuer, date, URL, or supporting evidence resets this
                achievement&apos;s status back to{' '}
                <strong className="font-medium text-foreground">UNVERIFIED</strong>.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="achievement-title" className="text-sm font-medium text-foreground">
                Achievement Title <span aria-hidden="true">*</span>
              </label>
              <Input
                id="achievement-title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. National Vocalist Showcase Finalist"
                maxLength={140}
                aria-invalid={Boolean(fieldErrors.title)}
              />
              {fieldErrors.title ? (
                <p role="alert" className="text-xs font-medium text-foreground">
                  {fieldErrors.title}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="achievement-type" className="text-sm font-medium text-foreground">
                  Achievement Type <span aria-hidden="true">*</span>
                </label>
                <select
                  id="achievement-type"
                  name="achievementType"
                  value={achievementType}
                  onChange={(e) => setAchievementType(e.target.value as AchievementTypeValue)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {ACHIEVEMENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="achievement-date" className="text-sm font-medium text-foreground">
                  Issue Date <span aria-hidden="true">*</span>
                </label>
                <Input
                  id="achievement-date"
                  name="issueDate"
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.issueDate)}
                />
                {fieldErrors.issueDate ? (
                  <p role="alert" className="text-xs font-medium text-foreground">
                    {fieldErrors.issueDate}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="achievement-issuer" className="text-sm font-medium text-foreground">
                Issuing Organization / Institution <span aria-hidden="true">*</span>
              </label>
              <Input
                id="achievement-issuer"
                name="issuingOrganization"
                value={issuingOrganization}
                onChange={(e) => setIssuingOrganization(e.target.value)}
                placeholder="e.g. Mumbai Conservatory of Performing Arts"
                maxLength={140}
                aria-invalid={Boolean(fieldErrors.issuingOrganization)}
              />
              {fieldErrors.issuingOrganization ? (
                <p role="alert" className="text-xs font-medium text-foreground">
                  {fieldErrors.issuingOrganization}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="achievement-description"
                className="text-sm font-medium text-foreground"
              >
                Description
              </label>
              <Textarea
                id="achievement-description"
                name="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Context, placement details, or work recognized."
                rows={3}
                maxLength={1200}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="achievement-url" className="text-sm font-medium text-foreground">
                Achievement / Credential URL (optional)
              </label>
              <Input
                id="achievement-url"
                name="achievementUrl"
                type="url"
                value={achievementUrl}
                onChange={(e) => setAchievementUrl(e.target.value)}
                placeholder="https://example.org/certificate/123"
                aria-invalid={Boolean(fieldErrors.achievementUrl)}
              />
              {fieldErrors.achievementUrl ? (
                <p role="alert" className="text-xs font-medium text-foreground">
                  {fieldErrors.achievementUrl}
                </p>
              ) : null}
            </div>

            {/* Optional Supporting Certificate / Media Attachment */}
            <div className="space-y-2 rounded-md border border-border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  Supporting Certificate / Evidence Media (optional)
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMediaPickerOpen((open) => !open);
                    void ensureMediaAssetsLoaded();
                  }}
                >
                  {mediaPickerOpen ? 'Hide Media Picker' : 'Attach Media'}
                </Button>
              </div>

              {mediaPickerOpen ? (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label="Upload supporting certificate image"
                      disabled={isUploadingMedia || capabilities?.enabled === false}
                      onChange={handleUploadSupportingEvidence}
                      className="sr-only"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isUploadingMedia || capabilities?.enabled === false}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {isUploadingMedia
                        ? `Uploading (${uploadProgress}%)...`
                        : 'Upload Certificate Photo'}
                    </Button>
                    {supportingMediaAssetId ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSupportingMediaAssetId('')}
                      >
                        Remove attachment
                      </Button>
                    ) : null}
                  </div>

                  {uploadError ? (
                    <p role="alert" className="text-xs font-medium text-foreground">
                      {uploadError}
                    </p>
                  ) : null}

                  {mediaAssets.length > 0 ? (
                    <div className="grid max-h-44 grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
                      {mediaAssets.map((asset) => {
                        const isSelected = supportingMediaAssetId === asset.id;
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => setSupportingMediaAssetId(asset.id)}
                            className={
                              isSelected
                                ? 'flex flex-col overflow-hidden rounded-md border-2 border-foreground bg-background text-left'
                                : 'flex flex-col overflow-hidden rounded-md border border-border bg-background text-left hover:border-foreground/50'
                            }
                          >
                            <TalentMedia
                              type={asset.resourceType === 'VIDEO' ? 'video' : 'image'}
                              src={asset.secureUrl ?? ''}
                              poster={asset.thumbnailUrl ?? undefined}
                              alt="Uploaded credential media"
                              aspectRatio="4:3"
                              objectFit="cover"
                              controls={false}
                              className="rounded-none border-x-0 border-t-0"
                            />
                            <div className="flex items-center justify-between px-2 py-1">
                              <span className="text-xs text-foreground">
                                {isSelected ? 'Attached' : formatBytesCompact(asset.sizeBytes)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="th-caption">No uploaded media assets available yet.</p>
                  )}
                </div>
              ) : supportingMediaAssetId ? (
                <p className="th-caption text-foreground">Supporting media asset attached.</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-foreground">Visibility</span>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  type="button"
                  variant={visibility === 'PRIVATE' ? 'default' : 'outline'}
                  onClick={() => setVisibility('PRIVATE')}
                >
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                  PRIVATE
                </Button>
                <Button
                  type="button"
                  variant={visibility === 'PUBLIC' ? 'default' : 'outline'}
                  onClick={() => setVisibility('PUBLIC')}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  PUBLIC
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={() => handleDialogOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || isUploadingMedia}>
                {isSaving ? 'Saving...' : editingItem ? 'Save Achievement' : 'Create Achievement'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Achievement?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{' '}
              <strong className="font-medium text-foreground">
                {deleteTarget?.title ?? 'this achievement'}
              </strong>
              ? Shared media assets used elsewhere will be preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={isDeleting} onClick={() => void handleConfirmDelete()}>
              {isDeleting ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
