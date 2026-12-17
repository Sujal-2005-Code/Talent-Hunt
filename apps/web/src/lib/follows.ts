import { apiFetch } from '@/lib/api-client';

export interface PublicFollowListUser {
  displayName: string;
  username: string;
  avatarUrl: string | null;
  primaryCategory: {
    slug: string;
    name: string;
  } | null;
  followedAt: string;
}

export interface PublicFollowListResponse {
  users: PublicFollowListUser[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FollowMutationResponse {
  following: boolean;
  followerCount: number;
}

export interface FollowStatusResponse {
  followerCount: number;
  followingCount: number;
  viewerIsFollowing: boolean;
  isOwnProfile: boolean;
}

export async function fetchFollowStatus(
  username: string,
  signal?: AbortSignal,
): Promise<FollowStatusResponse> {
  const response = await apiFetch<{ success: true; data: FollowStatusResponse }>(
    `/api/users/${encodeURIComponent(username)}/follow-status`,
    { method: 'GET', signal },
  );
  return response.data;
}

export async function followCreator(username: string): Promise<FollowMutationResponse> {
  const response = await apiFetch<{ success: true; data: FollowMutationResponse }>(
    `/api/users/${encodeURIComponent(username)}/follow`,
    { method: 'POST' },
  );
  return response.data;
}

export async function unfollowCreator(username: string): Promise<FollowMutationResponse> {
  const response = await apiFetch<{ success: true; data: FollowMutationResponse }>(
    `/api/users/${encodeURIComponent(username)}/follow`,
    { method: 'DELETE' },
  );
  return response.data;
}

export async function fetchFollowers(
  username: string,
  options?: { cursor?: string | null; limit?: number; signal?: AbortSignal },
): Promise<PublicFollowListResponse> {
  const params = new URLSearchParams();
  if (options?.cursor) params.set('cursor', options.cursor);
  if (options?.limit) params.set('limit', String(options.limit));
  const query = params.toString();
  const path = query
    ? `/api/users/${encodeURIComponent(username)}/followers?${query}`
    : `/api/users/${encodeURIComponent(username)}/followers`;

  const response = await apiFetch<{ success: true; data: PublicFollowListResponse }>(path, {
    method: 'GET',
    signal: options?.signal,
  });
  return response.data;
}

export async function fetchFollowing(
  username: string,
  options?: { cursor?: string | null; limit?: number; signal?: AbortSignal },
): Promise<PublicFollowListResponse> {
  const params = new URLSearchParams();
  if (options?.cursor) params.set('cursor', options.cursor);
  if (options?.limit) params.set('limit', String(options.limit));
  const query = params.toString();
  const path = query
    ? `/api/users/${encodeURIComponent(username)}/following?${query}`
    : `/api/users/${encodeURIComponent(username)}/following`;

  const response = await apiFetch<{ success: true; data: PublicFollowListResponse }>(path, {
    method: 'GET',
    signal: options?.signal,
  });
  return response.data;
}
