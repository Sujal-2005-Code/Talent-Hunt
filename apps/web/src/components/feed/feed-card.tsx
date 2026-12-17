import Link from 'next/link';
import { Bookmark, Heart, MessageSquare } from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import type { PublicFeedPost } from '@/lib/feed';

interface FeedCardProps {
  post: PublicFeedPost;
  onToggleLike?: (post: PublicFeedPost) => void;
  onToggleBookmark?: (post: PublicFeedPost) => void;
  onOpenComments?: (post: PublicFeedPost) => void;
  isLiking?: boolean;
  isBookmarking?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first) return 'TH';
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function formatPostDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function FeedCard({
  post,
  onToggleLike,
  onToggleBookmark,
  onOpenComments,
  isLiking = false,
  isBookmarking = false,
}: FeedCardProps) {
  const profileHref = `/u/${encodeURIComponent(post.creator.username)}`;
  const formattedDate = formatPostDate(post.createdAt);

  return (
    <Card className="overflow-hidden border-border bg-card">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={profileHref}
            className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            aria-label={`View ${post.creator.displayName} profile`}
          >
            <Avatar className="h-10 w-10 border border-border">
              {post.creator.avatarUrl ? (
                <AvatarImage src={post.creator.avatarUrl} alt={post.creator.displayName} />
              ) : null}
              <AvatarFallback>{getInitials(post.creator.displayName)}</AvatarFallback>
            </Avatar>
          </Link>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Link
                href={profileHref}
                className="truncate text-sm font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {post.creator.displayName}
              </Link>
              {post.creator.primaryCategory ? (
                <Badge variant="outline" className="text-[11px]">
                  {post.creator.primaryCategory.name}
                </Badge>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <Link href={profileHref} className="hover:text-foreground">
                @{post.creator.username}
              </Link>
              {formattedDate ? (
                <>
                  <span aria-hidden="true">·</span>
                  <time dateTime={post.createdAt}>{formattedDate}</time>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {post.category ? (
          <Badge variant="secondary" className="shrink-0">
            {post.category.name}
          </Badge>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
          {post.caption}
        </p>

        {post.media.length > 0 ? (
          <div
            className={
              post.media.length > 1 ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : 'grid grid-cols-1'
            }
          >
            {post.media.map((item, index) => (
              <TalentMedia
                key={item.id}
                src={item.mediaUrl}
                type={item.resourceType === 'VIDEO' ? 'video' : 'image'}
                alt={`${post.creator.displayName} talent showcase ${index + 1}`}
                poster={item.thumbnailUrl ?? undefined}
                aspectRatio={post.media.length > 1 ? '1:1' : '16:9'}
                objectFit="contain"
                controls={item.resourceType === 'VIDEO'}
                className="bg-muted"
              />
            ))}
          </div>
        ) : null}
      </CardContent>

      <CardFooter className="flex items-center justify-between gap-4 border-t border-border pt-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-3">
          {onToggleLike ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isLiking}
              aria-pressed={post.viewerHasLiked}
              aria-label={post.viewerHasLiked ? 'Unlike post' : 'Like post'}
              onClick={() => onToggleLike(post)}
              className="h-8 gap-1.5 px-2 text-xs text-foreground"
            >
              <Heart
                className={post.viewerHasLiked ? 'h-3.5 w-3.5 fill-current' : 'h-3.5 w-3.5'}
                aria-hidden="true"
              />
              <span>
                {post.likeCount} {post.likeCount === 1 ? 'like' : 'likes'}
              </span>
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Heart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {post.likeCount} {post.likeCount === 1 ? 'like' : 'likes'}
              </span>
            </span>
          )}

          {onOpenComments ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Open comments (${post.commentCount})`}
              onClick={() => onOpenComments(post)}
              className="h-8 gap-1.5 px-2 text-xs text-foreground"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
              </span>
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-1">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
              </span>
            </span>
          )}
        </div>

        {onToggleBookmark ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBookmarking}
            aria-pressed={post.viewerHasBookmarked}
            aria-label={post.viewerHasBookmarked ? 'Remove bookmark' : 'Save post'}
            onClick={() => onToggleBookmark(post)}
            className="h-8 gap-1.5 px-2 text-xs text-foreground"
          >
            <Bookmark
              className={post.viewerHasBookmarked ? 'h-3.5 w-3.5 fill-current' : 'h-3.5 w-3.5'}
              aria-hidden="true"
            />
            <span>{post.viewerHasBookmarked ? 'Saved' : 'Save'}</span>
          </Button>
        ) : null}
      </CardFooter>
    </Card>
  );
}
