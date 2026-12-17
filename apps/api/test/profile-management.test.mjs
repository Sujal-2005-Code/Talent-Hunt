import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  OnboardingProgressState,
  Prisma,
  ProfileVisibility,
  TalentExperienceLevel,
  UserRole,
} from '@prisma/client';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { UpdateMyProfileDto } from '../dist/profiles/dto/update-my-profile.dto.js';
import { MyProfileController } from '../dist/profiles/my-profile.controller.js';
import { MyProfileService } from '../dist/profiles/my-profile.service.js';
import { PublicProfilesService } from '../dist/profiles/public-profiles.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function createMemoryStore(options = {}) {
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
        description: 'Movement',
        sortOrder: 2,
        isActive: true,
      },
    ],
    [
      'cat_guitar',
      {
        id: 'cat_music',
        slug: 'music-instruments',
        name: 'Music & Instruments',
        description: 'Instruments',
        sortOrder: 3,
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
    [
      'skill_guitar',
      {
        id: 'skill_guitar',
        slug: 'acoustic-guitar',
        name: 'Acoustic Guitar',
        categoryId: 'cat_music',
        isActive: true,
      },
    ],
  ]);

  const users = new Map();
  const profilesByUser = new Map();
  const talentByUser = new Map();

  users.set('user_talent', {
    id: 'user_talent',
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    userRoles: [{ role: { name: UserRole.TALENT } }],
  });
  profilesByUser.set('user_talent', {
    id: 'prof_1',
    userId: 'user_talent',
    displayName: 'Sujal Sharma',
    username: 'sujal_creator',
    avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
    bio: 'Original vocalist.',
    country: 'India',
    stateRegion: 'Maharashtra',
    city: 'Mumbai',
    websiteUrl: 'https://sujal.example.com',
    visibility: ProfileVisibility.PRIVATE,
    commonStatus: OnboardingProgressState.COMPLETED,
    commonCompletedAt: new Date(),
  });
  talentByUser.set('user_talent', {
    id: 'tp_1',
    userId: 'user_talent',
    primaryCategoryId: 'cat_singing',
    additionalCategoryIds: ['cat_music'],
    skillIds: ['skill_vocals'],
    experienceLevel: TalentExperienceLevel.INTERMEDIATE,
    yearsExperience: 4,
    introduction: 'Singing indie and acoustic originals since 2021.',
    showcaseInterests: ['Online Competitions'],
    onboardingStatus: OnboardingProgressState.COMPLETED,
    completedAt: new Date(),
  });

  users.set('user_other', {
    id: 'user_other',
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    userRoles: [{ role: { name: UserRole.TALENT } }],
  });
  profilesByUser.set('user_other', {
    id: 'prof_other',
    userId: 'user_other',
    displayName: 'Another Creator',
    username: 'taken_handle',
    avatarUrl: null,
    bio: 'Other bio',
    country: 'India',
    stateRegion: null,
    city: null,
    websiteUrl: null,
    visibility: ProfileVisibility.PUBLIC,
    commonStatus: OnboardingProgressState.COMPLETED,
    commonCompletedAt: new Date(),
  });
  talentByUser.set('user_other', {
    id: 'tp_other',
    userId: 'user_other',
    primaryCategoryId: 'cat_dance',
    additionalCategoryIds: [],
    skillIds: ['skill_choreo'],
    experienceLevel: TalentExperienceLevel.ADVANCED,
    yearsExperience: 5,
    introduction: 'Contemporary stage choreography performer.',
    showcaseInterests: [],
    onboardingStatus: OnboardingProgressState.COMPLETED,
    completedAt: new Date(),
  });

  users.set('user_incomplete', {
    id: 'user_incomplete',
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    userRoles: [{ role: { name: UserRole.TALENT } }],
  });
  profilesByUser.set('user_incomplete', {
    id: 'prof_inc',
    userId: 'user_incomplete',
    displayName: 'Incomplete Creator',
    username: 'incomplete_creator',
    avatarUrl: null,
    bio: null,
    country: 'India',
    stateRegion: null,
    city: null,
    websiteUrl: null,
    visibility: ProfileVisibility.PRIVATE,
    commonStatus: OnboardingProgressState.COMPLETED,
    commonCompletedAt: new Date(),
  });
  talentByUser.set('user_incomplete', {
    id: 'tp_inc',
    userId: 'user_incomplete',
    primaryCategoryId: 'cat_singing',
    additionalCategoryIds: [],
    skillIds: ['skill_vocals'],
    experienceLevel: TalentExperienceLevel.BEGINNER,
    yearsExperience: null,
    introduction: 'Still finishing onboarding steps cleanly.',
    showcaseInterests: [],
    onboardingStatus: OnboardingProgressState.IN_PROGRESS,
    completedAt: null,
  });

  users.set('user_recruiter', {
    id: 'user_recruiter',
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    userRoles: [{ role: { name: UserRole.RECRUITER } }],
  });

  const hydrateTalent = (tp) => {
    if (!tp) return null;
    return {
      ...tp,
      primaryCategory: tp.primaryCategoryId ? (categories.get(tp.primaryCategoryId) ?? null) : null,
      additionalCategories: tp.additionalCategoryIds.map((categoryId) => ({
        categoryId,
        category: categories.get(categoryId) ?? null,
      })),
      skills: tp.skillIds.map((skillId) => ({
        skillId,
        skill: skills.get(skillId) ?? null,
      })),
    };
  };

  const prisma = {
    talentCategory: {
      findMany: async () => Array.from(categories.values()).filter((c) => c.isActive),
      findFirst: async ({ where }) => {
        const c = categories.get(where.id);
        return c && c.isActive ? c : null;
      },
      count: async ({ where }) =>
        where.id.in.filter((id) => {
          const c = categories.get(id);
          return Boolean(c && c.isActive);
        }).length,
    },
    skill: {
      findMany: async () => Array.from(skills.values()).filter((s) => s.isActive),
      count: async ({ where }) =>
        where.id.in.filter((id) => {
          const s = skills.get(id);
          return Boolean(s && s.isActive);
        }).length,
    },
    user: {
      findUnique: async ({ where }) => {
        const u = users.get(where.id);
        if (!u) return null;
        return {
          ...u,
          userProfile: profilesByUser.get(u.id) ?? null,
          talentProfile: hydrateTalent(talentByUser.get(u.id) ?? null),
        };
      },
    },
    userProfile: {
      findFirst: async ({ where }) => {
        for (const p of profilesByUser.values()) {
          if (p.username === where.username && p.userId !== where.NOT?.userId) {
            return { id: p.id };
          }
        }
        return null;
      },
      findUnique: async ({ where }) => {
        if (where.userId) return profilesByUser.get(where.userId) ?? null;
        for (const p of profilesByUser.values()) {
          if (p.username === where.username) {
            const u = users.get(p.userId);
            return {
              ...p,
              user: {
                ...u,
                talentProfile: hydrateTalent(talentByUser.get(u.id) ?? null),
              },
            };
          }
        }
        return null;
      },
      upsert: async ({ where, update, create }) => {
        if (
          options.simulateUniqueRaceOnUsername &&
          update.username === options.simulateUniqueRaceOnUsername
        ) {
          throw new Prisma.PrismaClientKnownRequestError('Unique violation', {
            code: 'P2002',
            clientVersion: '6.19.3',
          });
        }
        const existing = profilesByUser.get(where.userId);
        const saved = existing
          ? { ...existing, ...update }
          : { id: `prof_${where.userId}`, ...create };
        profilesByUser.set(where.userId, saved);
        return saved;
      },
    },
    talentProfile: {
      upsert: async ({ where, update, create }) => {
        const existing = talentByUser.get(where.userId);
        const saved = existing
          ? { ...existing, ...update }
          : {
              id: `tp_${where.userId}`,
              additionalCategoryIds: [],
              skillIds: [],
              ...create,
            };
        talentByUser.set(where.userId, saved);
        return { id: saved.id };
      },
    },
    talentProfileCategory: {
      deleteMany: async ({ where }) => {
        for (const tp of talentByUser.values()) {
          if (tp.id === where.talentProfileId) {
            tp.additionalCategoryIds = where.categoryId
              ? tp.additionalCategoryIds.filter((id) => id !== where.categoryId)
              : [];
          }
        }
      },
      createMany: async ({ data }) => {
        for (const row of data) {
          for (const tp of talentByUser.values()) {
            if (
              tp.id === row.talentProfileId &&
              !tp.additionalCategoryIds.includes(row.categoryId)
            ) {
              tp.additionalCategoryIds.push(row.categoryId);
            }
          }
        }
      },
    },
    talentProfileSkill: {
      deleteMany: async ({ where }) => {
        for (const tp of talentByUser.values()) {
          if (tp.id === where.talentProfileId) {
            tp.skillIds = [];
          }
        }
      },
      createMany: async ({ data }) => {
        for (const row of data) {
          for (const tp of talentByUser.values()) {
            if (tp.id === row.talentProfileId && !tp.skillIds.includes(row.skillId)) {
              tp.skillIds.push(row.skillId);
            }
          }
        }
      },
    },
    $transaction: async (fn) => fn(prisma),
  };

  const mockOnboardingService = {
    getCatalog: async () => ({
      categories: Array.from(categories.values()),
      skills: Array.from(skills.values()),
      showcaseInterests: ['Online Competitions', 'Live Auditions'],
    }),
  };

  return { prisma, mockOnboardingService, users, profilesByUser };
}

