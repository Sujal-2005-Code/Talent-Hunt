import assert from 'node:assert/strict';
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
  OnboardingProgressState,
  OrganizationType,
  TalentExperienceLevel,
  UserRole,
} from '@prisma/client';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { validateAvatarImageUpload } from '../dist/media/magic-bytes.utils.js';
import { MediaStorageService } from '../dist/media/media-storage.service.js';
import { CompleteOnboardingDto } from '../dist/onboarding/dto/complete-onboarding.dto.js';
import { UpdateCommonProfileDto } from '../dist/onboarding/dto/update-common-profile.dto.js';
import { UpdateRecruiterProfileDto } from '../dist/onboarding/dto/update-recruiter-profile.dto.js';
import { UpdateTalentProfileDto } from '../dist/onboarding/dto/update-talent-profile.dto.js';
import { OnboardingController } from '../dist/onboarding/onboarding.controller.js';
import { OnboardingService } from '../dist/onboarding/onboarding.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createMockConfig(overrides = {}) {
  const values = {
    NODE_ENV: 'test',
    MEDIA_STORAGE_PROVIDER: 'disabled',
    CLOUDINARY_CLOUD_NAME: undefined,
    CLOUDINARY_API_KEY: undefined,
    CLOUDINARY_API_SECRET: undefined,
    MAX_AVATAR_BYTES: 2 * 1024 * 1024,
    ...overrides,
  };
  return { get: (key) => values[key] };
}

