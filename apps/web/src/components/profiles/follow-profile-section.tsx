'use client';

import * as React from 'react';
import Link from 'next/link';
import { Users } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  fetchFollowers,
  fetchFollowing,
  fetchFollowStatus,
  followCreator,
  unfollowCreator,
  type FollowStatusResponse,
  type PublicFollowListUser,
} from '@/lib/follows';

interface FollowProfileSectionProps {
  username: string;
}

const FOLLOW_LIST_LIMIT = 20;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first) return 'TH';
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function FollowProfileSection({ username }: FollowProfileSectionProps) {
  const { status } = useAuth();
  const isAuthenticated = status === 'authenticated';

  const [followStatus, setFollowStatus] = React.useState<FollowStatusResponse | null>(null);
  const [isMutating, setIsMutating] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [showAuthPrompt, setShowAuthPrompt] = React.useState(false);

  const [activeList, setActiveList] = React.useState<'followers' | 'following' | null>(null);
  const [listUsers, setListUsers] = React.useState<PublicFollowListUser[]>([]);
  const [listCursor, setListCursor] = React.useState<string | null>(null);
  const [listHasMore, setListHasMore] = React.useState(false);
  const [isListLoading, setIsListLoading] = React.useState(false);
  const [isListLoadingMore, setIsListLoadingMore] = React.useState(false);
  const [listError, setListError] = React.useState<string | null>(null);
  const [listReloadKey, setListReloadKey] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchFollowStatus(username, controller.signal)
      .then((data) => {
        setFollowStatus(data);
      })
      .catch(() => {
        // Gracefully keep UI unobtrusive if follow-status is unavailable
      });
    return () => controller.abort();
  }, [username, status]);

  React.useEffect(() => {
    if (!activeList) return;
    const controller = new AbortController();
    const loader = activeList === 'followers' ? fetchFollowers : fetchFollowing;

    loader(username, { limit: FOLLOW_LIST_LIMIT, signal: controller.signal })
      .then((result) => {
        setListUsers(result.users);
        setListCursor(result.nextCursor);
        setListHasMore(result.hasMore);
        setListError(null);
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === 'AbortError') return;
        setListError(error instanceof Error ? error.message : 'Unable to load list.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsListLoading(false);
        }
      });

    return () => controller.abort();
  }, [activeList, username, listReloadKey]);

  const openListDialog = (mode: 'followers' | 'following') => {
    setActiveList(mode);
    setListUsers([]);
    setListCursor(null);
    setListHasMore(false);
    setListError(null);
    setIsListLoading(true);
  };

  const handleLoadMoreList = async () => {
    if (!activeList || !listHasMore || !listCursor || isListLoadingMore) return;
    setIsListLoadingMore(true);
    setListError(null);

    const loader = activeList === 'followers' ? fetchFollowers : fetchFollowing;
    try {
      const result = await loader(username, { cursor: listCursor, limit: FOLLOW_LIST_LIMIT });
      setListUsers((prev) => {
        const seen = new Set(prev.map((u) => u.username));
        return [...prev, ...result.users.filter((u) => !seen.has(u.username))];
      });
      setListCursor(result.nextCursor);
      setListHasMore(result.hasMore);
    } catch (error: unknown) {
      setListError(error instanceof Error ? error.message : 'Failed to load more.');
    } finally {
      setIsListLoadingMore(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!followStatus || isMutating) return;

    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      setActionError(null);
      return;
    }

    setActionError(null);
    setShowAuthPrompt(false);

    const nextFollowing = !followStatus.viewerIsFollowing;
    const optimisticCount = Math.max(followStatus.followerCount + (nextFollowing ? 1 : -1), 0);
    const previous = followStatus;

    setIsMutating(true);
    setFollowStatus({
      ...followStatus,
      viewerIsFollowing: nextFollowing,
      followerCount: optimisticCount,
    });

    try {
      const result = nextFollowing
        ? await followCreator(username)
        : await unfollowCreator(username);
      setFollowStatus((curr) =>
        curr
          ? {
              ...curr,
              viewerIsFollowing: result.following,
              followerCount: result.followerCount,
            }
          : curr,
      );
    } catch (error: unknown) {
      setFollowStatus(previous);
      setActionError(error instanceof Error ? error.message : 'Could not update follow status.');
    } finally {
      setIsMutating(false);
    }
  };

  if (!followStatus) {
    return null;
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => openListDialog('followers')}
          className="h-8 px-2 text-xs text-foreground"
        >
          <span className="font-semibold">{followStatus.followerCount}</span>
          <span className="text-muted-foreground">
            {followStatus.followerCount === 1 ? 'follower' : 'followers'}
          </span>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => openListDialog('following')}
          className="h-8 px-2 text-xs text-foreground"
        >
          <span className="font-semibold">{followStatus.followingCount}</span>
          <span className="text-muted-foreground">following</span>
        </Button>

        {!followStatus.isOwnProfile ? (
          <Button
            type="button"
            size="sm"
            variant={followStatus.viewerIsFollowing ? 'secondary' : 'default'}
            disabled={isMutating}
            aria-pressed={followStatus.viewerIsFollowing}
            onClick={() => void handleToggleFollow()}
          >
            {followStatus.viewerIsFollowing ? 'Following' : 'Follow'}
          </Button>
        ) : null}
      </div>

      {showAuthPrompt ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-md border border-border bg-muted p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-xs text-foreground">
            Sign in to follow creators and see their posts in your Following feed.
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

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-foreground"
        >
          {actionError}
        </div>
      ) : null}

      <Dialog
        open={Boolean(activeList)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setActiveList(null);
        }}
      >
        <DialogContent className="flex max-h-[80vh] flex-col gap-4 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{activeList === 'followers' ? 'Followers' : 'Following'}</DialogTitle>
            <DialogDescription>
              {activeList === 'followers'
                ? `Eligible creators following @${username}`
                : `Eligible creators followed by @${username}`}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            {isListLoading ? (
              <div aria-label="Loading follow list" className="space-y-3">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 rounded-md border border-border p-3"
                  >
                    <Skeleton className="h-9 w-9 rounded-full" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                ))}
              </div>
            ) : listError ? (
              <ErrorState
                title="Could not load list"
                message={listError}
                onRetry={() => {
                  setIsListLoading(true);
                  setListError(null);
                  setListReloadKey((k) => k + 1);
                }}
              />
            ) : listUsers.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" aria-hidden="true" />}
                title={activeList === 'followers' ? 'No followers yet' : 'Not following anyone yet'}
                description={
                  activeList === 'followers'
                    ? 'When eligible creators follow this profile, they will appear here.'
                    : 'Followed creators will appear here.'
                }
              />
            ) : (
              <div className="space-y-2.5">
                {listUsers.map((entry) => (
                  <Link
                    key={entry.username}
                    href={`/u/${encodeURIComponent(entry.username)}`}
                    onClick={() => setActiveList(null)}
                    className="flex items-center justify-between gap-3 rounded-md border border-border bg-card p-3 transition-colors hover:bg-muted"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="h-9 w-9 border border-border">
                        {entry.avatarUrl ? (
                          <AvatarImage src={entry.avatarUrl} alt={entry.displayName} />
                        ) : null}
                        <AvatarFallback className="text-xs">
                          {getInitials(entry.displayName)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {entry.displayName}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">@{entry.username}</p>
                      </div>
                    </div>
                    {entry.primaryCategory ? (
                      <Badge variant="outline" className="shrink-0 text-[11px]">
                        {entry.primaryCategory.name}
                      </Badge>
                    ) : null}
                  </Link>
                ))}

                {listHasMore && listCursor ? (
                  <div className="flex justify-center pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isListLoadingMore}
                      onClick={() => void handleLoadMoreList()}
                    >
                      {isListLoadingMore ? 'Loading more...' : 'Load More'}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
