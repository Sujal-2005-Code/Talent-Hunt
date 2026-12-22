import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  MediaResourceType,
  UserRole,
} from '@prisma/client';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { AuthorizeMediaUploadDto } from '../dist/media/dto/authorize-media-upload.dto.js';
import { CompleteMediaUploadDto } from '../dist/media/dto/complete-media-upload.dto.js';
import { extractImageDimensions, validateMediaBuffer } from '../dist/media/magic-bytes.utils.js';
import { MediaController } from '../dist/media/media.controller.js';
import { buildMediaDeliveryVariants } from '../dist/media/media-processing.utils.js';
import { MediaService } from '../dist/media/media.service.js';
import { MediaStorageService } from '../dist/media/media-storage.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function makePngBuffer(width = 320, height = 240) {
  const buf = Buffer.alloc(32, 0);
  // PNG magic header
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk length (13) + 'IHDR'
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8; // bit depth
  buf[25] = 2; // color type RGB
  return buf;
}

function makeMp4Buffer() {
  const buf = Buffer.alloc(32, 0);
  buf.writeUInt32BE(24, 0);
  buf.write('ftypisom', 4, 'ascii');
  return buf;
}

function makeWebmBuffer() {
  const buf = Buffer.alloc(32, 0);
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(buf, 0);
  buf.write('webm', 16, 'ascii');
  return buf;
}

function createConfig(overrides = {}) {
  const values = {
    NODE_ENV: 'test',
    PORT: 4000,
    FRONTEND_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/talent_hunt_dev',
    COOKIE_NAME: 'th_session',
    COOKIE_SAMESITE: 'lax',
    SESSION_TTL_SECONDS: 604800,
    EMAIL_PROVIDER: 'disabled',
    EMAIL_FROM: 'Talent Hunt <no-reply@talenthunt.local>',
    EMAIL_VERIFICATION_TTL_SECONDS: 86400,
    PASSWORD_RESET_TTL_SECONDS: 1800,
    AUTH_RATE_LIMIT_MAX_REQUESTS: 5,
    AUTH_RATE_LIMIT_WINDOW_SECONDS: 900,
    MEDIA_STORAGE_PROVIDER: 'cloudinary',
    CLOUDINARY_CLOUD_NAME: 'demo-cloud',
    CLOUDINARY_API_KEY: 'test-key-not-secret',
    CLOUDINARY_API_SECRET: 'unit-test-signing-key',
    MAX_AVATAR_BYTES: 2 * 1024 * 1024,
    MAX_COVER_BYTES: 5 * 1024 * 1024,
    MAX_PORTFOLIO_IMAGE_BYTES: 10 * 1024 * 1024,
    MAX_VIDEO_BYTES: 50 * 1024 * 1024,
    MAX_VIDEO_DURATION_SECONDS: 120,
    ...overrides,
  };
  return { get: (key) => values[key] };
}

function createMediaMemoryPrisma() {
  let seq = 1;
  const mediaAssets = new Map();
  const userProfiles = new Map();

  const prisma = {
    mediaAssets,
    userProfiles,
    mediaAsset: {
      create: async ({ data }) => {
        const id = `asset_${seq++}`;
        const row = {
          id,
          secureUrl: null,
          thumbnailUrl: null,
          format: null,
          width: null,
          height: null,
          durationSec: null,
          failureReason: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        mediaAssets.set(id, row);
        return row;
      },
      findUnique: async ({ where }) => mediaAssets.get(where.id) ?? null,
      findMany: async ({ where }) =>
        Array.from(mediaAssets.values()).filter(
          (a) =>
            a.ownerId === where.ownerId &&
            a.status === where.status &&
            (!where.category || a.category === where.category),
        ),
      update: async ({ where, data }) => {
        const existing = mediaAssets.get(where.id);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mediaAssets.set(where.id, updated);
        return updated;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [id, row] of mediaAssets.entries()) {
          if (row.status === where.status && row.createdAt < where.createdAt.lt) {
            mediaAssets.set(id, { ...row, ...data });
            count += 1;
          }
        }
        return { count };
      },
    },
    userProfile: {
      findUnique: async ({ where }) => userProfiles.get(where.userId) ?? null,
      upsert: async ({ where, update, create }) => {
        const existing = userProfiles.get(where.userId);
        const saved = existing ? { ...existing, ...update } : { ...create };
        userProfiles.set(where.userId, saved);
        return saved;
      },
      update: async ({ where, data }) => {
        const existing = userProfiles.get(where.userId);
        const saved = { ...existing, ...data };
        userProfiles.set(where.userId, saved);
        return saved;
      },
    },
    competitionSubmissionMedia: { count: async () => 0 },
    competitionSubmissionVersionMedia: { count: async () => 0 },
    $queryRaw: async () => [],
    $transaction: async (fn) => fn(prisma),
  };

  return prisma;
}

