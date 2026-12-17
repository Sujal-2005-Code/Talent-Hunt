'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderOpen,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Trash2,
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
  type MediaCategory,
} from '@/lib/media-upload';
import {
  createPortfolioItem,
  deletePortfolioItem,
  fetchMyMediaAssets,
  fetchMyPortfolio,
  fetchPortfolioCategories,
  reorderPortfolioItems,
  updatePortfolioItem,
  type OwnedPortfolioItem,
  type PortfolioCategoryOption,
} from '@/lib/portfolio';
import {
  extractPortfolioFieldErrors,
  parseTagsInput,
  portfolioItemFormSchema,
  type PortfolioVisibilityValue,
} from '@/lib/validations/portfolio';

type FeedbackBanner = {
  type: 'success' | 'error';
  message: string;
} | null;

type UploadMediaKind = Extract<
  MediaCategory,
  'PORTFOLIO_PHOTO' | 'PORTFOLIO_ARTWORK' | 'PORTFOLIO_VIDEO'
>;

const UPLOAD_KIND_OPTIONS: Array<{
  value: UploadMediaKind;
  label: string;
  accept: string;
}> = [
  {
    value: 'PORTFOLIO_PHOTO',
    label: 'Portfolio Photo',
    accept: 'image/jpeg,image/png,image/webp',
  },
  {
    value: 'PORTFOLIO_ARTWORK',
    label: 'Artwork / Illustration',
    accept: 'image/jpeg,image/png,image/webp',
  },
  {
    value: 'PORTFOLIO_VIDEO',
    label: 'Short Video Showcase',
    accept: 'video/mp4,video/webm,video/quicktime',
  },
];