function makeAuthUser(id, roles) {
  return {
    id,
    fullName: 'Test User',
    email: 'test@example.com',
    role: roles[0],
    roles,
    permissions: resolvePermissionsForRoles(roles),
    status: AccountStatus.ACTIVE,
    createdAt: new Date(),
  };
}

test('Profile management guards enforce authentication (401) and TALENT RBAC role (403)', async () => {
  const sessionService = {
    getCookieConfig: () => ({
      cookieName: 'th_session',
      cookieSameSite: 'lax',
      isProduction: false,
    }),
    validateSession: async () => null,
  };
  const sessionGuard = new SessionAuthGuard(sessionService);
  const unauthReq = { headers: {} };
  await assert.rejects(
    () =>
      sessionGuard.canActivate({
        switchToHttp: () => ({
          getRequest: () => unauthReq,
          getResponse: () => ({ clearCookie: () => {} }),
        }),
      }),
    UnauthorizedException,
  );

  const { prisma, mockOnboardingService } = createMemoryStore();
  const rbacGuard = new RbacGuard(new Reflector(), new RbacService(prisma));
  const recruiterReq = { authUser: makeAuthUser('user_recruiter', [UserRole.RECRUITER]) };
  const dummyHandler = MyProfileController.prototype.updateMyProfile;
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => dummyHandler,
        getClass: () => MyProfileController,
        switchToHttp: () => ({ getRequest: () => recruiterReq }),
      }),
    ForbiddenException,
  );

  const service = new MyProfileService(prisma, mockOnboardingService);
  await assert.rejects(
    () => service.getMyProfile(makeAuthUser('user_recruiter', [UserRole.RECRUITER])),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      service.updateMyProfile(makeAuthUser('user_recruiter', [UserRole.RECRUITER]), {
        bio: 'Attempted edit',
      }),
    ForbiddenException,
  );
});