function makeAuthUser(id, roles = [UserRole.TALENT]) {
  return {
    id,
    fullName: 'Creator',
    email: `${id}@example.com`,
    role: roles[0],
    roles,
    permissions: resolvePermissionsForRoles(roles),
    status: AccountStatus.ACTIVE,
    createdAt: new Date(),
  };
}

test('Media guards enforce authentication (401) and TALENT RBAC role (403)', async () => {
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({
      cookieName: 'th_session',
      cookieSameSite: 'lax',
      isProduction: false,
    }),
    validateSession: async () => null,
  });
  await assert.rejects(
    () =>
      sessionGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ headers: {} }),
          getResponse: () => ({ clearCookie: () => {} }),
        }),
      }),
    UnauthorizedException,
  );

  const prisma = createMediaMemoryPrisma();
  const rbacGuard = new RbacGuard(new Reflector(), new RbacService(prisma));
  const recruiterReq = { authUser: makeAuthUser('rec_1', [UserRole.RECRUITER]) };
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => MediaController.prototype.authorizeUpload,
        getClass: () => MediaController,
        switchToHttp: () => ({ getRequest: () => recruiterReq }),
      }),
    ForbiddenException,
  );
});

test('Media validation enforces magic bytes, MIME match, image dimensions, video formats, and size limits', () => {
  const pngValid = makePngBuffer(640, 480);
  const dims = extractImageDimensions(pngValid, 'image/png');
  assert.deepEqual(dims, { width: 640, height: 480 });

  const validatedImg = validateMediaBuffer({
    buffer: pngValid,
    declaredMimeType: 'image/png',
    expectedResourceType: MediaResourceType.IMAGE,
    maxBytes: 2 * 1024 * 1024,
    requireDimensionsForFullFiles: true,
  });
  assert.equal(validatedImg.width, 640);
  assert.equal(validatedImg.height, 480);

  // Invalid / extreme PNG dimensions (0x0 and 15000x15000) rejected
  assert.throws(
    () =>
      validateMediaBuffer({
        buffer: makePngBuffer(0, 480),
        declaredMimeType: 'image/png',
        expectedResourceType: MediaResourceType.IMAGE,
        maxBytes: 2 * 1024 * 1024,
      }),
    BadRequestException,
  );
  assert.throws(
    () =>
      validateMediaBuffer({
        buffer: makePngBuffer(15000, 100),
        declaredMimeType: 'image/png',
        expectedResourceType: MediaResourceType.IMAGE,
        maxBytes: 2 * 1024 * 1024,
      }),
    BadRequestException,
  );

  // Spoofed extension / HTML payload rejected
  assert.throws(
    () =>
      validateMediaBuffer({
        buffer: Buffer.from('<script>alert(1)</script>'),
        declaredMimeType: 'image/png',
        expectedResourceType: MediaResourceType.IMAGE,
        maxBytes: 2 * 1024 * 1024,
      }),
    BadRequestException,
  );

  // Valid MP4 and WebM headers succeed; oversized video throws 413
  const mp4 = validateMediaBuffer({
    buffer: makeMp4Buffer(),
    declaredMimeType: 'video/mp4',
    expectedResourceType: MediaResourceType.VIDEO,
    maxBytes: 50 * 1024 * 1024,
  });
  assert.equal(mp4.extension, 'mp4');

  const webm = validateMediaBuffer({
    buffer: makeWebmBuffer(),
    declaredMimeType: 'video/webm',
    expectedResourceType: MediaResourceType.VIDEO,
    maxBytes: 50 * 1024 * 1024,
  });
  assert.equal(webm.extension, 'webm');

  assert.throws(
    () =>
      validateMediaBuffer({
        buffer: makeMp4Buffer(),
        declaredMimeType: 'video/mp4',
        expectedResourceType: MediaResourceType.VIDEO,
        maxBytes: 10,
      }),
    PayloadTooLargeException,
  );
});