function createOnboardingMemoryPrisma() {
  const categories = new Map([
    [
      'cat_singing',
      {
        id: 'cat_singing',
        slug: 'singing',
        name: 'Singing',
        description: 'Vocals',
        sortOrder: 1,
        isActive: true,
      },
    ],
    [
      'cat_dance',
      {
        id: 'cat_dance',
        slug: 'dancing',
        name: 'Dancing',
        description: 'Dance',
        sortOrder: 2,
        isActive: true,
      },
    ],
  ]);
  const skills = new Map([
    [
      'skill_vocals',
      {
        id: 'skill_vocals',
        slug: 'classical-vocals',
        name: 'Classical Vocals',
        categoryId: 'cat_singing',
        isActive: true,
      },
    ],
    [
      'skill_choreo',
      {
        id: 'skill_choreo',
        slug: 'choreography',
        name: 'Choreography',
        categoryId: 'cat_dance',
        isActive: true,
      },
    ],
  ]);

  const userProfiles = new Map();
  const talentProfiles = new Map();
  const talentProfileCategories = [];
  const talentProfileSkills = [];
  const recruiterProfiles = new Map();
  let seq = 1;

  const prisma = {
    userProfiles,
    talentProfiles,
    recruiterProfiles,
    $transaction: async (cb) => cb(prisma),
    talentCategory: {
      findMany: async () => [...categories.values()],
      findFirst: async ({ where }) => {
        const rec = categories.get(where.id);
        return rec && rec.isActive === where.isActive ? rec : null;
      },
      count: async ({ where }) => {
        const ids = where.id.in;
        return ids.filter((id) => categories.get(id)?.isActive).length;
      },
    },
    skill: {
      findMany: async () => [...skills.values()],
      count: async ({ where }) => {
        const ids = where.id.in;
        return ids.filter((id) => skills.get(id)?.isActive).length;
      },
    },
    userProfile: {
      findUnique: async ({ where }) => userProfiles.get(where.userId) ?? null,
      findFirst: async ({ where }) => {
        for (const prof of userProfiles.values()) {
          if (prof.username === where.username && prof.userId !== where.NOT?.userId) {
            return { id: prof.id };
          }
        }
        return null;
      },
      upsert: async ({ where, update, create }) => {
        let existing = userProfiles.get(where.userId);
        if (!existing) {
          existing = {
            id: `up_${seq++}`,
            ...create,
            commonCompletedAt: null,
            updatedAt: new Date(),
          };
          userProfiles.set(where.userId, existing);
        } else {
          Object.assign(existing, update, { updatedAt: new Date() });
        }
        return { ...existing };
      },
      update: async ({ where, data }) => {
        const existing = userProfiles.get(where.userId);
        if (!existing) throw new Error('UserProfile not found');
        Object.assign(existing, data, { updatedAt: new Date() });
        return { ...existing };
      },
    },
    talentProfile: {
      findUnique: async ({ where, include }) => {
        const tp = talentProfiles.get(where.userId);
        if (!tp) return null;
        return include
          ? {
              ...tp,
              additionalCategories: talentProfileCategories.filter(
                (c) => c.talentProfileId === tp.id,
              ),
              skills: talentProfileSkills.filter((s) => s.talentProfileId === tp.id),
            }
          : {
              ...tp,
              additionalCategories: talentProfileCategories.filter(
                (c) => c.talentProfileId === tp.id,
              ),
              skills: talentProfileSkills.filter((s) => s.talentProfileId === tp.id),
            };
      },
      findUniqueOrThrow: async ({ where }) => {
        const tp = [...talentProfiles.values()].find((p) => p.id === where.id);
        if (!tp) throw new Error('TalentProfile not found');
        return {
          ...tp,
          additionalCategories: talentProfileCategories.filter((c) => c.talentProfileId === tp.id),
          skills: talentProfileSkills.filter((s) => s.talentProfileId === tp.id),
        };
      },
      upsert: async ({ where, update, create }) => {
        let existing = talentProfiles.get(where.userId);
        if (!existing) {
          existing = {
            id: `tp_${seq++}`,
            ...create,
            completedAt: null,
          };
          talentProfiles.set(where.userId, existing);
        } else {
          Object.assign(existing, update);
        }
        return { ...existing };
      },
      update: async ({ where, data }) => {
        const existing = talentProfiles.get(where.userId);
        Object.assign(existing, data);
        return { ...existing };
      },
    },
    talentProfileCategory: {
      deleteMany: async ({ where }) => {
        for (let i = talentProfileCategories.length - 1; i >= 0; i -= 1) {
          const item = talentProfileCategories[i];
          if (
            item.talentProfileId === where.talentProfileId &&
            (!where.categoryId || item.categoryId === where.categoryId)
          ) {
            talentProfileCategories.splice(i, 1);
          }
        }
      },
      createMany: async ({ data }) => {
        for (const row of data) {
          talentProfileCategories.push({ id: `tpc_${seq++}`, ...row });
        }
      },
    },
    talentProfileSkill: {
      deleteMany: async ({ where }) => {
        for (let i = talentProfileSkills.length - 1; i >= 0; i -= 1) {
          if (talentProfileSkills[i].talentProfileId === where.talentProfileId) {
            talentProfileSkills.splice(i, 1);
          }
        }
      },
      createMany: async ({ data }) => {
        for (const row of data) {
          talentProfileSkills.push({ id: `tps_${seq++}`, ...row });
        }
      },
    },
    recruiterProfile: {
      findUnique: async ({ where }) => recruiterProfiles.get(where.userId) ?? null,
      upsert: async ({ where, update, create }) => {
        let existing = recruiterProfiles.get(where.userId);
        if (!existing) {
          existing = {
            id: `rp_${seq++}`,
            ...create,
            completedAt: null,
          };
          recruiterProfiles.set(where.userId, existing);
        } else {
          Object.assign(existing, update);
        }
        return { ...existing };
      },
      update: async ({ where, data }) => {
        const existing = recruiterProfiles.get(where.userId);
        Object.assign(existing, data);
        return { ...existing };
      },
    },
  };

  return prisma;
}

