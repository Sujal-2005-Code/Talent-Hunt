import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { MediaResourceType } from '@prisma/client';

export type SupportedAvatarMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
export type SupportedVideoMimeType = 'video/mp4' | 'video/webm';
export type SupportedMediaMimeType = SupportedAvatarMimeType | SupportedVideoMimeType;
export type SupportedMediaExtension = 'jpg' | 'png' | 'webp' | 'mp4' | 'webm';

export interface ValidatedImagePayload {
  mimeType: SupportedAvatarMimeType;
  extension: 'jpg' | 'png' | 'webp';
  sizeBytes: number;
  width?: number;
  height?: number;
}

export interface ValidatedMediaPayload {
  resourceType: MediaResourceType;
  mimeType: SupportedMediaMimeType;
  extension: SupportedMediaExtension;
  sizeBytes: number;
  width?: number;
  height?: number;
}

const ALLOWED_IMAGE_MIMES = new Set<string>(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set<string>(['video/mp4', 'video/webm']);
const MAX_IMAGE_DIMENSION = 10000;

export function sniffImageMagicBytes(
  buffer: Buffer,
): { mimeType: SupportedAvatarMimeType; extension: 'jpg' | 'png' | 'webp' } | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

export function sniffVideoMagicBytes(
  buffer: Buffer,
): { mimeType: SupportedVideoMimeType; extension: 'mp4' | 'webm' } | null {
  if (buffer.length < 12) {
    return null;
  }

  // MP4: ISO BMFF 'ftyp' box at bytes 4..8 with printable major brand at bytes 8..12
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (/^[A-Za-z0-9 ]{4}$/.test(brand)) {
      return { mimeType: 'video/mp4', extension: 'mp4' };
    }
  }

  // WebM / EBML: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { mimeType: 'video/webm', extension: 'webm' };
  }

  return null;
}

export function extractImageDimensions(
  buffer: Buffer,
  mimeType: SupportedAvatarMimeType,
): { width: number; height: number } | null {
  if (mimeType === 'image/png') {
    if (buffer.length < 24) {
      return null;
    }
    if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') {
      return null;
    }
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    return { width, height };
  }

  if (mimeType === 'image/webp') {
    if (buffer.length < 30) {
      return null;
    }
    const chunk = buffer.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X') {
      const width = 1 + buffer.readUIntLE(24, 3);
      const height = 1 + buffer.readUIntLE(27, 3);
      return { width, height };
    }
    if (chunk === 'VP8 ') {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      return { width, height };
    }
    if (chunk === 'VP8L') {
      const bits = buffer.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height };
    }
    return null;
  }

  // JPEG SOF0..SOF3 marker parsing
  let offset = 2;
  while (offset + 8 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === undefined) break;
    // Skip padding FF bytes or standalone markers
    if (marker === 0xff || marker === 0x00 || marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2) {
      return null;
    }
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc &&
      offset + 9 <= buffer.length
    ) {
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      return { width, height };
    }
    offset += 2 + segmentLength;
  }

  return null;
}

function assertValidImageDimensionsIfPresent(dims: { width: number; height: number } | null): void {
  if (!dims) {
    return;
  }
  if (
    dims.width <= 0 ||
    dims.height <= 0 ||
    dims.width > MAX_IMAGE_DIMENSION ||
    dims.height > MAX_IMAGE_DIMENSION
  ) {
    throw new BadRequestException(
      `Image dimensions must be between 1x1 and ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels.`,
    );
  }
}

export function validateAvatarImageUpload(params: {
  buffer: Buffer;
  declaredMimeType?: string;
  maxBytes: number;
}): ValidatedImagePayload {
  const result = validateMediaBuffer({
    buffer: params.buffer,
    declaredMimeType: params.declaredMimeType,
    expectedResourceType: MediaResourceType.IMAGE,
    maxBytes: params.maxBytes,
    requireDimensionsForFullFiles: false,
  });

  return {
    mimeType: result.mimeType as SupportedAvatarMimeType,
    extension: result.extension as 'jpg' | 'png' | 'webp',
    sizeBytes: result.sizeBytes,
    ...(result.width !== undefined && result.height !== undefined
      ? { width: result.width, height: result.height }
      : {}),
  };
}