test('Cloudinary disabled configuration hides secrets and returns controlled 503', async () => {
  const prisma = createMediaMemoryPrisma();
  const cfg = createConfig({
    MEDIA_STORAGE_PROVIDER: 'disabled',
    CLOUDINARY_CLOUD_NAME: undefined,
    CLOUDINARY_API_KEY: undefined,
    CLOUDINARY_API_SECRET: undefined,
  });
  const storage = new MediaStorageService(cfg);
  const service = new MediaService(prisma, cfg, storage);
  const user = makeAuthUser('u_disabled');

  const caps = service.getCapabilities();
  assert.equal(caps.enabled, false);
  assert.equal(caps.provider, 'disabled');
  assert.equal(JSON.stringify(caps).includes('CLOUDINARY_API_SECRET'), false);

  const dto = await pipe.transform(
    {
      category: MediaCategory.PROFILE_AVATAR,
      mimeType: 'image/png',
      sizeBytes: 32,
      fileHeaderBase64: makePngBuffer(200, 200).toString('base64'),
    },
    { type: 'body', metatype: AuthorizeMediaUploadDto },
  );

  await assert.rejects(() => service.authorizeUpload(user, dto), ServiceUnavailableException);
  await assert.rejects(
    () =>
      service.uploadMultipartAsset(user, MediaCategory.PROFILE_COVER, {
        buffer: makePngBuffer(1200, 600),
        mimetype: 'image/png',
      }),
    ServiceUnavailableException,
  );
});

test('Signed upload authorization, completion signature check, forged URL rejection, replacement, and deletion work safely', async () => {
  const prisma = createMediaMemoryPrisma();
  const testSecret = 'unit-test-signing-key';
  const cfg = createConfig({ CLOUDINARY_API_SECRET: testSecret });
  const storage = new MediaStorageService(cfg);
  const deletedPublicIds = [];
  storage.setProviderForTesting({
    allowedUrlPrefix: 'https://res.cloudinary.com/demo-cloud/',
    async createSignedUpload({ folder, publicId, resourceType }) {
      const timestamp = 1700000000;
      const sig = crypto
        .createHash('sha1')
        .update(`folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${testSecret}`)
        .digest('hex');
      return {
        provider: 'cloudinary',
        uploadUrl: `https://api.cloudinary.com/v1_1/demo-cloud/${resourceType === MediaResourceType.VIDEO ? 'video' : 'image'}/upload`,
        cloudName: 'demo-cloud',
        apiKey: 'test-key-not-secret',
        timestamp,
        signature: sig,
        folder,
        publicId,
        resourceType: resourceType === MediaResourceType.VIDEO ? 'video' : 'image',
      };
    },
    verifyUploadSignature({ publicId, version, signature }) {
      const expected = crypto
        .createHash('sha1')
        .update(`public_id=${publicId}&version=${version}${testSecret}`)
        .digest('hex');
      return signature === expected;
    },
    async deleteAsset({ publicId }) {
      deletedPublicIds.push(publicId);
    },
  });

  const service = new MediaService(prisma, cfg, storage);
  const userA = makeAuthUser('u_alpha');
  const userB = makeAuthUser('u_beta');

  // 1. Authorize cover upload
  const authDto = await pipe.transform(
    {
      category: MediaCategory.PROFILE_COVER,
      mimeType: 'image/png',
      sizeBytes: 1024,
      fileHeaderBase64: makePngBuffer(1600, 900).toString('base64'),
    },
    { type: 'body', metatype: AuthorizeMediaUploadDto },
  );

  const authz = await service.authorizeUpload(userA, authDto);
  assert.ok(authz.assetId);
  assert.equal(JSON.stringify(authz).includes(testSecret), false);
  const fullPublicId = `${authz.upload.folder}/${authz.upload.publicId}`;
  const validUrl = `https://res.cloudinary.com/demo-cloud/image/upload/v1/${fullPublicId}.png`;
  const validSignature = crypto
    .createHash('sha1')
    .update(`public_id=${fullPublicId}&version=1${testSecret}`)
    .digest('hex');

  // 2. Cross-user completion rejected (403)
  const completeDto = await pipe.transform(
    {
      providerAssetId: fullPublicId,
      version: '1',
      signature: validSignature,
      secureUrl: validUrl,
      format: 'png',
      sizeBytes: 1024,
      width: 1600,
      height: 900,
    },
    { type: 'body', metatype: CompleteMediaUploadDto },
  );
  await assert.rejects(
    () => service.completeUpload(userB, authz.assetId, completeDto),
    ForbiddenException,
  );

  // 3. Forged provider URL rejected (400)
  await assert.rejects(
    () =>
      service.completeUpload(userA, authz.assetId, {
        ...completeDto,
        secureUrl: `https://evil.example.com/demo-cloud/image/upload/${fullPublicId}.png`,
      }),
    BadRequestException,
  );

  // 4. Invalid upload signature rejected (400) & marks asset FAILED
  const authzBadSig = await service.authorizeUpload(userA, authDto);
  const badSigPublicId = `${authzBadSig.upload.folder}/${authzBadSig.upload.publicId}`;
  await assert.rejects(
    () =>
      service.completeUpload(userA, authzBadSig.assetId, {
        providerAssetId: badSigPublicId,
        version: '1',
        signature: 'deadbeef00000000000000000000000000000000',
        secureUrl: `https://res.cloudinary.com/demo-cloud/image/upload/v1/${badSigPublicId}.png`,
        format: 'png',
        sizeBytes: 1024,
        width: 1600,
        height: 900,
      }),
    BadRequestException,
  );
  assert.equal(prisma.mediaAssets.get(authzBadSig.assetId).status, MediaProcessingStatus.FAILED);

  // 5. Valid completion marks READY, builds natural-colour variants, updates profile coverUrl
  const completed = await service.completeUpload(userA, authz.assetId, completeDto);
  assert.equal(completed.status, MediaProcessingStatus.READY);
  assert.equal(completed.secureUrl, validUrl);
  assert.equal(JSON.stringify(completed.variants).includes('grayscale'), false);
  assert.equal(prisma.userProfiles.get('u_alpha').coverUrl, validUrl);
  assert.equal(prisma.userProfiles.get('u_alpha').coverAssetId, authz.assetId);

  // 6. Duplicate completion rejected (409)
  await assert.rejects(
    () => service.completeUpload(userA, authz.assetId, completeDto),
    ConflictException,
  );

  // 7. Replace cover upload -> cleans up previous cover asset automatically
  const authz2 = await service.authorizeUpload(userA, authDto);
  const fullPublicId2 = `${authz2.upload.folder}/${authz2.upload.publicId}`;
  const sig2 = crypto
    .createHash('sha1')
    .update(`public_id=${fullPublicId2}&version=2${testSecret}`)
    .digest('hex');
  const completed2 = await service.completeUpload(userA, authz2.assetId, {
    providerAssetId: fullPublicId2,
    version: '2',
    signature: sig2,
    secureUrl: `https://res.cloudinary.com/demo-cloud/image/upload/v2/${fullPublicId2}.png`,
    format: 'png',
    sizeBytes: 1024,
    width: 1600,
    height: 900,
  });
  assert.equal(prisma.userProfiles.get('u_alpha').coverAssetId, completed2.id);
  assert.equal(prisma.mediaAssets.get(authz.assetId).status, MediaProcessingStatus.DELETED);
  assert.equal(deletedPublicIds.includes(fullPublicId), true);

  // 8. Cross-user read/delete blocked (403); owner delete clears profile coverUrl
  await assert.rejects(() => service.getAssetById(userB, completed2.id), ForbiddenException);
  await assert.rejects(() => service.deleteAsset(userB, completed2.id), ForbiddenException);

  const deleted = await service.deleteAsset(userA, completed2.id);
  assert.equal(deleted.deleted, true);
  assert.equal(deleted.clearedProfileField, 'cover');
  assert.equal(prisma.userProfiles.get('u_alpha').coverUrl, null);
  assert.equal(prisma.userProfiles.get('u_alpha').coverAssetId, null);
});