function makeAuthUser(id, roles) {
  return {
    id,
    fullName: `User ${id}`,
    email: `${id}@example.com`,
    role: roles[0] ?? UserRole.TALENT,
    roles,
    permissions: resolvePermissionsForRoles(roles),
    status: 'ACTIVE',
    createdAt: new Date('2026-12-16T12:00:00.000Z'),
  };
}

test('Onboarding authentication & RBAC guards reject unauthenticated requests and unauthorized roles', async () => {
  const sessionService = {
    getCookieConfig: () => ({
      cookieName: 'th_session',
      sameSite: 'lax',
      ttlSeconds: 604800,
      isProduction: false,
    }),
    validateSession: async () => null,
  };
  const sessionGuard = new SessionAuthGuard(sessionService);

  await assert.rejects(
    () =>
      sessionGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ headers: {} }),
          getResponse: () => ({ clearCookie() {} }),
        }),
      }),
    UnauthorizedException,
  );

  const prisma = createOnboardingMemoryPrisma();
  const rbacGuard = new RbacGuard(new Reflector(), new RbacService(prisma));
  const mediaStorage = new MediaStorageService(createMockConfig());
  const onboardingService = new OnboardingService(prisma, mediaStorage);
  const controller = new OnboardingController(onboardingService);

  const talentUser = makeAuthUser('u_talent', [UserRole.TALENT]);
  const recruiterUser = makeAuthUser('u_recruiter', [UserRole.RECRUITER]);

  // Guard prevents TALENT user from accessing PUT /api/onboarding/recruiter
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => controller.updateRecruiterProfile,
        getClass: () => OnboardingController,
        switchToHttp: () => ({ getRequest: () => ({ authUser: talentUser }) }),
      }),
    ForbiddenException,
  );

  // Service also prevents role-specific updates without matching role
  await assert.rejects(
    () =>
      controller.updateRecruiterProfile(talentUser, {
        organizationName: 'Unauthorized Org',
      }),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      controller.updateTalentProfile(recruiterUser, {
        primaryCategoryId: 'cat_singing',
      }),
    ForbiddenException,
  );
  await assert.rejects(
    () => controller.completeOnboarding(talentUser, { section: 'recruiter' }),
    ForbiddenException,
  );
});

test('Common onboarding enforces username normalization/uniqueness/reserved names, URL validation, partial updates, and ownership', async () => {
  const prisma = createOnboardingMemoryPrisma();
  const onboardingService = new OnboardingService(
    prisma,
    new MediaStorageService(createMockConfig()),
  );
  const controller = new OnboardingController(onboardingService);

  const userA = makeAuthUser('user_a', [UserRole.TALENT]);
  const userB = makeAuthUser('user_b', [UserRole.TALENT]);

  // Cross-user tampering payload rejected by DTO ValidationPipe
  await assert.rejects(() =>
    pipe.transform(
      { userId: 'user_b', displayName: 'Tamper', username: 'valid_name', country: 'India' },
      { type: 'body', metatype: UpdateCommonProfileDto },
    ),
  );

  // Invalid username and invalid URL rejected
  await assert.rejects(() =>
    pipe.transform(
      { displayName: 'Aria', username: 'ab', country: 'India' },
      { type: 'body', metatype: UpdateCommonProfileDto },
    ),
  );
  await assert.rejects(() =>
    pipe.transform(
      {
        displayName: 'Aria',
        username: 'aria_ok',
        country: 'India',
        websiteUrl: 'ftp://invalid.com',
      },
      { type: 'body', metatype: UpdateCommonProfileDto },
    ),
  );

  // Reserved username rejected
  await assert.rejects(
    () =>
      controller.updateCommonProfile(userA, {
        displayName: 'Aria Kapoor',
        username: 'admin',
        country: 'India',
      }),
    BadRequestException,
  );

  // Create common profile for userA with normalization
  const validCommonDto = await pipe.transform(
    {
      displayName: '  Aria   Kapoor ',
      username: '  Aria_Kapoor ',
      country: ' India ',
      city: ' Mumbai ',
      websiteUrl: 'https://aria.example.com',
    },
    { type: 'body', metatype: UpdateCommonProfileDto },
  );
  const savedA = await controller.updateCommonProfile(userA, validCommonDto);
  assert.equal(savedA.data.displayName, 'Aria Kapoor');
  assert.equal(savedA.data.username, 'aria_kapoor');
  assert.equal(savedA.data.commonStatus, OnboardingProgressState.IN_PROGRESS);

  // Partial update preserves existing displayName & username when omitted
  const partialDto = await pipe.transform(
    { bio: 'Contemporary vocalist and composer.', websiteUrl: '' },
    { type: 'body', metatype: UpdateCommonProfileDto },
  );
  const partialA = await controller.updateCommonProfile(userA, partialDto);
  assert.equal(partialA.data.displayName, 'Aria Kapoor');
  assert.equal(partialA.data.username, 'aria_kapoor');
  assert.equal(partialA.data.bio, 'Contemporary vocalist and composer.');
  assert.equal(partialA.data.websiteUrl, null);

  // userB cannot claim userA's username
  await assert.rejects(
    () =>
      controller.updateCommonProfile(userB, {
        displayName: 'Other User',
        username: 'aria_kapoor',
        country: 'India',
      }),
    ConflictException,
  );

  // User retrieval strictly returns only authenticated user's profile
  const profileB = await controller.getProfile(userB);
  assert.equal(profileB.data.commonProfile, null);
});