export function validateMediaHeaderSnippet(params: {
  headerBuffer: Buffer;
  declaredMimeType: string;
  expectedResourceType: MediaResourceType;
}): { mimeType: SupportedMediaMimeType; extension: SupportedMediaExtension } {
  const normalizedDeclared = params.declaredMimeType.trim().toLowerCase();

  if (params.expectedResourceType === MediaResourceType.IMAGE) {
    if (!ALLOWED_IMAGE_MIMES.has(normalizedDeclared)) {
      throw new BadRequestException('Only JPEG, PNG, and WebP images are supported.');
    }
    const detected = sniffImageMagicBytes(params.headerBuffer);
    if (!detected) {
      throw new BadRequestException('File signature is not a valid JPEG, PNG, or WebP image.');
    }
    if (
      normalizedDeclared !== detected.mimeType &&
      !(normalizedDeclared === 'image/jpg' && detected.mimeType === 'image/jpeg')
    ) {
      throw new BadRequestException('File contents do not match the declared image MIME type.');
    }
    return detected;
  }

  if (!ALLOWED_VIDEO_MIMES.has(normalizedDeclared)) {
    throw new BadRequestException('Only MP4 and WebM video files are supported.');
  }
  const detectedVideo = sniffVideoMagicBytes(params.headerBuffer);
  if (!detectedVideo) {
    throw new BadRequestException('File signature is not a valid MP4 or WebM video.');
  }
  if (normalizedDeclared !== detectedVideo.mimeType) {
    throw new BadRequestException('File contents do not match the declared video MIME type.');
  }
  return detectedVideo;
}

export function validateMediaBuffer(params: {
  buffer: Buffer;
  declaredMimeType?: string;
  expectedResourceType: MediaResourceType;
  maxBytes: number;
  requireDimensionsForFullFiles?: boolean;
}): ValidatedMediaPayload {
  const {
    buffer,
    declaredMimeType,
    expectedResourceType,
    maxBytes,
    requireDimensionsForFullFiles = false,
  } = params;

  if (!buffer || buffer.length === 0) {
    throw new BadRequestException('Media file is empty or missing.');
  }

  if (buffer.length > maxBytes) {
    const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
    throw new PayloadTooLargeException(
      `Media file exceeds the maximum allowed size of ${limitMb} MB.`,
    );
  }

  const normalizedDeclared = declaredMimeType?.trim().toLowerCase();

  if (expectedResourceType === MediaResourceType.IMAGE) {
    if (normalizedDeclared && !ALLOWED_IMAGE_MIMES.has(normalizedDeclared)) {
      throw new BadRequestException('Only JPEG, PNG, and WebP images are supported.');
    }
    const detected = sniffImageMagicBytes(buffer);
    if (!detected) {
      throw new BadRequestException('Uploaded file is not a valid JPEG, PNG, or WebP image.');
    }
    if (
      normalizedDeclared &&
      normalizedDeclared !== detected.mimeType &&
      !(normalizedDeclared === 'image/jpg' && detected.mimeType === 'image/jpeg')
    ) {
      throw new BadRequestException('File contents do not match the declared image MIME type.');
    }

    const dims = extractImageDimensions(buffer, detected.mimeType);
    if (requireDimensionsForFullFiles && !dims) {
      throw new BadRequestException(
        'Uploaded image appears corrupted or missing image dimensions.',
      );
    }
    assertValidImageDimensionsIfPresent(dims);

    return {
      resourceType: MediaResourceType.IMAGE,
      mimeType: detected.mimeType,
      extension: detected.extension,
      sizeBytes: buffer.length,
      ...(dims ? { width: dims.width, height: dims.height } : {}),
    };
  }

  if (normalizedDeclared && !ALLOWED_VIDEO_MIMES.has(normalizedDeclared)) {
    throw new BadRequestException('Only MP4 and WebM video files are supported.');
  }
  const detectedVideo = sniffVideoMagicBytes(buffer);
  if (!detectedVideo) {
    throw new BadRequestException('Uploaded file is not a valid MP4 or WebM video.');
  }
  if (normalizedDeclared && normalizedDeclared !== detectedVideo.mimeType) {
    throw new BadRequestException('File contents do not match the declared video MIME type.');
  }

  return {
    resourceType: MediaResourceType.VIDEO,
    mimeType: detectedVideo.mimeType,
    extension: detectedVideo.extension,
    sizeBytes: buffer.length,
  };
}
