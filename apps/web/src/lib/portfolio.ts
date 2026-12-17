import { apiFetch } from './api-client';
import type { MediaAssetData, MediaCategory } from './media-upload';
import type { PortfolioVisibilityValue } from './validations/portfolio';

export interface PortfolioCategoryOption {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface OwnedPortfolioItem {
  id: string;
  title: string;
  description: string | null;
  visibility: PortfolioVisibilityValue;
  sortOrder: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    slug: string;
    name: string;
  } | null;
  media: {
    id: string;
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
  };
}

export interface CreatePortfolioItemPayload {
  title: string;
  description?: string | null;
  mediaAssetId: string;
  categoryId?: string | null;
  tags?: string[];
  visibility?: PortfolioVisibilityValue;
}

export interface UpdatePortfolioItemPayload {
  title?: string;
  description?: string | null;
  mediaAssetId?: string;
  categoryId?: string | null;
  tags?: string[];
  visibility?: PortfolioVisibilityValue;
}

export async function fetchMyPortfolio(): Promise<OwnedPortfolioItem[]> {
  const response = await apiFetch<{ success: true; data: { items: OwnedPortfolioItem[] } }>(
    '/api/portfolio/me',
    { method: 'GET' },
  );
  return response.data.items;
}

export async function fetchMyMediaAssets(category?: MediaCategory): Promise<MediaAssetData[]> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  const response = await apiFetch<{ success: true; data: { assets: MediaAssetData[] } }>(
    `/api/media/my${query}`,
    { method: 'GET' },
  );
  return response.data.assets;
}

export async function fetchPortfolioCategories(): Promise<PortfolioCategoryOption[]> {
  const response = await apiFetch<{
    success: true;
    data: { categories: PortfolioCategoryOption[] };
  }>('/api/onboarding/catalog', { method: 'GET' });
  return response.data.categories;
}

export async function createPortfolioItem(
  payload: CreatePortfolioItemPayload,
): Promise<OwnedPortfolioItem> {
  const response = await apiFetch<{ success: true; data: { item: OwnedPortfolioItem } }>(
    '/api/portfolio',
    {
      method: 'POST',
      body: payload,
    },
  );
  return response.data.item;
}

export async function updatePortfolioItem(
  itemId: string,
  payload: UpdatePortfolioItemPayload,
): Promise<OwnedPortfolioItem> {
  const response = await apiFetch<{ success: true; data: { item: OwnedPortfolioItem } }>(
    `/api/portfolio/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
  return response.data.item;
}

export async function reorderPortfolioItems(itemIds: string[]): Promise<OwnedPortfolioItem[]> {
  const response = await apiFetch<{ success: true; data: { items: OwnedPortfolioItem[] } }>(
    '/api/portfolio/reorder',
    {
      method: 'PATCH',
      body: { itemIds },
    },
  );
  return response.data.items;
}

export async function deletePortfolioItem(
  itemId: string,
): Promise<{ deleted: true; id: string; mediaDeleted: boolean }> {
  const response = await apiFetch<{
    success: true;
    data: { deleted: true; id: string; mediaDeleted: boolean };
  }>(`/api/portfolio/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
  return response.data;
}
