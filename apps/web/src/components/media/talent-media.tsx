'use client';

import * as React from 'react';
import { ImageOff, VideoOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export type TalentMediaAspectRatio = '1:1' | '4:3' | '4:5' | '16:9' | '3:2' | 'auto';
export type TalentMediaFit = 'cover' | 'contain';

const ASPECT_RATIO_CLASSES: Record<TalentMediaAspectRatio, string> = {
  '1:1': 'aspect-square',
  '4:3': 'aspect-[4/3]',
  '4:5': 'aspect-[4/5]',
  '16:9': 'aspect-video',
  '3:2': 'aspect-[3/2]',
  auto: 'min-h-[200px]',
};

export interface TalentMediaProps {
  type: 'image' | 'video';
  src: string;
  alt: string;
  poster?: string;
  aspectRatio?: TalentMediaAspectRatio;
  objectFit?: TalentMediaFit;
  caption?: string;
  controls?: boolean;
  autoPlay?: boolean;
  muted?: boolean;
  loop?: boolean;
  playsInline?: boolean;
  priority?: boolean;
  className?: string;
  mediaClassName?: string;
  errorTitle?: string;
  errorMessage?: string;
  onLoadComplete?: () => void;
  onMediaError?: () => void;
}

interface TalentMediaFrameProps extends Omit<TalentMediaProps, 'caption'> {
  onRetry: () => void;
}

function TalentMediaFrame({
  type,
  src,
  alt,
  poster,
  aspectRatio = '4:3',
  objectFit = 'cover',
  controls = true,
  autoPlay = false,
  muted = false,
  loop = false,
  playsInline = true,
  priority = false,
  className,
  mediaClassName,
  errorTitle,
  errorMessage,
  onLoadComplete,
  onMediaError,
  onRetry,
}: TalentMediaFrameProps) {
  const [status, setStatus] = React.useState<'loading' | 'loaded' | 'error'>(
    src ? 'loading' : 'error',
  );

  const handleLoaded = React.useCallback(() => {
    setStatus('loaded');
    onLoadComplete?.();
  }, [onLoadComplete]);

  const handleError = React.useCallback(() => {
    setStatus('error');
    onMediaError?.();
  }, [onMediaError]);

  const handleImgRef = React.useCallback((node: HTMLImageElement | null) => {
    if (node && node.complete) {
      setStatus(node.naturalWidth > 0 ? 'loaded' : 'error');
    }
  }, []);

  const handleVideoRef = React.useCallback((node: HTMLVideoElement | null) => {
    if (node && node.readyState >= 2) {
      setStatus('loaded');
    }
  }, []);

  const fitClass = objectFit === 'contain' ? 'object-contain' : 'object-cover';

  return (
    <div
      data-talent-media=""
      className={cn(
        'talent-media relative w-full overflow-hidden rounded-md border border-border bg-muted',
        ASPECT_RATIO_CLASSES[aspectRatio],
        className,
      )}
    >
      {status === 'loading' ? (
        <Skeleton className="absolute inset-0 h-full w-full rounded-none" />
      ) : null}

      {status === 'error' ? (
        <div
          role="status"
          className="absolute inset-0 flex flex-col items-center justify-center bg-card px-4 py-6 text-center"
        >
          <div
            aria-hidden="true"
            className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
          >
            {type === 'video' ? <VideoOff className="h-4 w-4" /> : <ImageOff className="h-4 w-4" />}
          </div>
          <p className="text-sm font-medium text-foreground">
            {errorTitle ?? (type === 'video' ? 'Video unavailable' : 'Image unavailable')}
          </p>
          <p className="th-caption mt-1 max-w-xs">
            {errorMessage ?? 'Unable to load this media item right now.'}
          </p>
          {src ? (
            <Button type="button" variant="outline" size="sm" onClick={onRetry} className="mt-3">
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      {src && status !== 'error' ? (
        type === 'image' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={handleImgRef}
            src={src}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={handleLoaded}
            onError={handleError}
            style={{ filter: 'none' }}
            className={cn(
              'talent-media block h-full w-full transition-opacity duration-200',
              fitClass,
              status === 'loaded' ? 'opacity-100' : 'opacity-0',
              mediaClassName,
            )}
          />
        ) : (
          <video
            ref={handleVideoRef}
            src={src}
            poster={poster}
            aria-label={alt}
            controls={controls}
            autoPlay={autoPlay}
            muted={muted}
            loop={loop}
            playsInline={playsInline}
            preload="metadata"
            onLoadedData={handleLoaded}
            onCanPlay={handleLoaded}
            onError={handleError}
            style={{ filter: 'none' }}
            className={cn(
              'talent-media block h-full w-full bg-background transition-opacity duration-200',
              fitClass,
              status === 'loaded' ? 'opacity-100' : 'opacity-0',
              mediaClassName,
            )}
          />
        )
      ) : null}
    </div>
  );
}

/**
 * TalentMedia renders creator images and videos while strictly preserving
 * original natural colours (no grayscale, desaturation, or colour overlays)
 * and preventing layout shift during loading or error states.
 */
export function TalentMedia({ caption, ...props }: TalentMediaProps) {
  const [retryCount, setRetryCount] = React.useState(0);

  const frame = (
    <TalentMediaFrame
      key={`${props.type}:${props.src}:${retryCount}`}
      {...props}
      onRetry={() => setRetryCount((prev) => prev + 1)}
    />
  );

  if (caption) {
    return (
      <figure className="space-y-2">
        {frame}
        <figcaption className="th-caption">{caption}</figcaption>
      </figure>
    );
  }

  return frame;
}