test('TALENT, RECRUITER, and multi-role onboarding track completion independently', async () => {
  const prisma = createOnboardingMemoryPrisma();
  const onboardingService = new OnboardingService(
    prisma,
    new MediaStorageService(createMockConfig()),
  );
  const controller = new OnboardingController(onboardingService);

  const multiUser = makeAuthUser('u_multi', [UserRole.TALENT, UserRole.RECRUITER]);

  const initialStatus = await controller.getStatus(multiUser);
  assert.deepEqual(initialStatus.data.applicableRoles, ['TALENT', 'RECRUITER']);
  assert.equal(initialStatus.data.isComplete, false);
  assert.equal(initialStatus.data.nextRecommendedStep, 'common');

  // Cannot complete before required fields exist
  const completeAllDto = await pipe.transform(
    {},
    { type: 'body', metatype: CompleteOnboardingDto },
  );
  await assert.rejects(
    () => controller.completeOnboarding(multiUser, completeAllDto),
    BadRequestException,
  );

  // Save common basics
  await controller.updateCommonProfile(multiUser, {
    displayName: 'Multi Role Creator',
    username: 'multi_creator',
    country: 'India',
  });

  // Save TALENT details across partial requests
  const talentStep1 = await pipe.transform(
    { primaryCategoryId: 'cat_singing', additionalCategoryIds: ['cat_singing', 'cat_dance'] },
    { type: 'body', metatype: UpdateTalentProfileDto },
  );
  const savedTalent1 = await controller.updateTalentProfile(multiUser, talentStep1);
  assert.equal(savedTalent1.data.primaryCategoryId, 'cat_singing');
  // Duplicate primary removed from additionalCategoryIds
  assert.deepEqual(savedTalent1.data.additionalCategoryIds, ['cat_dance']);

  const talentStep2 = await pipe.transform(
    {
      skillIds: ['skill_vocals'],
      experienceLevel: TalentExperienceLevel.ADVANCED,
      yearsExperience: 4,
      introduction: 'Classically trained vocalist blending electronic production.',
      showcaseInterests: ['Online Competitions'],
    },
    { type: 'body', metatype: UpdateTalentProfileDto },
  );
  await controller.updateTalentProfile(multiUser, talentStep2);

  // Complete TALENT section only -> RECRUITER remains incomplete and isComplete stays false
  const afterTalentComplete = await controller.completeOnboarding(multiUser, { section: 'talent' });
  assert.equal(afterTalentComplete.data.commonStatus, OnboardingProgressState.COMPLETED);
  assert.equal(afterTalentComplete.data.talentStatus, OnboardingProgressState.COMPLETED);
  assert.equal(afterTalentComplete.data.recruiterStatus, OnboardingProgressState.NOT_STARTED);
  assert.equal(afterTalentComplete.data.isComplete, false);
  assert.equal(afterTalentComplete.data.nextRecommendedStep, 'recruiter');

  // Complete RECRUITER details & mark complete
  const recruiterDto = await pipe.transform(
    {
      organizationName: 'Northlight Productions',
      organizationType: OrganizationType.STUDIO_OR_AGENCY,
      industry: 'Performing Arts',
      location: 'Bengaluru, India',
      recruitmentPurpose: 'Scouting vocalists and choreographers for upcoming seasonal showcases.',
    },
    { type: 'body', metatype: UpdateRecruiterProfileDto },
  );
  await controller.updateRecruiterProfile(multiUser, recruiterDto);

  const finalStatus = await controller.completeOnboarding(multiUser, { section: 'all' });
  assert.equal(finalStatus.data.talentStatus, OnboardingProgressState.COMPLETED);
  assert.equal(finalStatus.data.recruiterStatus, OnboardingProgressState.COMPLETED);
  assert.equal(finalStatus.data.isComplete, true);
  assert.equal(finalStatus.data.nextRecommendedStep, 'complete');
});

