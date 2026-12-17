import { apiFetch } from './api-client';
import type { MediaCategory } from './media-upload';
import type { PostVisibilityValue } from './validations/posts';

export interface PostMediaAttachment {
  id: string;
  mediaAssetId: string;
  sortOrder: number;
  resourceType: 'IMAGE' | 'VIDEO';
  category: MediaCategory;
  mediaUrl: string;
  thumbnailUrl: string | null;
  mimeType: string;
  format: string | null;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface OwnedPost {
  id: string;
  caption: string;
  visibility: PostVisibilityValue;
  likeCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  media: PostMediaAttachment[];
}

export interface CreatePostPayload {
  caption: string;
  categoryId?: string | null;
  mediaAssetIds: string[];
  visibility?: PostVisibilityValue;
}

export interface UpdatePostPayload {
  caption?: string;
  categoryId?: string | null;
  mediaAssetIds?: string[];
  visibility?: PostVisibilityValue;
}

export async function fetchMyPosts(): Promise<OwnedPost[]> {
  const response = await apiFetch<{ success: true; data: { posts: OwnedPost[] } }>(
    '/api/posts/me',
    { method: 'GET' },
  );
  return response.data.posts;
}

export async function createPost(payload: CreatePostPayload): Promise<OwnedPost> {
  const response = await apiFetch<{ success: true; data: { post: OwnedPost } }>('/api/posts', {
    method: 'POST',
    body: payload,
  });
  return response.data.post;
}

export async function updatePost(postId: string, payload: UpdatePostPayload): Promise<OwnedPost> {
  const response = await apiFetch<{ success: true; data: { post: OwnedPost } }>(
    `/api/posts/${encodeURIComponent(postId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
  return response.data.post;
}

export async function deletePost(
  postId: string,
): Promise<{ deleted: true; id: string; deletedMediaAssetIds: string[] }> {
  const response = await apiFetch<{
    success: true;
    data: { deleted: true; id: string; deletedMediaAssetIds: string[] };
  }>(`/api/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  });
  return response.data;
}