export function PortfolioManager() {
  const [items, setItems] = React.useState<OwnedPortfolioItem[]>([]);
  const [mediaAssets, setMediaAssets] = React.useState<MediaAssetData[]>([]);
  const [categories, setCategories] = React.useState<PortfolioCategoryOption[]>([]);
  const [capabilities, setCapabilities] = React.useState<MediaCapabilitiesData | null>(null);

  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [viewMode, setViewMode] = React.useState<'grid' | 'list'>('grid');
  const [feedback, setFeedback] = React.useState<FeedbackBanner>(null);

  // Add / Edit Dialog state
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<OwnedPortfolioItem | null>(null);
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [mediaAssetId, setMediaAssetId] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [tagsInput, setTagsInput] = React.useState('');
  const [visibility, setVisibility] = React.useState<PortfolioVisibilityValue>('PRIVATE');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  // Inline Task 3.3 media upload inside the Add/Edit dialog
  const [uploadPanelOpen, setUploadPanelOpen] = React.useState(false);
  const [uploadCategory, setUploadCategory] = React.useState<UploadMediaKind>('PORTFOLIO_PHOTO');
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const uploadCancelRef = React.useRef<(() => void) | null>(null);

  // Row-level mutation states
  const [reorderingId, setReorderingId] = React.useState<string | null>(null);
  const [togglingVisibilityId, setTogglingVisibilityId] = React.useState<string | null>(null);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = React.useState<OwnedPortfolioItem | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    let active = true;

    Promise.all([
      fetchMyPortfolio(),
      fetchMyMediaAssets(),
      fetchPortfolioCategories(),
      fetchMediaCapabilities().catch(() => null),
    ])
      .then(([portfolioItems, assets, categoryList, mediaCaps]) => {
        if (!active) return;
        setItems(portfolioItems);
        setMediaAssets(assets);
        setCategories(categoryList);
        setCapabilities(mediaCaps);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError) {
          setLoadError(error.message);
        } else if (error instanceof Error) {
          setLoadError(error.message);
        } else {
          setLoadError('Unable to load your portfolio right now.');
        }
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadNonce]);

  const handleRetryLoad = () => {
    setLoadError(null);
    setIsLoading(true);
    setReloadNonce((n) => n + 1);
  };

  const openCreateDialog = () => {
    setEditingItem(null);
    setTitle('');
    setDescription('');
    setMediaAssetId(mediaAssets[0]?.id ?? '');
    setCategoryId('');
    setTagsInput('');
    setVisibility('PRIVATE');
    setFieldErrors({});
    setFormError(null);
    setUploadError(null);
    setUploadPanelOpen(mediaAssets.length === 0);
    setEditorOpen(true);
  };

  const openEditDialog = (item: OwnedPortfolioItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setDescription(item.description ?? '');
    setMediaAssetId(item.media.id);
    setCategoryId(item.category?.id ?? '');
    setTagsInput(item.tags.join(', '));
    setVisibility(item.visibility);
    setFieldErrors({});
    setFormError(null);
    setUploadError(null);
    setUploadPanelOpen(false);
    setEditorOpen(true);
  };

  const handleEditorOpenChange = (open: boolean) => {
    if (!open && isUploading) {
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

  const handleInlineUploadChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (event.target) {
      event.target.value = '';
    }
    if (!file) return;

    const validationError = validateClientMediaFile(file, uploadCategory, capabilities);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    setUploadProgress(5);

    try {
      const uploadedAsset = await uploadSignedMediaAsset({
        file,
        category: uploadCategory,
        onProgress: setUploadProgress,
        onCancelHandle: (cancelFn) => {
          uploadCancelRef.current = cancelFn;
        },
      });
      setMediaAssets((prev) => [uploadedAsset, ...prev.filter((a) => a.id !== uploadedAsset.id)]);
      setMediaAssetId(uploadedAsset.id);
      setFieldErrors((prev) => {
        if (!prev.mediaAssetId) return prev;
        const copy = { ...prev };
        delete copy.mediaAssetId;
        return copy;
      });
      setUploadPanelOpen(false);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setUploadError(error.message);
      } else if (error instanceof Error) {
        setUploadError(error.message);
      } else {
        setUploadError('Unable to upload media right now.');
      }
    } finally {
      uploadCancelRef.current = null;
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleSubmitForm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const parsed = portfolioItemFormSchema.safeParse({
      title,
      description,
      mediaAssetId,
      categoryId,
      tagsInput,
      visibility,
    });

    if (!parsed.success) {
      setFieldErrors(extractPortfolioFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setIsSaving(true);

    const cleanTags = parseTagsInput(parsed.data.tagsInput ?? '');
    const cleanDescription = parsed.data.description?.trim()
      ? parsed.data.description.trim()
      : null;
    const cleanCategoryId = parsed.data.categoryId?.trim() ? parsed.data.categoryId.trim() : null;

    try {
      if (editingItem) {
        const updated = await updatePortfolioItem(editingItem.id, {
          title: parsed.data.title,
          description: cleanDescription,
          mediaAssetId: parsed.data.mediaAssetId,
          categoryId: cleanCategoryId,
          tags: cleanTags,
          visibility: parsed.data.visibility,
        });
        setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
        setFeedback({
          type: 'success',
          message: `Updated "${updated.title}".`,
        });
      } else {
        const created = await createPortfolioItem({
          title: parsed.data.title,
          description: cleanDescription,
          mediaAssetId: parsed.data.mediaAssetId,
          categoryId: cleanCategoryId,
          tags: cleanTags,
          visibility: parsed.data.visibility,
        });
        setItems((prev) => [...prev, created]);
        setFeedback({
          type: 'success',
          message: `Added "${created.title}" to your portfolio.`,
        });
      }

      setEditorOpen(false);
      setEditingItem(null);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else if (error instanceof Error) {
        setFormError(error.message);
      } else {
        setFormError('Unable to save portfolio item right now.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickVisibilityToggle = async (item: OwnedPortfolioItem) => {
    const nextVisibility: PortfolioVisibilityValue =
      item.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';

    setTogglingVisibilityId(item.id);
    setFeedback(null);

    try {
      const updated = await updatePortfolioItem(item.id, { visibility: nextVisibility });
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
      setFeedback({
        type: 'success',
        message:
          nextVisibility === 'PUBLIC'
            ? `"${updated.title}" is now visible on eligible public profiles.`
            : `"${updated.title}" is now private.`,
      });
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Unable to update item visibility right now.',
      });
    } finally {
      setTogglingVisibilityId(null);
    }
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= items.length) {
      return;
    }

    const currentItem = items[index];
    const swapItem = items[targetIndex];
    if (!currentItem || !swapItem) {
      return;
    }

    const nextList = [...items];
    nextList[index] = swapItem;
    nextList[targetIndex] = currentItem;

    setReorderingId(currentItem.id);
    setFeedback(null);

    try {
      const reordered = await reorderPortfolioItems(nextList.map((entry) => entry.id));
      setItems(reordered);
      setFeedback({
        type: 'success',
        message: `Updated portfolio display order for "${currentItem.title}".`,
      });
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Unable to reorder portfolio items right now.',
      });
    } finally {
      setReorderingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setFeedback(null);

    try {
      const result = await deletePortfolioItem(deleteTarget.id);
      const removedTitle = deleteTarget.title;
      const removedAssetId = deleteTarget.media.id;

      setItems((prev) =>
        prev
          .filter((entry) => entry.id !== result.id)
          .map((entry, idx) => ({ ...entry, sortOrder: idx })),
      );
      if (result.mediaDeleted) {
        setMediaAssets((prev) => prev.filter((asset) => asset.id !== removedAssetId));
      }
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: result.mediaDeleted
          ? `Deleted "${removedTitle}" and cleaned up its unused media asset.`
          : `Deleted "${removedTitle}". Associated media was preserved because it is still referenced elsewhere.`,
      });
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Unable to delete portfolio item right now.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const selectedUploadMeta =
    UPLOAD_KIND_OPTIONS.find((option) => option.value === uploadCategory) ?? UPLOAD_KIND_OPTIONS[0];
  const selectedLimit = capabilities?.limits?.[uploadCategory];
  const publicCount = items.filter((item) => item.visibility === 'PUBLIC').length;

  if (isLoading) {
    return (
      <div className="flex min-h-[20rem] items-center justify-center">
        <LoadingIndicator label="Loading portfolio workspace..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState title="Unable to load portfolio" message={loadError} onRetry={handleRetryLoad} />
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <p className="th-caption">Creator Studio</p>
            <h1 className="th-h2">Portfolio Gallery</h1>
            <p className="th-body-sm max-w-2xl">
              Curate photographs, artwork, and performance videos for your creator profile. Only
              items marked <strong className="font-medium text-foreground">PUBLIC</strong> appear on
              your public page when your profile itself is published.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" size="sm" asChild>
              <Link href="/settings/profile">Profile Settings</Link>
            </Button>
            <Button type="button" size="sm" onClick={openCreateDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Portfolio Item
            </Button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              {items.length} {items.length === 1 ? 'item' : 'items'}
            </Badge>
            <Badge variant="secondary">{publicCount} public</Badge>
            <Badge variant="outline">{items.length - publicCount} private</Badge>
          </div>

          <div className="inline-flex items-center gap-1 rounded-md border border-border bg-background p-1">
            <Button
              type="button"
              variant={viewMode === 'grid' ? 'default' : 'ghost'}
              size="sm"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Grid
            </Button>
            <Button
              type="button"
              variant={viewMode === 'list' ? 'default' : 'ghost'}
              size="sm"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              List
            </Button>
          </div>
        </div>
      </header>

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

      {/* Empty State vs Portfolio Grid / List */}
      {items.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" aria-hidden="true" />}
          title="No portfolio items yet"
          description="Add your first photograph, artwork piece, or performance video using an existing upload or a new Cloudinary upload."
          action={
            <Button type="button" onClick={openCreateDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add First Portfolio Item
            </Button>
          }
        />
      ) : (
        <section
          aria-label="Portfolio items"
          className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'
              : 'space-y-4'
          }
        >
          {items.map((item, index) => {
            const isFirst = index === 0;
            const isLast = index === items.length - 1;
            const isRowBusy = reorderingId === item.id || togglingVisibilityId === item.id;

            return (
              <Card
                key={item.id}
                className={
                  viewMode === 'list'
                    ? 'flex flex-col overflow-hidden bg-card sm:flex-row'
                    : 'flex flex-col overflow-hidden bg-card'
                }
              >
                <div className={viewMode === 'list' ? 'w-full shrink-0 sm:w-64' : 'w-full'}>
                  <TalentMedia
                    type={item.media.resourceType === 'VIDEO' ? 'video' : 'image'}
                    src={item.media.mediaUrl}
                    poster={item.media.thumbnailUrl ?? undefined}
                    alt={item.title}
                    aspectRatio="4:3"
                    objectFit="contain"
                    controls={item.media.resourceType === 'VIDEO'}
                    className={
                      viewMode === 'list'
                        ? 'rounded-none border-x-0 border-t-0 bg-background sm:h-full sm:border-b-0 sm:border-r'
                        : 'rounded-none border-x-0 border-t-0 bg-background'
                    }
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="th-caption">Order #{index + 1}</p>
                        <h2 className="text-base font-medium text-foreground">{item.title}</h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={item.visibility === 'PUBLIC' ? 'default' : 'outline'}>
                          {item.visibility}
                        </Badge>
                        {item.category ? (
                          <Badge variant="secondary">{item.category.name}</Badge>
                        ) : null}
                      </div>
                    </div>

                    {item.description ? (
                      <p className="th-body-sm line-clamp-3">{item.description}</p>
                    ) : null}

                    {item.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {item.tags.map((tag) => (
                          <Badge key={tag} variant="outline">
                            #{tag}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Move ${item.title} up`}
                        disabled={isFirst || isRowBusy}
                        onClick={() => void handleMoveItem(index, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">Up</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Move ${item.title} down`}
                        disabled={isLast || isRowBusy}
                        onClick={() => void handleMoveItem(index, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">Down</span>
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isRowBusy}
                        onClick={() => void handleQuickVisibilityToggle(item)}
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
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      {/* Add / Edit Portfolio Item Dialog */}
      <Dialog open={editorOpen} onOpenChange={handleEditorOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit Portfolio Item' : 'Add Portfolio Item'}</DialogTitle>
            <DialogDescription>
              Select one of your uploaded media assets or upload a new natural-colour photo,
              artwork, or video.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitForm} noValidate className="space-y-5">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
              >
                {formError}
              </div>
            ) : null}

            {/* Media Asset Picker + Optional Inline Upload */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  Media Asset <span aria-hidden="true">*</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setUploadPanelOpen((open) => !open)}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {uploadPanelOpen ? 'Hide Uploader' : 'Upload New Media'}
                </Button>
              </div>

              {uploadPanelOpen ? (
                <Card className="bg-card">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm">Upload New Portfolio Media</CardTitle>
                    <CardDescription>
                      Uploads go directly to Cloudinary via a signed server authorization token.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 p-4 pt-2">
                    <div className="flex flex-wrap gap-2">
                      {UPLOAD_KIND_OPTIONS.map((option) => (
                        <Button
                          key={option.value}
                          type="button"
                          size="sm"
                          variant={uploadCategory === option.value ? 'default' : 'outline'}
                          disabled={isUploading}
                          onClick={() => setUploadCategory(option.value)}
                        >
                          {option.label}
                        </Button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={selectedUploadMeta?.accept}
                        aria-label="Upload new portfolio media file"
                        disabled={isUploading || capabilities?.enabled === false}
                        onChange={handleInlineUploadChange}
                        className="sr-only"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isUploading || capabilities?.enabled === false}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        {isUploading ? `Uploading (${uploadProgress}%)...` : 'Choose File'}
                      </Button>
                      {isUploading ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => uploadCancelRef.current?.()}
                        >
                          Cancel upload
                        </Button>
                      ) : null}
                      {selectedLimit ? (
                        <span className="th-caption">
                          Max {formatBytesCompact(selectedLimit.maxBytes)}
                          {selectedLimit.maxDurationSeconds
                            ? ` · up to ${selectedLimit.maxDurationSeconds}s`
                            : ''}
                        </span>
                      ) : null}
                    </div>

                    {capabilities?.enabled === false ? (
                      <p className="th-caption">
                        Cloudinary uploads are disabled in this environment. You can still attach
                        already-ready assets below.
                      </p>
                    ) : null}

                    {uploadError ? (
                      <p role="alert" className="text-xs font-medium text-foreground">
                        {uploadError}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}

              {mediaAssets.length === 0 ? (
                <p className="th-body-sm rounded-md border border-border bg-card p-3">
                  No uploaded media assets found yet. Use &ldquo;Upload New Media&rdquo; above or
                  upload an image in Profile Settings first.
                </p>
              ) : (
                <div
                  role="radiogroup"
                  aria-label="Select uploaded media asset"
                  className="grid max-h-60 grid-cols-2 gap-3 overflow-y-auto rounded-md border border-border bg-card p-3 sm:grid-cols-3"
                >
                  {mediaAssets.map((asset) => {
                    const isSelected = mediaAssetId === asset.id;
                    const assetUrl = asset.secureUrl ?? '';
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setMediaAssetId(asset.id);
                          setFieldErrors((prev) => {
                            if (!prev.mediaAssetId) return prev;
                            const copy = { ...prev };
                            delete copy.mediaAssetId;
                            return copy;
                          });
                        }}
                        className={
                          isSelected
                            ? 'flex flex-col overflow-hidden rounded-md border-2 border-foreground bg-background text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                            : 'flex flex-col overflow-hidden rounded-md border border-border bg-background text-left transition-colors hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                        }
                      >
                        <TalentMedia
                          type={asset.resourceType === 'VIDEO' ? 'video' : 'image'}
                          src={assetUrl}
                          poster={asset.thumbnailUrl ?? undefined}
                          alt={`${asset.category} preview`}
                          aspectRatio="4:3"
                          objectFit="cover"
                          controls={false}
                          className="rounded-none border-x-0 border-t-0"
                        />
                        <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                          <span className="truncate text-xs font-medium text-foreground">
                            {asset.resourceType === 'VIDEO' ? 'Video' : 'Image'}
                          </span>
                          <span className="th-caption shrink-0">
                            {isSelected ? 'Selected' : formatBytesCompact(asset.sizeBytes)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {fieldErrors.mediaAssetId ? (
                <p role="alert" className="text-xs font-medium text-foreground">
                  {fieldErrors.mediaAssetId}
                </p>
              ) : null}
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <label htmlFor="portfolio-title" className="text-sm font-medium text-foreground">
                Title <span aria-hidden="true">*</span>
              </label>
              <Input
                id="portfolio-title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Live Acoustic Set in Mumbai"
                maxLength={120}
                aria-invalid={Boolean(fieldErrors.title)}
              />
              {fieldErrors.title ? (
                <p role="alert" className="text-xs font-medium text-foreground">
                  {fieldErrors.title}
                </p>
              ) : null}
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <label
                htmlFor="portfolio-description"
                className="text-sm font-medium text-foreground"
              >
                Description / Caption
              </label>
              <Textarea
                id="portfolio-description"
                name="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your process, instrumentation, inspiration, or performance context."
                rows={3}
                maxLength={1000}
                aria-invalid={Boolean(fieldErrors.description)}
              />
              {fieldErrors.description ? (
                <p role="alert" className="text-xs font-medium text-foreground">
                  {fieldErrors.description}
                </p>
              ) : null}
            </div>

            {/* Category + Tags */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="portfolio-category" className="text-sm font-medium text-foreground">
                  Talent Category
                </label>
                <select
                  id="portfolio-category"
                  name="categoryId"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Unspecified</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="portfolio-tags" className="text-sm font-medium text-foreground">
                  Tags (comma-separated)
                </label>
                <Input
                  id="portfolio-tags"
                  name="tagsInput"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="acoustic, live set, vocals"
                  aria-invalid={Boolean(fieldErrors.tagsInput)}
                />
                {fieldErrors.tagsInput ? (
                  <p role="alert" className="text-xs font-medium text-foreground">
                    {fieldErrors.tagsInput}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Visibility */}
            <div className="space-y-2">
              <span className="text-sm font-medium text-foreground">Item Visibility</span>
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
              <p className="th-caption">
                Private items stay visible only to you here. Public items appear on your{' '}
                <span className="font-medium text-foreground">/u/[username]</span> page once your
                creator profile is public.
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={() => handleEditorOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || isUploading}>
                {isSaving ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Portfolio Item'}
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
            <DialogTitle>Delete Portfolio Item?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{' '}
              <strong className="font-medium text-foreground">
                {deleteTarget?.title ?? 'this item'}
              </strong>
              ? If its media file is still used by your profile photo, cover image, or another
              portfolio item, the media asset will be preserved.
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