test('Avatar image upload validates magic bytes, size limits, MIME mismatches, and storage availability', async () => {
  const pngBytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  const jpegBytes = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);
  const spoofedHtmlBytes = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

  // Rejects spoofed file even when claiming image/png
  assert.throws(
    () =>
      validateAvatarImageUpload({
        buffer: spoofedHtmlBytes,
        declaredMimeType: 'image/png',
        maxBytes: 2 * 1024 * 1024,
      }),
    BadRequestException,
  );

  // Rejects MIME mismatch (JPEG bytes claiming image/png)
  assert.throws(
    () =>
      validateAvatarImageUpload({
        buffer: jpegBytes,
        declaredMimeType: 'image/png',
        maxBytes: 2 * 1024 * 1024,
      }),
    BadRequestException,
  );

  // Rejects oversized files
  assert.throws(
    () =>
      validateAvatarImageUpload({
        buffer: Buffer.alloc(1024, 0xff),
        declaredMimeType: 'image/png',
        maxBytes: 512,
      }),
    PayloadTooLargeException,
  );

  // Disabled storage throws clear 503 without silently storing file in PostgreSQL
  const prisma = createOnboardingMemoryPrisma();
  const mediaStorage = new MediaStorageService(
    createMockConfig({ MEDIA_STORAGE_PROVIDER: 'disabled' }),
  );
  const controller = new OnboardingController(new OnboardingService(prisma, mediaStorage));
  const user = makeAuthUser('u_media', [UserRole.TALENT]);

  await assert.rejects(
    () => controller.uploadAvatar(user, { buffer: pngBytes, mimetype: 'image/png' }),
    ServiceUnavailableException,
  );

  // Enabled provider stores validated image cleanly and persists avatarUrl
  mediaStorage.setProviderForTesting({
    async uploadAvatar({ userId, extension }) {
      return {
        url: `https://res.cloudinary.com/demo/image/upload/v1/talent-hunt/avatars/${userId}/avatar.${extension}`,
        publicId: `talent-hunt/avatars/${userId}/avatar`,
      };
    },
  });

  const uploaded = await controller.uploadAvatar(user, { buffer: pngBytes, mimetype: 'image/png' });
  assert.match(uploaded.data.avatarUrl, /^https:\/\/res\.cloudinary\.com\/demo\//);
  assert.equal(prisma.userProfiles.get('u_media').avatarUrl, uploaded.data.avatarUrl);
});