test('Failed/abandoned upload tracking & video thumbnail/duration limits behave safely', async () => {
  const prisma = createMediaMemoryPrisma();
  const cfg = createConfig({ MAX_VIDEO_DURATION_SECONDS: 60 });
  const storage = new MediaStorageService(cfg);
  const service = new MediaService(prisma, cfg, storage);
  const user = makeAuthUser('u_video');

  // Video variants preserve natural colour and produce so_0 jpg thumbnail
  const vidVariants = buildMediaDeliveryVariants({
    secureUrl:
      'https://res.cloudinary.com/demo-cloud/video/upload/v1/talent-hunt/portfolio/videos/u/clip.mp4',
    providerAssetId: 'talent-hunt/portfolio/videos/u/clip',
    resourceType: MediaResourceType.VIDEO,
    category: MediaCategory.PORTFOLIO_VIDEO,
  });
  assert.match(vidVariants.thumbnailUrl, /so_0,f_jpg/);
  assert.equal(JSON.stringify(vidVariants).includes('grayscale'), false);

  // Cancel / fail pending upload
  const authDto = await pipe.transform(
    {
      category: MediaCategory.PORTFOLIO_VIDEO,
      mimeType: 'video/mp4',
      sizeBytes: 2048,
      fileHeaderBase64: makeMp4Buffer().toString('base64'),
    },
    { type: 'body', metatype: AuthorizeMediaUploadDto },
  );
  const pending = await service.authorizeUpload(user, authDto);
  const failed = await service.markUploadFailed(user, pending.assetId, 'User cancelled upload.');
  assert.equal(failed.status, MediaProcessingStatus.FAILED);

  // Abandoned stale pending cleanup
  const stale = await service.authorizeUpload(user, authDto);
  prisma.mediaAssets.get(stale.assetId).createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const cleanedCount = await service.cleanupAbandonedPendingUploads(60);
  assert.equal(cleanedCount, 1);
  assert.equal(prisma.mediaAssets.get(stale.assetId).status, MediaProcessingStatus.FAILED);
});
