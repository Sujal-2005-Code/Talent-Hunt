'use client';

import * as React from 'react';
import Link from 'next/link';
import { MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
import { Textarea } from '@/components/ui/textarea';
import {
  createPostComment,
  deletePostComment,
  fetchPostComments,
  MAX_COMMENT_LENGTH,
  updatePostComment,
  type PublicPostComment,
} from '@/lib/comments';
import type { PublicFeedPost } from '@/lib/feed';

interface PostCommentsDialogProps {
  post: PublicFeedPost | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCommentCountChange: (postId: string, commentCount: number) => void;
}

const COMMENTS_PAGE_LIMIT = 12;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first) return 'TH';
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function formatCommentDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function PostCommentsDialog({
  post,
  open,
  onOpenChange,
  onCommentCountChange,
}: PostCommentsDialogProps) {
  const { status, user } = useAuth();
  const isAuthenticated = status === 'authenticated';

  const [comments, setComments] = React.useState<PublicPostComment[]>([]);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const [draft, setDraft] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editDraft, setEditDraft] = React.useState('');
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [deletingIds, setDeletingIds] = React.useState<ReadonlySet<string>>(() => new Set());

  const postId = post?.id ?? null;

  React.useEffect(() => {
    if (!open || !postId) {
      return;
    }

    const controller = new AbortController();

    fetchPostComments(postId, {
      limit: COMMENTS_PAGE_LIMIT,
      signal: controller.signal,
    })
      .then((result) => {
        setComments(result.comments);
        setNextCursor(result.nextCursor);
        setHasMore(result.hasMore);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === 'AbortError') return;
        setLoadError(error instanceof Error ? error.message : 'Unable to load comments.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [open, postId, reloadKey]);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setDraft('');
      setEditingId(null);
      setEditDraft('');
      setConfirmDeleteId(null);
      setActionError(null);
      setLoadError(null);
    } else {
      setIsLoading(true);
      setComments([]);
      setNextCursor(null);
      setHasMore(false);
    }
    onOpenChange(nextOpen);
  };

  const handleRetry = () => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((k) => k + 1);
  };

  const handleLoadMore = async () => {
    if (!post || !hasMore || !nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setActionError(null);

    try {
      const result = await fetchPostComments(post.id, {
        cursor: nextCursor,
        limit: COMMENTS_PAGE_LIMIT,
      });

      setComments((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...result.comments.filter((item) => !seen.has(item.id))];
      });
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Failed to load more comments.');
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!post || !isAuthenticated || isSubmitting) return;

    const trimmed = draft.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_COMMENT_LENGTH) return;

    setActionError(null);
    setIsSubmitting(true);

    const tempId = `temp_comment_${Date.now()}`;
    const optimisticComment: PublicPostComment = {
      id: tempId,
      content: trimmed,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isEdited: false,
      canEdit: true,
      canDelete: true,
      author: {
        displayName: user?.fullName ?? 'You',
        username: null,
        avatarUrl: null,
      },
    };
    const previousCount = post.commentCount;

    setDraft('');
    setComments((prev) => [optimisticComment, ...prev]);
    onCommentCountChange(post.id, previousCount + 1);

    try {
      const result = await createPostComment(post.id, trimmed);
      setComments((prev) => prev.map((item) => (item.id === tempId ? result.comment : item)));
      onCommentCountChange(post.id, result.commentCount);
    } catch (error: unknown) {
      setComments((prev) => prev.filter((item) => item.id !== tempId));
      setDraft(trimmed);
      onCommentCountChange(post.id, previousCount);
      setActionError(error instanceof Error ? error.message : 'Could not post your comment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = async (commentId: string) => {
    if (!post || isSavingEdit) return;
    const trimmed = editDraft.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_COMMENT_LENGTH) return;

    setActionError(null);
    setIsSavingEdit(true);

    try {
      const result = await updatePostComment(post.id, commentId, trimmed);
      setComments((prev) => prev.map((item) => (item.id === commentId ? result.comment : item)));
      setEditingId(null);
      setEditDraft('');
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Could not update comment.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (target: PublicPostComment) => {
    if (!post || deletingIds.has(target.id)) return;
    setActionError(null);
    setConfirmDeleteId(null);

    const previousIndex = comments.findIndex((item) => item.id === target.id);
    if (previousIndex === -1) return;
    const previousCount = post.commentCount;

    setDeletingIds((prev) => new Set(prev).add(target.id));
    setComments((prev) => prev.filter((item) => item.id !== target.id));
    onCommentCountChange(post.id, Math.max(previousCount - 1, 0));

    try {
      const result = await deletePostComment(post.id, target.id);
      onCommentCountChange(post.id, result.commentCount);
    } catch (error: unknown) {
      setComments((prev) => {
        if (prev.some((item) => item.id === target.id)) return prev;
        const copy = [...prev];
        copy.splice(Math.min(previousIndex, copy.length), 0, target);
        return copy;
      });
      onCommentCountChange(post.id, previousCount);
      setActionError(error instanceof Error ? error.message : 'Could not delete comment.');
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Comments</DialogTitle>
          <DialogDescription>
            {post
              ? `Discussion on @${post.creator.username}'s post (${post.commentCount} ${
                  post.commentCount === 1 ? 'comment' : 'comments'
                })`
              : 'Post discussion'}
          </DialogDescription>
        </DialogHeader>

        {isAuthenticated ? (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-2 border-b border-border pb-4"
          >
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a comment..."
              maxLength={MAX_COMMENT_LENGTH}
              rows={3}
              aria-label="Comment text"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                {draft.length}/{MAX_COMMENT_LENGTH}
              </span>
              <Button type="submit" size="sm" disabled={isSubmitting || draft.trim().length === 0}>
                {isSubmitting ? 'Posting...' : 'Post Comment'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2 rounded-md border border-border bg-muted p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-foreground">Sign in to post a comment on this showcase.</p>
            <Button size="sm" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
          </div>
        )}

        {actionError ? (
          <div
            role="alert"
            className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-foreground"
          >
            {actionError}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {isLoading ? (
            <div aria-label="Loading comments" className="space-y-3">
              {[0, 1].map((idx) => (
                <div key={idx} className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-7 w-7 rounded-full" />
                    <Skeleton className="h-3.5 w-28" />
                  </div>
                  <Skeleton className="h-3.5 w-full" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <ErrorState title="Could not load comments" message={loadError} onRetry={handleRetry} />
          ) : comments.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
              title="No comments yet"
              description="Be the first to share thoughtful feedback on this showcase."
            />
          ) : (
            <div className="space-y-3">
              {comments.map((comment) => {
                const isEditing = editingId === comment.id;
                const isConfirmingDelete = confirmDeleteId === comment.id;
                const isDeleting = deletingIds.has(comment.id);

                return (
                  <div
                    key={comment.id}
                    className="space-y-2 rounded-md border border-border bg-card p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar className="h-7 w-7 border border-border">
                          {comment.author.avatarUrl ? (
                            <AvatarImage
                              src={comment.author.avatarUrl}
                              alt={comment.author.displayName}
                            />
                          ) : null}
                          <AvatarFallback className="text-[10px]">
                            {getInitials(comment.author.displayName)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                            {comment.author.username ? (
                              <Link
                                href={`/u/${encodeURIComponent(comment.author.username)}`}
                                className="font-semibold text-foreground hover:underline"
                              >
                                {comment.author.displayName}
                              </Link>
                            ) : (
                              <span className="font-semibold text-foreground">
                                {comment.author.displayName}
                              </span>
                            )}
                            <span className="text-muted-foreground">
                              {formatCommentDate(comment.createdAt)}
                            </span>
                            {comment.isEdited ? (
                              <span className="text-muted-foreground">(edited)</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {!isEditing &&
                      !isConfirmingDelete &&
                      (comment.canEdit || comment.canDelete) ? (
                        <div className="flex shrink-0 items-center gap-1">
                          {comment.canEdit ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label="Edit comment"
                              onClick={() => {
                                setEditingId(comment.id);
                                setEditDraft(comment.content);
                                setConfirmDeleteId(null);
                              }}
                              className="h-7 px-2 text-xs"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          ) : null}
                          {comment.canDelete ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label="Delete comment"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(comment.id)}
                              className="h-7 px-2 text-xs"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 pt-1">
                        <Textarea
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          maxLength={MAX_COMMENT_LENGTH}
                          rows={2}
                          aria-label="Edit comment text"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            {editDraft.length}/{MAX_COMMENT_LENGTH}
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft('');
                              }}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isSavingEdit || editDraft.trim().length === 0}
                              onClick={() => void handleSaveEdit(comment.id)}
                            >
                              {isSavingEdit ? 'Saving...' : 'Save'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-line break-words text-sm text-foreground">
                        {comment.content}
                      </p>
                    )}

                    {isConfirmingDelete ? (
                      <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-muted px-2.5 py-2 text-xs">
                        <span className="text-foreground">Delete this comment?</span>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isDeleting}
                            onClick={() => void handleConfirmDelete(comment)}
                          >
                            Confirm Delete
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {hasMore && nextCursor ? (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLoadingMore}
                    onClick={() => void handleLoadMore()}
                  >
                    {isLoadingMore ? 'Loading more...' : 'Load More Comments'}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
