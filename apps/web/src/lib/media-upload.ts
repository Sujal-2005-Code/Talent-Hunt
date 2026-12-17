import { apiFetch } from './api-client';
import { ApiError } from './errors';

export type MediaCategory =
  | 'PROFILE_AVATAR'
  | 'PROFILE_COVER'
  | 'PORTFOLIO_PHOTO'
  | 'PORTFOLIO_ARTWORK'
  | 'PORTFOLIO_VIDEO'
  | 'GENERAL_TALENT';

export interface MediaCategoryConstraint {
  maxBytes: number;
  maxDurationSeconds?: number;
  mimeTypes: string[];
}

export interface MediaCapabilitiesData {
  enabled: boolean;
  provider: 'disabled' | 'cloudinary';
  maxBytes: number;
  limits: Record<MediaCategory, MediaCategoryConstraint>;
}

export interface MediaAssetData {
  id: string;
  resourceType: 'IMAGE' | 'VIDEO';
  category: MediaCategory;
  provider: string;
  providerAssetId: string;
  secureUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  format: string | null;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  status: 'PENDING_UPLOAD' | 'READY' | 'FAILED' | 'DELETED';
  variants: {
    originalUrl: string;
    optimizedUrl: string;
    thumbnailUrl: string;
    responsiveWidths: Array<{ width: number; url: string }>;
  } | null;
  createdAt: string;
}

interface AuthorizeMediaResponse {
  success: true;
  data: {
    assetId: string;
    upload: {
      provider: 'cloudinary';
      uploadUrl: string;
      cloudName: string;
      apiKey: string;
      timestamp: number;
      signature: string;
      folder: string;
      publicId: string;
      resourceType: 'image' | 'video';
    };
    constraints: {
      maxBytes: number;
      maxDurationSeconds?: number;
    };
  };
}

export function formatBytesCompact(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes % (1024 * 1024) === 0 ? 0 : 1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function validateClientMediaFile(
  file: File,
  category: MediaCategory,
  capabilities: MediaCapabilitiesData | null,
): string | null {
  if (!file || file.size <= 0) {
    return 'Selected file is empty.';
  }

  const fallbackLimits: Record<MediaCategory, MediaCategoryConstraint> = {
    PROFILE_AVATAR: {
      maxBytes: 2 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PROFILE_COVER: {
      maxBytes: 5 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PORTFOLIO_PHOTO: {
      maxBytes: 10 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PORTFOLIO_ARTWORK: {
      maxBytes: 10 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    GENERAL_TALENT: {
      maxBytes: 10 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PORTFOLIO_VIDEO: {
      maxBytes: 50 * 1024 * 1024,
      maxDurationSeconds: 120,
      mimeTypes: ['video/mp4', 'video/webm'],
    },
  };

  const rule = capabilities?.limits?.[category] ?? fallbackLimits[category];
  const normalizedType = file.type.trim().toLowerCase();
  const normalizedAllowed = new Set(rule.mimeTypes.map((m) => m.toLowerCase()));
  if (normalizedAllowed.has('image/jpeg')) {
    normalizedAllowed.add('image/jpg');
  }

  if (!normalizedType || !normalizedAllowed.has(normalizedType)) {
    return `Unsupported file type. Allowed formats: ${rule.mimeTypes.join(', ')}.`;
  }

  if (file.size > rule.maxBytes) {
    return `File exceeds the ${formatBytesCompact(rule.maxBytes)} size limit.`;
  }

  return null;
}

async function readHeaderBase64(file: File): Promise<string> {
  const slice = file.slice(0, 64);
  const buffer = await slice.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export async function fetchMediaCapabilities(): Promise<MediaCapabilitiesData> {
  const response = await apiFetch<{ success: true; data: MediaCapabilitiesData }>(
    '/api/media/capabilities',
    { method: 'GET', cache: 'no-store' },
  );
  return response.data;
}

export async function deleteMediaAsset(assetId: string): Promise<void> {
  await apiFetch<{ success: true; data: { deleted: true } }>(
    `/api/media/${encodeURIComponent(assetId)}`,
    { method: 'DELETE' },
  );
}

interface CloudinaryUploadJsonResponse {
  public_id: string;
  version: string | number;
  signature: string;
  secure_url: string;
  format?: string;
  bytes: number;
  width?: number;
  height?: number;
  duration?: number;
}

export async function uploadSignedMediaAsset(params: {
  file: File;
  category: MediaCategory;
  onProgress?: (percent: number) => void;
  onCancelHandle?: (cancelFn: () => void) => void;
}): Promise<MediaAssetData> {
  const { file, category, onProgress, onCancelHandle } = params;
  const fileHeaderBase64 = await readHeaderBase64(file);

  const authz = await apiFetch<AuthorizeMediaResponse>('/api/media/authorize', {
    method: 'POST',
    body: {
      category,
      mimeType: file.type.trim().toLowerCase(),
      sizeBytes: file.size,
      fileHeaderBase64,
    },
  });

  const { assetId, upload } = authz.data;
  onProgress?.(5);

  const cloudinaryPayload = await new Promise<CloudinaryUploadJsonResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', upload.uploadUrl);

    onCancelHandle?.(() => {
      xhr.abort();
    });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(95, Math.max(5, Math.round((event.loaded / event.total) * 95)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as CloudinaryUploadJsonResponse);
        } catch {
          reject(new ApiError('Invalid response from media storage provider.', 502));
        }
      } else {
        reject(new ApiError('Media storage provider rejected the upload.', xhr.status || 502));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error occurred during media upload.', 503));
    };

    xhr.onabort = () => {
      reject(new ApiError('Upload cancelled.', 499));
    };

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', upload.apiKey);
    formData.append('timestamp', String(upload.timestamp));
    formData.append('folder', upload.folder);
    formData.append('public_id', upload.publicId);
    formData.append('signature', upload.signature);
    xhr.send(formData);
  }).catch(async (error: unknown) => {
    const reason = error instanceof Error ? error.message : 'Upload aborted or failed.';
    try {
      await apiFetch(`/api/media/${encodeURIComponent(assetId)}/fail`, {
        method: 'POST',
        body: { reason: reason.slice(0, 250) },
      });
    } catch {
      // Best-effort cleanup
    }
    throw error;
  });

  onProgress?.(98);

  const completed = await apiFetch<{ success: true; data: { asset: MediaAssetData } }>(
    `/api/media/${encodeURIComponent(assetId)}/complete`,
    {
      method: 'POST',
      body: {
        providerAssetId: cloudinaryPayload.public_id,
        version: String(cloudinaryPayload.version),
        signature: cloudinaryPayload.signature,
        secureUrl: cloudinaryPayload.secure_url,
        format: cloudinaryPayload.format,
        sizeBytes: cloudinaryPayload.bytes ?? file.size,
        width: cloudinaryPayload.width,
        height: cloudinaryPayload.height,
        durationSec: cloudinaryPayload.duration,
      },
    },
  );

  onProgress?.(100);
  return completed.data.asset;
}