test('UpdateMyProfileDto ValidationPipe rejects mass-assignment, role tampering, invalid URLs, and invalid visibility', async () => {
  const valid = await pipe.transform(
    {
      displayName: '  Sujal   Edited  ',
      username: '  Sujal_New  ',
      websiteUrl: 'https://portfolio.example.com',
      visibility: 'PUBLIC',
    },
    { type: 'body', metatype: UpdateMyProfileDto },
  );
  assert.equal(valid.displayName, 'Sujal Edited');
  assert.equal(valid.username, 'sujal_new');

  for (const badPayload of [
    { userId: 'user_other' },
    { role: 'ADMIN' },
    { roles: ['SUPER_ADMIN'] },
    { status: 'SUSPENDED' },
    { emailVerified: true },
    { avatarUrl: 'https://evil.example.com/x.jpg' },
    { commonStatus: 'COMPLETED' },
    { onboardingStatus: 'COMPLETED' },
    { websiteUrl: 'javascript:alert(1)' },
    { visibility: 'EVERYONE' },
    { introduction: 'too short' },
  ]) {
    await assert.rejects(
      () => pipe.transform(badPayload, { type: 'body', metatype: UpdateMyProfileDto }),
      BadRequestException,
    );
  }
});

test('MyProfileService performs partial updates, preserves existing avatar & omitted fields, and enforces username rules', async () => {
  const { prisma, mockOnboardingService } = createMemoryStore();
  const service = new MyProfileService(prisma, mockOnboardingService);
  const authUser = makeAuthUser('user_talent', [UserRole.TALENT]);

  const initial = await service.getMyProfile(authUser);
  assert.equal(initial.profile.visibility, ProfileVisibility.PRIVATE);
  assert.equal(
    initial.profile.avatarUrl,
    'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
  );
  assert.equal(initial.eligibility.isEligibleForPublic, true);
  assert.equal(initial.eligibility.publicProfilePath, null);

  // Partial update basic info only
  const afterBasic = await service.updateMyProfile(authUser, {
    displayName: 'Sujal Updated',
    bio: 'Updated bio only.',
    city: 'Pune',
  });
  assert.equal(afterBasic.profile.displayName, 'Sujal Updated');
  assert.equal(afterBasic.profile.bio, 'Updated bio only.');
  assert.equal(afterBasic.profile.city, 'Pune');
  assert.equal(afterBasic.profile.country, 'India');
  assert.equal(
    afterBasic.profile.avatarUrl,
    'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
  );
  assert.deepEqual(afterBasic.talent.skillIds, ['skill_vocals']);

  // Duplicate & reserved usernames rejected
  await assert.rejects(
    () => service.updateMyProfile(authUser, { username: 'taken_handle' }),
    ConflictException,
  );
  await assert.rejects(
    () => service.updateMyProfile(authUser, { username: 'admin' }),
    BadRequestException,
  );

  // Concurrent P2002 race condition handled cleanly
  const raceStore = createMemoryStore({ simulateUniqueRaceOnUsername: 'race_handle' });
  const raceService = new MyProfileService(raceStore.prisma, raceStore.mockOnboardingService);
  await assert.rejects(
    () => raceService.updateMyProfile(authUser, { username: 'race_handle' }),
    ConflictException,
  );

  // Partial talent update updates categories/skills without preserving duplicate primary in additionalCategories
  const afterTalent = await service.updateMyProfile(authUser, {
    primaryCategoryId: 'cat_dance',
    additionalCategoryIds: ['cat_dance', 'cat_singing'],
    skillIds: ['skill_choreo', 'skill_vocals'],
    experienceLevel: TalentExperienceLevel.ADVANCED,
    introduction: 'Updated choreographer and vocalist introduction for 2026.',
  });
  assert.equal(afterTalent.talent.primaryCategoryId, 'cat_dance');
  assert.deepEqual(afterTalent.talent.additionalCategoryIds, ['cat_singing']);
  assert.deepEqual(afterTalent.talent.skillIds, ['skill_choreo', 'skill_vocals']);
  assert.equal(afterTalent.talent.experienceLevel, TalentExperienceLevel.ADVANCED);

  // Cannot clear all skills on completed creator profile
  await assert.rejects(
    () => service.updateMyProfile(authUser, { skillIds: [] }),
    BadRequestException,
  );
});

