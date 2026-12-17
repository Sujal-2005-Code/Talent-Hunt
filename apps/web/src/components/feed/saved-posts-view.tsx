'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bookmark } from 'lucide-react';
import { RoleGuard } from '@/components/auth/role-guard';
import { FeedCard } from '@/components/feed/feed-card';
import { PostCommentsDialog } from '@/components/feed/post-comments-dialog';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  fetchSavedPosts,
  likePost,
  unbookmarkPost,
  unlikePost,
  type PublicFeedPost,
} from '@/lib/feed';

const SAVED_PAGE_LIMIT = 12;

function SavedPostsContent() {
  const [posts, setPosts] = React.useState<PublicFeedPost[]>([]);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [likingIds, setLikingIds] = React.useState<ReadonlySet<string>>(() => new Set());
  const [bookmarkingIds, setBookmarkingIds] = React.useState<ReadonlySet<string>>(() => new Set());
  const [commentsPostId, setCommentsPostId] = React.useState<string | null>(null);

  const activeCommentsPost = React.useMemo(
    () => posts.find((item) => item.id === commentsPostId) ?? null,
    [posts, commentsPostId],
  );

  const handleCommentCountChange = React.useCallback((postId: string, commentCount: number) => {
    setPosts((prev) => prev.map((item) => (item.id === postId ? { ...item, commentCount } : item)));
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();

    fetchSavedPosts({
      limit: SAVED_PAGE_LIMIT,
      signal: controller.signal,
    })
      .then((result) => {
        setPosts(result.posts);
        setNextCursor(result.nextCursor);
        setHasMore(result.hasMore);
        setErrorMessage(null);
        setLoadMoreError(null);
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === 'AbortError') return;
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to load your saved posts right now.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadKey]);

  const handleRetryInitial = () => {
    setIsLoading(true);
    setErrorMessage(null);
    setLoadMoreError(null);
    setReloadKey((k) => k + 1);
  };

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const result = await fetchSavedPosts({
        cursor: nextCursor,
        limit: SAVED_PAGE_LIMIT,
      });

      setPosts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const appended = result.posts.filter((item) => !seen.has(item.id));
        return [...prev, ...appended];
      });
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (error: unknown) {
      setLoadMoreError(
        error instanceof Error ? error.message : 'Failed to load additional saved posts.',
      );
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleToggleLike = async (post: PublicFeedPost) => {
    if (likingIds.has(post.id)) return;
    setActionError(null);

    const nextLiked = !post.viewerHasLiked;
    const optimisticLikeCount = Math.max(post.likeCount + (nextLiked ? 1 : -1), 0);

    setLikingIds((prev) => new Set(prev).add(post.id));
    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? { ...item, viewerHasLiked: nextLiked, likeCount: optimisticLikeCount }
          : item,
      ),
    );

    try {
      const result = nextLiked ? await likePost(post.id) : await unlikePost(post.id);
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, viewerHasLiked: result.liked, likeCount: result.likeCount }
            : item,
        ),
      );
    } catch (error: unknown) {
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, viewerHasLiked: post.viewerHasLiked, likeCount: post.likeCount }
            : item,
        ),
      );
      setActionError(
        error instanceof Error ? error.message : 'Could not update like status. Please try again.',
      );
    } finally {
      setLikingIds((prev) => {
        const next = new Set(prev);
        next.delete(post.id);
        return next;
      });
    }
  };

  const handleUnbookmark = async (post: PublicFeedPost) => {
    if (bookmarkingIds.has(post.id)) return;
    setActionError(null);

    const previousIndex = posts.findIndex((item) => item.id === post.id);
    if (previousIndex === -1) return;

    setBookmarkingIds((prev) => new Set(prev).add(post.id));
    setPosts((prev) => prev.filter((item) => item.id !== post.id));

    try {
      await unbookmarkPost(post.id);
    } catch (error: unknown) {
      setPosts((prev) => {
        if (prev.some((item) => item.id === post.id)) return prev;
        const copy = [...prev];
        copy.splice(Math.min(previousIndex, copy.length), 0, post);
        return copy;
      });
      setActionError(
        error instanceof Error ? error.message : 'Could not remove bookmark. Please try again.',
      );
    } finally {
      setBookmarkingIds((prev) => {
        const next = new Set(prev);
        next.delete(post.id);
        return next;
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Private Collection
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Saved Posts
          </h1>
          <p className="text-sm text-muted-foreground">
            Bookmarked talent showcases visible only to your account.
          </p>
        </div>

        <Button variant="outline" size="sm" asChild>
          <Link href="/feed">Browse Discovery Feed</Link>
        </Button>
      </header>

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-muted px-4 py-3 text-sm text-foreground"
        >
          {actionError}
        </div>
      ) : null}

      {isLoading ? (
        <div aria-label="Loading saved posts" className="space-y-6">
          {[0, 1].map((index) => (
            <div key={index} className="space-y-4 rounded-md border border-border bg-card p-6">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="aspect-video w-full rounded-sm" />
            </div>
          ))}
        </div>
      ) : errorMessage ? (
        <ErrorState
          title="Could not load saved posts"
          message={errorMessage}
          onRetry={handleRetryInitial}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-6 w-6" aria-hidden="true" />}
          title="No saved posts yet"
          description="Save showcases from the Discovery feed to revisit creators and references anytime."
          action={
            <Button variant="outline" asChild>
              <Link href="/feed">Explore Discovery Feed</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="space-y-6">
            {posts.map((post) => (
              <FeedCard
                key={post.id}
                post={post}
                onToggleLike={(target) => void handleToggleLike(target)}
                onToggleBookmark={(target) => void handleUnbookmark(target)}
                onOpenComments={(target) => setCommentsPostId(target.id)}
                isLiking={likingIds.has(post.id)}
                isBookmarking={bookmarkingIds.has(post.id)}
              />
            ))}
          </div>

          {loadMoreError ? (
            <ErrorState
              title="Could not load more saved posts"
              message={loadMoreError}
              onRetry={() => void handleLoadMore()}
            />
          ) : null}

          {hasMore && nextCursor ? (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isLoadingMore}
                onClick={() => void handleLoadMore()}
              >
                {isLoadingMore ? 'Loading more...' : 'Load More'}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <PostCommentsDialog
        post={activeCommentsPost}
        open={Boolean(activeCommentsPost)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setCommentsPostId(null);
        }}
        onCommentCountChange={handleCommentCountChange}
      />
    </div>
  );
}

export function SavedPostsView() {
  return (
    <RoleGuard permissions={['content:engage']}>
      <SavedPostsContent />
    </RoleGuard>
  );
}
