'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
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
  fetchMyMediaAssets,
  fetchPortfolioCategories,
  type PortfolioCategoryOption,
} from '@/lib/portfolio';
import { createPost, deletePost, fetchMyPosts, updatePost, type OwnedPost } from '@/lib/posts';
import { formatRecognitionDate } from '@/lib/public-profiles';
import {
  extractPostFieldErrors,
  postFormSchema,
  type PostVisibilityValue,
} from '@/lib/validations/posts';

type FeedbackBanner = {
  type: 'success' | 'error';
  message: string;
} | null;

type UploadMediaKind = Extract<
  MediaCategory,
  'GENERAL_TALENT' | 'PORTFOLIO_PHOTO' | 'PORTFOLIO_VIDEO'
>;

const UPLOAD_KIND_OPTIONS: Array<{
  value: UploadMediaKind;
  label: string;
  accept: string;
}> = [
  {
    value: 'GENERAL_TALENT',
    label: 'Talent Photo',
    accept: 'image/jpeg,image/png,image/webp',
  },
  {
    value: 'PORTFOLIO_PHOTO',
    label: 'Showcase Photo',
    accept: 'image/jpeg,image/png,image/webp',
  },
  {
    value: 'PORTFOLIO_VIDEO',
    label: 'Short Video',
    accept: 'video/mp4,video/webm,video/quicktime',
  },
];

