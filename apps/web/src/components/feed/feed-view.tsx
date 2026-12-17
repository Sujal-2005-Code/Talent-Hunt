'use client';

import * as React from 'react';
import Link from 'next/link';
import { Compass } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { FeedCard } from '@/components/feed/feed-card';
import { PostCommentsDialog } from '@/components/feed/post-comments-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  bookmarkPost,
  fetchPublicFeed,
  fetchPublicFeedCategories,
  likePost,
  unbookmarkPost,
  unlikePost,
  type PublicFeedCategoryItem,
  type PublicFeedPost,
} from '@/lib/feed';

const FEED_PAGE_LIMIT = 12;

export function FeedView() {
  const { status } = useAuth();
  const isAuthenticated = status === 'authenticated';

  const [activeTab, setActiveTab] = React.useState<'discover' | 'following'>('discover');
  const [categories, setCategories] = React.useState<PublicFeedCategoryItem[]>([]);
  const [selectedCategory, setSelectedCategory] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [posts, setPosts] = React.useState<PublicFeedPost[]>([]);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = React.useState<string | null>(null);
  const [engagementError, setEngagementError] = React.useState<string | null>(null);
  const [showAuthPrompt, setShowAuthPrompt] = React.useState(false);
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
    fetchPublicFeedCategories(controller.signal)
      .then((items) => {
        setCategories(items);
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === 'AbortError') return;
        setCategories([]);
      });
    return () => controller.abort();
  }, []);

  React.useEffect(() => {
    if (activeTab === 'following' && !isAuthenticated) {
      return;
    }

    const controller = new AbortController();

    fetchPublicFeed({
      tab: activeTab,
      category: selectedCategory,
      limit: FEED_PAGE_LIMIT,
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
          error instanceof Error ? error.message : 'Unable to load the discovery feed right now.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [activeTab, selectedCategory, reloadKey, status, isAuthenticated]);

  const handleTabChange = (nextValue: string) => {
    const nextTab = nextValue === 'following' ? 'following' : 'discover';
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    setErrorMessage(null);
    setLoadMoreError(null);
    setEngagementError(null);
    setShowAuthPrompt(false);
    if (nextTab === 'following' && !isAuthenticated) {
      setIsLoading(false);
      setPosts([]);
      setNextCursor(null);
      setHasMore(false);
    } else {
      setIsLoading(true);
    }
  };

  const handleSelectCategory = (slug: string | null) => {
    setSelectedCategory(slug);
    setIsLoading(true);
    setErrorMessage(null);
    setLoadMoreError(null);
    setEngagementError(null);
  };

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
      const result = await fetchPublicFeed({
        tab: activeTab,
        category: selectedCategory,
        cursor: nextCursor,
        limit: FEED_PAGE_LIMIT,
      });

      setPosts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const appended = result.posts.filter((item) => !seen.has(item.id));
        return [...prev, ...appended];
      });
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (error: unknown) {
      setLoadMoreError(error instanceof Error ? error.message : 'Failed to load additional posts.');
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleToggleLike = async (post: PublicFeedPost) => {
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      setEngagementError(null);
      return;
    }

    if (likingIds.has(post.id)) return;
    setEngagementError(null);
    setShowAuthPrompt(false);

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
      setEngagementError(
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

  const handleToggleBookmark = async (post: PublicFeedPost) => {
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      setEngagementError(null);
      return;
    }

    if (bookmarkingIds.has(post.id)) return;
    setEngagementError(null);
    setShowAuthPrompt(false);

    const nextBookmarked = !post.viewerHasBookmarked;

    setBookmarkingIds((prev) => new Set(prev).add(post.id));
    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id ? { ...item, viewerHasBookmarked: nextBookmarked } : item,
      ),
    );

    try {
      const result = nextBookmarked ? await bookmarkPost(post.id) : await unbookmarkPost(post.id);
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id ? { ...item, viewerHasBookmarked: result.bookmarked } : item,
        ),
      );
    } catch (error: unknown) {
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id ? { ...item, viewerHasBookmarked: post.viewerHasBookmarked } : item,
        ),
      );
      setEngagementError(
        error instanceof Error ? error.message : 'Could not update bookmark. Please try again.',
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
      <header className="space-y-4 border-b border-border pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
              Public Discovery
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Discover Talent
            </h1>
            <p className="text-sm text-muted-foreground">
              Explore recent public showcases from verified creators across disciplines.
            </p>
          </div>

          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full sm:w-auto">
            <TabsList aria-label="Feed mode">
              <TabsTrigger value="discover">Discover</TabsTrigger>
              <TabsTrigger value="following">Following</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <nav aria-label="Filter posts by talent category" className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={selectedCategory === null ? 'default' : 'outline'}
            aria-pressed={selectedCategory === null}
            onClick={() => handleSelectCategory(null)}
          >
            All Categories
          </Button>
          {categories.map((category) => {
            const isSelected = selectedCategory === category.slug;
            return (
              <Button
                key={category.slug}
                type="button"
                size="sm"
                variant={isSelected ? 'default' : 'outline'}
                aria-pressed={isSelected}
                onClick={() => handleSelectCategory(category.slug)}
              >
                {category.name}
              </Button>
            );
          })}
        </nav>
      </header>

      {showAuthPrompt ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-foreground">
            Sign in to like creator posts and save showcases to your private bookmarks.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowAuthPrompt(false)}>
              Dismiss
            </Button>
            <Button size="sm" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
          </div>
        </div>
      ) : null}

      {engagementError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-muted px-4 py-3 text-sm text-foreground"
        >
          {engagementError}
        </div>
      ) : null}

      {activeTab === 'following' && !isAuthenticated ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" aria-hidden="true" />}
          title="Sign in to view your Following feed"
          description="Follow creators on Talent Hunt to see their latest public showcases in one place."
          action={
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
          }
        />
      ) : isLoading ? (
        <div aria-label="Loading discovery feed" className="space-y-6">
          {[0, 1, 2].map((index) => (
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
          title="Could not load discovery feed"
          message={errorMessage}
          onRetry={handleRetryInitial}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" aria-hidden="true" />}
          title={
            activeTab === 'following'
              ? 'No posts in your Following feed yet'
              : selectedCategory
                ? 'No public posts in this category yet'
                : 'No public posts yet'
          }
          description={
            activeTab === 'following'
              ? 'Follow creators in the Discover feed to see their latest showcases here.'
              : selectedCategory
                ? 'Try selecting another talent category or return to all categories.'
                : 'Public showcases from verified creators will appear here as they publish.'
          }
          action={
            activeTab === 'following' ? (
              <Button type="button" variant="outline" onClick={() => handleTabChange('discover')}>
                Browse Discover Feed
              </Button>
            ) : selectedCategory ? (
              <Button type="button" variant="outline" onClick={() => handleSelectCategory(null)}>
                View All Categories
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Showing {posts.length} {posts.length === 1 ? 'post' : 'posts'}
            </span>
            {selectedCategory ? (
              <Badge variant="outline">
                Category:{' '}
                {categories.find((c) => c.slug === selectedCategory)?.name ?? selectedCategory}
              </Badge>
            ) : null}
          </div>

          <div className="space-y-6">
            {posts.map((post) => (
              <FeedCard
                key={post.id}
                post={post}
                onToggleLike={(target) => void handleToggleLike(target)}
                onToggleBookmark={(target) => void handleToggleBookmark(target)}
                onOpenComments={(target) => setCommentsPostId(target.id)}
                isLiking={likingIds.has(post.id)}
                isBookmarking={bookmarkingIds.has(post.id)}
              />
            ))}
          </div>

          {loadMoreError ? (
            <ErrorState
              title="Could not load more posts"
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