test('Visibility transitions sync immediately with PublicProfilesService and block incomplete/unverified accounts', async () => {
  const { prisma, mockOnboardingService, users } = createMemoryStore();
  const myService = new MyProfileService(prisma, mockOnboardingService);
  const publicService = new PublicProfilesService(prisma);
  const authUser = makeAuthUser('user_talent', [UserRole.TALENT]);

  // Initially PRIVATE -> 404 on public endpoint
  await assert.rejects(
    () => publicService.getPublicProfileByUsername('sujal_creator'),
    NotFoundException,
  );

  // Incomplete profile cannot become PUBLIC
  await assert.rejects(
    () =>
      myService.updateMyProfile(makeAuthUser('user_incomplete', [UserRole.TALENT]), {
        visibility: ProfileVisibility.PUBLIC,
      }),
    BadRequestException,
  );

  // Unverified account cannot become PUBLIC
  users.get('user_talent').emailVerified = false;
  await assert.rejects(
    () => myService.updateMyProfile(authUser, { visibility: ProfileVisibility.PUBLIC }),
    BadRequestException,
  );
  users.get('user_talent').emailVerified = true;

  // Eligible account transitions PRIVATE -> PUBLIC
  const madePublic = await myService.updateMyProfile(authUser, {
    visibility: ProfileVisibility.PUBLIC,
    displayName: 'Sujal Live',
    username: 'sujal_live',
  });
  assert.equal(madePublic.profile.visibility, ProfileVisibility.PUBLIC);
  assert.equal(madePublic.eligibility.publicProfilePath, '/u/sujal_live');

  // Old username returns 404; new username resolves immediately with updated fields
  await assert.rejects(
    () => publicService.getPublicProfileByUsername('sujal_creator'),
    NotFoundException,
  );
  const publicProfile = await publicService.getPublicProfileByUsername('sujal_live');
  assert.equal(publicProfile.displayName, 'Sujal Live');

  // Transition PUBLIC -> PRIVATE immediately hides profile again
  const madePrivate = await myService.updateMyProfile(authUser, {
    visibility: ProfileVisibility.PRIVATE,
  });
  assert.equal(madePrivate.profile.visibility, ProfileVisibility.PRIVATE);
  assert.equal(madePrivate.eligibility.publicProfilePath, null);
  await assert.rejects(
    () => publicService.getPublicProfileByUsername('sujal_live'),
    NotFoundException,
  );
});
