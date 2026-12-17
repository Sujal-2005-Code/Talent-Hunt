import { apiFetch } from '@/lib/api-client';

export const MAX_COMMENT_LENGTH = 1000;

export interface PublicPostCommentAuthor {
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface PublicPostComment {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  isEdited: boolean;
  canEdit: boolean;
  canDelete: boolean;
  author: PublicPostCommentAuthor;
}

export interface PublicPostCommentsResponse {
  comments: PublicPostComment[];
  nextCursor: string | null;
  hasMore: boolean;
}

export async function fetchPostComments(
  postId: string,
  options?: {
    cursor?: string | null;
    limit?: number;
    signal?: AbortSignal;
  },
): Promise<PublicPostCommentsResponse> {
  const params = new URLSearchParams();
  if (options?.cursor) {
    params.set('cursor', options.cursor);
  }
  if (options?.limit) {
    params.set('limit', String(options.limit));
  }
  const query = params.toString();
  const path = query
    ? `/api/posts/${encodeURIComponent(postId)}/comments?${query}`
    : `/api/posts/${encodeURIComponent(postId)}/comments`;

  const response = await apiFetch<{ success: true; data: PublicPostCommentsResponse }>(path, {
    method: 'GET',
    signal: options?.signal,
  });
  return response.data;
}

export async function createPostComment(
  postId: string,
  content: string,
): Promise<{ comment: PublicPostComment; commentCount: number }> {
  const response = await apiFetch<{
    success: true;
    data: { comment: PublicPostComment; commentCount: number };
  }>(`/api/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: { content },
  });
  return response.data;
}

export async function updatePostComment(
  postId: string,
  commentId: string,
  content: string,
): Promise<{ comment: PublicPostComment }> {
  const response = await apiFetch<{
    success: true;
    data: { comment: PublicPostComment };
  }>(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: { content },
  });
  return response.data;
}

export async function deletePostComment(
  postId: string,
  commentId: string,
): Promise<{ deleted: true; commentId: string; commentCount: number }> {
  const response = await apiFetch<{
    success: true;
    data: { deleted: true; commentId: string; commentCount: number };
  }>(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
  });
  return response.data;
}