export function PostComposerManager() {
  const [posts, setPosts] = React.useState<OwnedPost[]>([]);
  const [mediaAssets, setMediaAssets] = React.useState<MediaAssetData[]>([]);
  const [categories, setCategories] = React.useState<PortfolioCategoryOption[]>([]);
  const [capabilities, setCapabilities] = React.useState<MediaCapabilitiesData | null>(null);

  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [feedback, setFeedback] = React.useState<FeedbackBanner>(null);

  // Composer state (supports create & edit)
  const [composerOpen, setComposerOpen] = React.useState(false);
  const [editingPost, setEditingPost] = React.useState<OwnedPost | null>(null);
  const [caption, setCaption] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [selectedAssetIds, setSelectedAssetIds] = React.useState<string[]>([]);
  const [visibility, setVisibility] = React.useState<PostVisibilityValue>('PUBLIC');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  // Inline Task 3.3 signed media upload
  const [uploadPanelOpen, setUploadPanelOpen] = React.useState(false);
  const [uploadCategory, setUploadCategory] = React.useState<UploadMediaKind>('GENERAL_TALENT');
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const uploadCancelRef = React.useRef<(() => void) | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = React.useState<OwnedPost | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    let active = true;

    Promise.all([
      fetchMyPosts(),
      fetchMyMediaAssets(),
      fetchPortfolioCategories(),
      fetchMediaCapabilities().catch(() => null),
    ])
      .then(([postList, assets, categoryList, caps]) => {
        if (!active) return;
        setPosts(postList);
        setMediaAssets(assets);
        setCategories(categoryList);
        setCapabilities(caps);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'Unable to load your posts.');
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadNonce]);

  const assetMap = React.useMemo(() => {
    const map = new Map<string, MediaAssetData>();
    for (const asset of mediaAssets) {
      map.set(asset.id, asset);
    }
    return map;
  }, [mediaAssets]);

  const openCreateComposer = () => {
    setEditingPost(null);
    setCaption('');
    setCategoryId('');
    setSelectedAssetIds([]);
    setVisibility('PUBLIC');
    setFieldErrors({});
    setFormError(null);
    setUploadError(null);
    setUploadPanelOpen(mediaAssets.length === 0);
    setComposerOpen(true);
  };

  const openEditComposer = (post: OwnedPost) => {
    setEditingPost(post);
    setCaption(post.caption);
    setCategoryId(post.category?.id ?? '');
    setSelectedAssetIds(post.media.map((m) => m.mediaAssetId));
    setVisibility(post.visibility);
    setFieldErrors({});
    setFormError(null);
    setUploadError(null);
    setUploadPanelOpen(false);
    setComposerOpen(true);
  };

  const closeComposer = () => {
    if (isUploading) {
      uploadCancelRef.current?.();
    }
    setComposerOpen(false);
    setEditingPost(null);
    setFormError(null);
    setFieldErrors({});
    setUploadError(null);
  };

  const toggleMediaSelection = (assetId: string) => {
    setSelectedAssetIds((prev) => {
      if (prev.includes(assetId)) {
        return prev.filter((id) => id !== assetId);
      }
      if (prev.length >= 10) {
        return prev;
      }
      return [...prev, assetId];
    });
    setFieldErrors((prev) => {
      if (!prev.mediaAssetIds) return prev;
      const copy = { ...prev };
      delete copy.mediaAssetIds;
      return copy;
    });
  };

  const moveAttachment = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= selectedAssetIds.length) return;
    setSelectedAssetIds((prev) => {
      const next = [...prev];
      const current = next[index];
      const swap = next[target];
      if (!current || !swap) return prev;
      next[index] = swap;
      next[target] = current;
      return next;
    });
  };

  const handleUploadNewMedia = async (event: React.ChangeEvent<HTMLInputElement>) => {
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
      const uploaded = await uploadSignedMediaAsset({
        file,
        category: uploadCategory,
        onProgress: setUploadProgress,
        onCancelHandle: (fn) => {
          uploadCancelRef.current = fn;
        },
      });
      setMediaAssets((prev) => [uploaded, ...prev.filter((a) => a.id !== uploaded.id)]);
      setSelectedAssetIds((prev) =>
        prev.includes(uploaded.id) || prev.length >= 10 ? prev : [...prev, uploaded.id],
      );
      setFieldErrors((prev) => {
        if (!prev.mediaAssetIds) return prev;
        const copy = { ...prev };
        delete copy.mediaAssetIds;
        return copy;
      });
      setUploadPanelOpen(false);
    } catch (error: unknown) {
      setUploadError(error instanceof Error ? error.message : 'Unable to upload media file.');
    } finally {
      uploadCancelRef.current = null;
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleSubmitPost = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const parsed = postFormSchema.safeParse({
      caption,
      categoryId,
      mediaAssetIds: selectedAssetIds,
      visibility,
    });

    if (!parsed.success) {
      setFieldErrors(extractPostFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setIsSaving(true);

    const cleanCategoryId = parsed.data.categoryId?.trim() ? parsed.data.categoryId.trim() : null;

    try {
      if (editingPost) {
        const updated = await updatePost(editingPost.id, {
          caption: parsed.data.caption,
          categoryId: cleanCategoryId,
          mediaAssetIds: parsed.data.mediaAssetIds,
          visibility: parsed.data.visibility,
        });
        setPosts((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
        setFeedback({
          type: 'success',
          message: 'Post updated successfully.',
        });
      } else {
        const created = await createPost({
          caption: parsed.data.caption,
          categoryId: cleanCategoryId,
          mediaAssetIds: parsed.data.mediaAssetIds,
          visibility: parsed.data.visibility,
        });
        setPosts((prev) => [created, ...prev]);
        setFeedback({
          type: 'success',
          message: created.visibility === 'PUBLIC' ? 'Post published.' : 'Private post saved.',
        });
      }
      closeComposer();
    } catch (error: unknown) {
      setFormError(
        error instanceof ApiError ? error.message : 'Unable to save this post right now.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setFeedback(null);

    try {
      const result = await deletePost(deleteTarget.id);
      setPosts((prev) => prev.filter((entry) => entry.id !== result.id));
      if (result.deletedMediaAssetIds.length > 0) {
        const removedSet = new Set(result.deletedMediaAssetIds);
        setMediaAssets((prev) => prev.filter((asset) => !removedSet.has(asset.id)));
      }
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message:
          result.deletedMediaAssetIds.length > 0
            ? 'Post deleted and unused attachments cleaned up.'
            : 'Post deleted. Media still referenced elsewhere was preserved.',
      });
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to delete post.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const selectedUploadMeta =
    UPLOAD_KIND_OPTIONS.find((opt) => opt.value === uploadCategory) ?? UPLOAD_KIND_OPTIONS[0];
  const selectedLimit = capabilities?.limits?.[uploadCategory];

  if (isLoading) {
    return (
      <div className="flex min-h-[20rem] items-center justify-center">
        <LoadingIndicator label="Loading post composer and your posts..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title="Unable to load posts"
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
    <div className="space-y-8">
      {/* Header */}
      <header className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <p className="th-caption">Content Publishing</p>
            <h1 className="th-h2">Manage Talent Posts</h1>
            <p className="th-body-sm max-w-2xl">
              Publish natural-colour photos and videos with captions and talent categories. Manage
              visibility or edit your published posts anytime.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" size="sm" asChild>
              <Link href="/settings/profile">Profile Settings</Link>
            </Button>
            <Button type="button" size="sm" onClick={openCreateComposer}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Post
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

      {/* Inline Post Composer Card */}
      {composerOpen ? (
        <Card className="border-foreground/30 bg-background">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>{editingPost ? 'Edit Post' : 'Create New Post'}</CardTitle>
                <CardDescription>
                  Select 1–10 ready media attachments, arrange their display order, and publish in
                  natural colour.
                </CardDescription>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={closeComposer}>
                <X className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">Close composer</span>
              </Button>
            </div>
          </CardHeader>
          <form onSubmit={handleSubmitPost} noValidate>
            <CardContent className="space-y-5">
              {formError ? (
                <div
                  role="alert"
                  className="rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
                >
                  {formError}
                </div>
              ) : null}

              {/* Caption */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="post-caption" className="text-sm font-medium text-foreground">
                    Caption <span aria-hidden="true">*</span>
                  </label>
                  <span className="th-caption">{caption.length} / 2000</span>
                </div>
                <Textarea
                  id="post-caption"
                  name="caption"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Share context about your performance, artwork, process, or milestone..."
                  rows={4}
                  maxLength={2000}
                  aria-invalid={Boolean(fieldErrors.caption)}
                />
                {fieldErrors.caption ? (
                  <p role="alert" className="text-xs font-medium text-foreground">
                    {fieldErrors.caption}
                  </p>
                ) : null}
              </div>

              {/* Category + Visibility */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="post-category" className="text-sm font-medium text-foreground">
                    Talent Category (optional)
                  </label>
                  <select
                    id="post-category"
                    name="categoryId"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Unspecified</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <span className="text-sm font-medium text-foreground">Visibility</span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button
                      type="button"
                      variant={visibility === 'PUBLIC' ? 'default' : 'outline'}
                      onClick={() => setVisibility('PUBLIC')}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      PUBLIC
                    </Button>
                    <Button
                      type="button"
                      variant={visibility === 'PRIVATE' ? 'default' : 'outline'}
                      onClick={() => setVisibility('PRIVATE')}
                    >
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                      PRIVATE
                    </Button>
                  </div>
                </div>
              </div>

              {/* Media Picker + Inline Upload + Ordering */}
              <div className="space-y-3 rounded-md border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-medium text-foreground">
                      Media Attachments ({selectedAssetIds.length} / 10){' '}
                      <span aria-hidden="true">*</span>
                    </span>
                    <p className="th-caption">
                      Pick uploaded assets below or upload a new natural-colour photo/video.
                    </p>
                  </div>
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
                  <div className="space-y-3 rounded-md border border-border bg-background p-3">
                    <div className="flex flex-wrap gap-2">
                      {UPLOAD_KIND_OPTIONS.map((opt) => (
                        <Button
                          key={opt.value}
                          type="button"
                          size="sm"
                          variant={uploadCategory === opt.value ? 'default' : 'outline'}
                          disabled={isUploading}
                          onClick={() => setUploadCategory(opt.value)}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={selectedUploadMeta?.accept}
                        aria-label="Upload new post media file"
                        disabled={isUploading || capabilities?.enabled === false}
                        onChange={handleUploadNewMedia}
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
                        </span>
                      ) : null}
                    </div>
                    {uploadError ? (
                      <p role="alert" className="text-xs font-medium text-foreground">
                        {uploadError}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* Selected Ordered Attachments */}
                {selectedAssetIds.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Selected Attachment Order
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {selectedAssetIds.map((assetId, idx) => {
                        const asset = assetMap.get(assetId);
                        const fallbackMedia = editingPost?.media.find(
                          (m) => m.mediaAssetId === assetId,
                        );
                        const src = asset?.secureUrl ?? fallbackMedia?.mediaUrl ?? '';
                        const poster =
                          asset?.thumbnailUrl ?? fallbackMedia?.thumbnailUrl ?? undefined;
                        const resourceType =
                          asset?.resourceType ?? fallbackMedia?.resourceType ?? 'IMAGE';

                        return (
                          <div
                            key={assetId}
                            className="overflow-hidden rounded-md border border-border bg-background"
                          >
                            <TalentMedia
                              type={resourceType === 'VIDEO' ? 'video' : 'image'}
                              src={src}
                              poster={poster}
                              alt={`Attachment ${idx + 1}`}
                              aspectRatio="4:3"
                              objectFit="contain"
                              controls={resourceType === 'VIDEO'}
                              className="rounded-none border-x-0 border-t-0"
                            />
                            <div className="flex items-center justify-between gap-1 px-2.5 py-2">
                              <span className="th-caption">#{idx + 1}</span>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`Move attachment ${idx + 1} left`}
                                  disabled={idx === 0}
                                  onClick={() => moveAttachment(idx, -1)}
                                >
                                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`Move attachment ${idx + 1} right`}
                                  disabled={idx === selectedAssetIds.length - 1}
                                  onClick={() => moveAttachment(idx, 1)}
                                >
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`Remove attachment ${idx + 1}`}
                                  onClick={() => toggleMediaSelection(assetId)}
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Available Ready Media Pool */}
                {mediaAssets.length > 0 ? (
                  <div className="space-y-2 border-t border-border pt-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Your Ready Media Library
                    </p>
                    <div className="grid max-h-56 grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-4">
                      {mediaAssets.map((asset) => {
                        const isPicked = selectedAssetIds.includes(asset.id);
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            aria-pressed={isPicked}
                            onClick={() => toggleMediaSelection(asset.id)}
                            className={
                              isPicked
                                ? 'flex flex-col overflow-hidden rounded-md border-2 border-foreground bg-background text-left'
                                : 'flex flex-col overflow-hidden rounded-md border border-border bg-background text-left hover:border-foreground/50'
                            }
                          >
                            <TalentMedia
                              type={asset.resourceType === 'VIDEO' ? 'video' : 'image'}
                              src={asset.secureUrl ?? ''}
                              poster={asset.thumbnailUrl ?? undefined}
                              alt={`${asset.category} media library item`}
                              aspectRatio="4:3"
                              objectFit="cover"
                              controls={false}
                              className="rounded-none border-x-0 border-t-0"
                            />
                            <div className="flex items-center justify-between px-2 py-1">
                              <span className="text-xs font-medium text-foreground">
                                {isPicked
                                  ? 'Attached'
                                  : asset.resourceType === 'VIDEO'
                                    ? 'Video'
                                    : 'Image'}
                              </span>
                              <span className="th-caption">
                                {formatBytesCompact(asset.sizeBytes)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="th-caption">
                    No ready media assets uploaded yet. Use the uploader above.
                  </p>
                )}

                {fieldErrors.mediaAssetIds ? (
                  <p role="alert" className="text-xs font-medium text-foreground">
                    {fieldErrors.mediaAssetIds}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <Button type="button" variant="outline" disabled={isSaving} onClick={closeComposer}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSaving || isUploading}>
                  {isSaving ? 'Saving...' : editingPost ? 'Save Post Changes' : 'Publish Post'}
                </Button>
              </div>
            </CardContent>
          </form>
        </Card>
      ) : null}

      {/* Creator Posts List */}
      <section aria-label="Your posts" className="space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="th-h2">Your Posts</h2>
          <span className="th-caption">
            {posts.length} {posts.length === 1 ? 'post' : 'posts'}
          </span>
        </div>

        {posts.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" aria-hidden="true" />}
            title="No posts published yet"
            description="Create your first post with natural-colour photos or videos to showcase recent creative work."
            action={
              <Button type="button" size="sm" onClick={openCreateComposer}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create First Post
              </Button>
            }
          />
        ) : (
          <div className="space-y-5">
            {posts.map((post) => (
              <Card key={post.id} className="overflow-hidden border-border bg-card">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={post.visibility === 'PUBLIC' ? 'default' : 'outline'}>
                        {post.visibility}
                      </Badge>
                      {post.category ? (
                        <Badge variant="secondary">{post.category.name}</Badge>
                      ) : null}
                      <span className="th-caption">{formatRecognitionDate(post.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditComposer(post)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Delete post ${post.id}`}
                        onClick={() => setDeleteTarget(post)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="whitespace-pre-line text-sm text-foreground">{post.caption}</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {post.media.map((item, idx) => (
                      <TalentMedia
                        key={item.id}
                        type={item.resourceType === 'VIDEO' ? 'video' : 'image'}
                        src={item.mediaUrl}
                        poster={item.thumbnailUrl ?? undefined}
                        alt={`Post attachment ${idx + 1}`}
                        aspectRatio="4:3"
                        objectFit="contain"
                        controls={item.resourceType === 'VIDEO'}
                        className="bg-background"
                      />
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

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
            <DialogTitle>Delete Post?</DialogTitle>
            <DialogDescription>
              This post will be removed from your profile and feeds. Media files still referenced by
              your avatar, cover, portfolio, achievements, or other active posts will be preserved.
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
