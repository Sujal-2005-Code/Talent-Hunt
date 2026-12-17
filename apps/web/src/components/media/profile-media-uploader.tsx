'use client';

import * as React from 'react';
import { RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/errors';
import {
  deleteMediaAsset,
  formatBytesCompact,
  type MediaAssetData,
  type MediaCapabilitiesData,
  uploadSignedMediaAsset,
  validateClientMediaFile,
} from '@/lib/media-upload';

interface ProfileMediaUploaderProps {
  category: 'PROFILE_AVATAR' | 'PROFILE_COVER';
  title: string;
  description: string;
  currentUrl: string | null;
  currentAssetId: string | null;
  fallbackInitials?: string;
  capabilities: MediaCapabilitiesData | null;
  onSuccess: (asset: MediaAssetData | null) => Promise<void> | void;
}

export function ProfileMediaUploader({
  category,
  title,
  description,
  currentUrl,
  currentAssetId,
  fallbackInitials = 'TH',
  capabilities,
  onSuccess,
}: ProfileMediaUploaderProps) {
  const inputId = React.useId();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cancelRef = React.useRef<(() => void) | null>(null);

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = React.useState<string | null>(null);
  const [isUploading, setIsUploading] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [progress, setProgress] = React.useState<number>(0);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [isDragActive, setIsDragActive] = React.useState(false);

  React.useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const storageDisabled = capabilities !== null && !capabilities.enabled;
  const maxBytes =
    capabilities?.limits?.[category]?.maxBytes ??
    (category === 'PROFILE_AVATAR' ? 2 * 1024 * 1024 : 5 * 1024 * 1024);

  const displayPreviewUrl = localPreviewUrl ?? currentUrl;

  const beginUpload = async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);

    const validationError = validateClientMediaFile(file, category, capabilities);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    if (storageDisabled) {
      setErrorMessage(
        'Cloud media storage is not configured in this environment. Uploading is disabled.',
      );
      return;
    }

    setSelectedFile(file);
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    const nextObjectUrl =
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
    setLocalPreviewUrl(nextObjectUrl);

    setIsUploading(true);
    setProgress(0);
    cancelRef.current = null;

    try {
      const asset = await uploadSignedMediaAsset({
        file,
        category,
        onProgress: setProgress,
        onCancelHandle: (fn) => {
          cancelRef.current = fn;
        },
      });
      setStatusMessage(`${title} updated successfully.`);
      setSelectedFile(null);
      if (nextObjectUrl) {
        URL.revokeObjectURL(nextObjectUrl);
        setLocalPreviewUrl(null);
      }
      await onSuccess(asset);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 499) {
        setErrorMessage('Upload cancelled.');
      } else if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(`Unable to upload ${title.toLowerCase()} right now.`);
      }
    } finally {
      setIsUploading(false);
      cancelRef.current = null;
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void beginUpload(file);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    if (isUploading || isDeleting || storageDisabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void beginUpload(file);
    }
  };

  const handleCancel = () => {
    cancelRef.current?.();
  };

  const handleRetry = () => {
    if (selectedFile) {
      void beginUpload(selectedFile);
    }
  };

  const handleDelete = async () => {
    if (!currentAssetId) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsDeleting(true);
    try {
      await deleteMediaAsset(currentAssetId);
      setStatusMessage(`${title} removed.`);
      setSelectedFile(null);
      await onSuccess(null);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : `Unable to remove ${title.toLowerCase()}.`,
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="th-caption mt-0.5 text-muted-foreground">
            {description} · Max {formatBytesCompact(maxBytes)} (JPEG, PNG, WebP)
          </p>
        </div>

        {currentAssetId ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isUploading || isDeleting}
            onClick={() => void handleDelete()}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isDeleting ? 'Removing...' : 'Remove'}</span>
          </Button>
        ) : null}
      </div>

      {/* Visual preview in natural original colours */}
      {category === 'PROFILE_AVATAR' ? (
        <div className="flex items-center gap-4">
          <Avatar className="h-20 w-20 shrink-0 border border-border bg-muted">
            {displayPreviewUrl ? (
              <AvatarImage
                src={displayPreviewUrl}
                alt={`${title} preview`}
                className="talent-media object-cover"
              />
            ) : null}
            <AvatarFallback className="text-lg font-semibold text-foreground">
              {fallbackInitials}
            </AvatarFallback>
          </Avatar>
          <p className="th-body-sm text-muted-foreground">
            Natural colours are preserved automatically with zero filters applied.
          </p>
        </div>
      ) : displayPreviewUrl ? (
        <TalentMedia
          type="image"
          src={displayPreviewUrl}
          alt={`${title} preview`}
          aspectRatio="16:9"
          className="max-h-48"
        />
      ) : (
        <div className="flex h-28 items-center justify-center rounded-md border border-dashed border-border bg-background px-4 text-center">
          <p className="th-caption text-muted-foreground">
            No cover image uploaded yet. Recommended wide landscape frame.
          </p>
        </div>
      )}

      {/* Drag & drop / upload controls */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!storageDisabled && !isUploading) setIsDragActive(true);
        }}
        onDragLeave={() => setIsDragActive(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-start justify-between gap-3 rounded-md border border-dashed p-3.5 transition-colors sm:flex-row sm:items-center ${
          isDragActive ? 'border-primary bg-muted' : 'border-border bg-background'
        }`}
      >
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={`Upload ${title}`}
          disabled={isUploading || isDeleting || storageDisabled}
          onChange={handleFileChange}
          className="sr-only"
        />

        <span className="th-caption text-muted-foreground">
          {storageDisabled
            ? 'Cloud media storage is disabled in this environment.'
            : isUploading
              ? `Uploading ${selectedFile?.name ?? title.toLowerCase()}... ${progress}%`
              : 'Drag and drop an image here, or choose a file from your device.'}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {isUploading ? (
            <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeleting || storageDisabled}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{currentUrl ? `Replace ${title}` : `Upload ${title}`}</span>
            </Button>
          )}
        </div>
      </div>

      {isUploading ? (
        <div className="space-y-1">
          <div
            role="progressbar"
            aria-label={`${title} upload progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground"
        >
          <span>{errorMessage}</span>
          {selectedFile && !isUploading && !storageDisabled ? (
            <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          className="rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground"
        >
          {statusMessage}
        </div>
      ) : null}
    </div>
  );
}
