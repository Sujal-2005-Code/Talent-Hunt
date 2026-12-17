import { apiFetch } from '@/lib/api-client';

export interface PublicFeedCategoryItem {
  slug: string;
  name: string;
  description: string | null;
}

export interface PublicFeedMediaItem {
  id: string;
  resourceType: 'IMAGE' | 'VIDEO';
  category: string;
  mediaUrl: string;
  thumbnailUrl: string | null;
  mimeType: string;
  format: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface PublicFeedCreator {
  displayName: string;
  username: string;
  avatarUrl: string | null;
  primaryCategory: {
    slug: string;
    name: string;
  } | null;
}

export interface PublicFeedPost {
  id: string;
  caption: string;
  category: {
    slug: string;
    name: string;
  } | null;
  media: PublicFeedMediaItem[];
  likeCount: number;
  commentCount: number;
  viewerHasLiked: boolean;
  viewerHasBookmarked: boolean;
  createdAt: string;
  creator: PublicFeedCreator;
}

export interface PublicFeedResponse {
  posts: PublicFeedPost[];
  nextCursor: string | null;
  hasMore: boolean;
}

export async function fetchPublicFeedCategories(
  signal?: AbortSignal,
): Promise<PublicFeedCategoryItem[]> {
  const response = await apiFetch<{
    success: true;
    data: { categories: PublicFeedCategoryItem[] };
  }>('/api/feed/categories', {
    method: 'GET',
    signal,
  });
  return response.data.categories;
}

export async function fetchPublicFeed(options?: {
  tab?: 'discover' | 'following';
  category?: string | null;
  cursor?: string | null;
  limit?: number;
  signal?: AbortSignal;
}): Promise<PublicFeedResponse> {
  const params = new URLSearchParams();
  if (options?.tab && options.tab !== 'discover') {
    params.set('tab', options.tab);
  }
  if (options?.category) {
    params.set('category', options.category);
  }
  if (options?.cursor) {
    params.set('cursor', options.cursor);
  }
  if (options?.limit) {
    params.set('limit', String(options.limit));
  }

  const query = params.toString();
  const path = query ? `/api/feed?${query}` : '/api/feed';

  const response = await apiFetch<{ success: true; data: PublicFeedResponse }>(path, {
    method: 'GET',
    signal: options?.signal,
  });
  return response.data;
}

export async function likePost(postId: string): Promise<{ liked: boolean; likeCount: number }> {
  const response = await apiFetch<{
    success: true;
    data: { liked: boolean; likeCount: number };
  }>(`/api/posts/${encodeURIComponent(postId)}/like`, {
    method: 'POST',
  });
  return response.data;
}

export async function unlikePost(postId: string): Promise<{ liked: boolean; likeCount: number }> {
  const response = await apiFetch<{
    success: true;
    data: { liked: boolean; likeCount: number };
  }>(`/api/posts/${encodeURIComponent(postId)}/like`, {
    method: 'DELETE',
  });
  return response.data;
}

export async function bookmarkPost(postId: string): Promise<{ bookmarked: boolean }> {
  const response = await apiFetch<{
    success: true;
    data: { bookmarked: boolean };
  }>(`/api/posts/${encodeURIComponent(postId)}/bookmark`, {
    method: 'POST',
  });
  return response.data;
}

export async function unbookmarkPost(postId: string): Promise<{ bookmarked: boolean }> {
  const response = await apiFetch<{
    success: true;
    data: { bookmarked: boolean };
  }>(`/api/posts/${encodeURIComponent(postId)}/bookmark`, {
    method: 'DELETE',
  });
  return response.data;
}

export async function fetchSavedPosts(options?: {
  cursor?: string | null;
  limit?: number;
  signal?: AbortSignal;
}): Promise<PublicFeedResponse> {
  const params = new URLSearchParams();
  if (options?.cursor) {
    params.set('cursor', options.cursor);
  }
  if (options?.limit) {
    params.set('limit', String(options.limit));
  }

  const query = params.toString();
  const path = query ? `/api/saved?${query}` : '/api/saved';

  const response = await apiFetch<{ success: true; data: PublicFeedResponse }>(path, {
    method: 'GET',
    signal: options?.signal,
  });
  return response.data;
}
