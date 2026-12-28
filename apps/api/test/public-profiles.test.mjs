import assert from 'node:assert/strict';
import test from 'node:test';
import { NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  AchievementType,
  AchievementVerificationStatus,
  BadgeCategory,
  BadgeStatus,
  CertificateStatus,
  CompetitionRegistrationType,
  MediaProcessingStatus,
  MediaResourceType,
  OnboardingProgressState,
  ProfileVisibility,
  TalentExperienceLevel,
  UserRole,
} from '@prisma/client';
import { PublicProfilesController } from '../dist/profiles/public-profiles.controller.js';
import { PublicProfilesService } from '../dist/profiles/public-profiles.service.js';

function createBaseRecord(overrides = {}) {
  return {
    id: 'internal_profile_id',
    userId: 'internal_user_id',
    displayName: 'Sujal Sharma',
    username: 'sujal_creator',
    avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
    bio: 'Vocalist and multi-instrumentalist crafting original indie acoustic sets.',
    country: 'India',
    stateRegion: 'Maharashtra',
    city: 'Mumbai',
    websiteUrl: 'https://sujal.example.com',
    visibility: ProfileVisibility.PUBLIC,
    commonStatus: OnboardingProgressState.COMPLETED,
    user: {
      id: 'internal_user_id',
      email: 'sujal.private@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$secret_hash',
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      sessions: [{ id: 'sess_secret_1', tokenHash: 'hash_secret' }],
      authTokens: [{ id: 'tok_secret_1', tokenHash: 'hash_secret' }],
      userRoles: [{ role: { name: UserRole.TALENT } }],
      recruiterProfile: {
        organizationName: 'Private Studio Org',
      },
      talentProfile: {
        id: 'internal_talent_id',
        experienceLevel: TalentExperienceLevel.ADVANCED,
        yearsExperience: 6,
        introduction: 'Performing live acoustic sets and original compositions since 2020.',
        showcaseInterests: ['Online Competitions', 'Live Auditions'],
        onboardingStatus: OnboardingProgressState.COMPLETED,
        primaryCategory: {
          id: 'cat_singing',
          slug: 'singing',
          name: 'Singing',
          isActive: true,
        },
        additionalCategories: [
          {
            category: {
              id: 'cat_music',
              slug: 'music-instruments',
              name: 'Music & Instruments',
              isActive: true,
            },
          },
          {
            // Duplicate of primary category should be deduplicated cleanly
            category: {
              id: 'cat_singing',
              slug: 'singing',
              name: 'Singing',
              isActive: true,
            },
          },
        ],
        skills: [
          {
            skill: {
              id: 'skill_vocals',
              slug: 'classical-vocals',
              name: 'Classical Vocals',
              isActive: true,
            },
          },
          {
            skill: {
              id: 'skill_guitar',
              slug: 'acoustic-guitar',
              name: 'Acoustic Guitar',
              isActive: true,
            },
          },
        ],
      },
    },
    ...overrides,
  };
}

function applySelect(source, select) {
  if (!select || source === null || source === undefined) {
    return source;
  }
  const result = {};
  for (const [key, spec] of Object.entries(select)) {
    if (!spec) continue;
    const value = source[key];
    if (spec === true) {
      result[key] = value;
    } else if (typeof spec === 'object' && 'select' in spec) {
      if (Array.isArray(value)) {
        const filtered =
          'where' in spec && spec.where && typeof spec.where === 'object' && 'status' in spec.where
            ? value.filter((item) => item?.status === spec.where.status)
            : value;
        result[key] = filtered.map((item) => applySelect(item, spec.select));
      } else {
        result[key] = applySelect(value, spec.select);
      }
    }
  }
  return result;
}

function createMemoryPrisma(records) {
  const byUsername = new Map(records.map((record) => [record.username, record]));
  let lastSelect = null;

  return {
    getLastSelect: () => lastSelect,
    userProfile: {
      findUnique: async ({ where, select }) => {
        lastSelect = select;
        const found = byUsername.get(where.username) ?? null;
        return found ? applySelect(found, select) : null;
      },
    },
  };
}

test('PublicProfilesService returns strictly allowlisted public profile for eligible PUBLIC TALENT user', async () => {
  const record = createBaseRecord();
  const prisma = createMemoryPrisma([record]);
  const service = new PublicProfilesService(prisma);

  const profile = await service.getPublicProfileByUsername('sujal_creator');

  assert.deepEqual(Object.keys(profile).sort(), [
    'achievements',
    'avatarUrl',
    'bio',
    'coverUrl',
    'displayName',
    'location',
    'portfolio',
    'talent',
    'username',
    'websiteUrl',
  ]);
  assert.equal(profile.coverUrl, null);
  assert.equal(profile.username, 'sujal_creator');
  assert.equal(profile.displayName, 'Sujal Sharma');
  assert.equal(profile.avatarUrl, 'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg');
  assert.equal(profile.bio, record.bio);
  assert.deepEqual(profile.location, {
    country: 'India',
    stateRegion: 'Maharashtra',
    city: 'Mumbai',
  });
  assert.equal(profile.websiteUrl, 'https://sujal.example.com');
  assert.deepEqual(profile.talent.primaryCategory, { slug: 'singing', name: 'Singing' });
  assert.deepEqual(profile.talent.additionalCategories, [
    { slug: 'music-instruments', name: 'Music & Instruments' },
  ]);
  assert.deepEqual(profile.talent.skills, [
    { slug: 'classical-vocals', name: 'Classical Vocals' },
    { slug: 'acoustic-guitar', name: 'Acoustic Guitar' },
  ]);
  assert.equal(profile.talent.experienceLevel, TalentExperienceLevel.ADVANCED);
  assert.equal(profile.talent.yearsExperience, 6);
  assert.deepEqual(profile.portfolio, { items: [] });
  assert.deepEqual(profile.achievements, { items: [], badges: [], certificates: [] });

  // Verify sensitive fields were never selected or serialized
  const serialized = JSON.stringify(profile);
  assert.equal(serialized.includes('sujal.private@example.com'), false);
  assert.equal(serialized.includes('argon2id'), false);
  assert.equal(serialized.includes('internal_user_id'), false);
  assert.equal(serialized.includes('internal_profile_id'), false);
  assert.equal(serialized.includes('sess_secret_1'), false);
  assert.equal(serialized.includes('tok_secret_1'), false);
  assert.equal(serialized.includes('Private Studio Org'), false);
  assert.equal('email' in prisma.getLastSelect().user.select, false);
  assert.equal('passwordHash' in prisma.getLastSelect().user.select, false);
});

test('PublicProfilesService normalizes uppercase and padded usernames consistently', async () => {
  const prisma = createMemoryPrisma([createBaseRecord()]);
  const service = new PublicProfilesService(prisma);

  const profile = await service.getPublicProfileByUsername('  SUJAL_Creator  ');
  assert.equal(profile.username, 'sujal_creator');
});

test('PublicProfilesService throws 404 for unknown, invalid, or reserved usernames', async () => {
  const prisma = createMemoryPrisma([createBaseRecord()]);
  const service = new PublicProfilesService(prisma);

  await assert.rejects(
    () => service.getPublicProfileByUsername('nonexistent_creator'),
    NotFoundException,
  );
  await assert.rejects(() => service.getPublicProfileByUsername('ab'), NotFoundException);
  await assert.rejects(
    () => service.getPublicProfileByUsername('invalid-name!'),
    NotFoundException,
  );
  await assert.rejects(() => service.getPublicProfileByUsername('admin'), NotFoundException);
});

test('PublicProfilesService rejects PRIVATE profiles by default', async () => {
  const prisma = createMemoryPrisma([createBaseRecord({ visibility: ProfileVisibility.PRIVATE })]);
  const service = new PublicProfilesService(prisma);

  await assert.rejects(
    () => service.getPublicProfileByUsername('sujal_creator'),
    NotFoundException,
  );
});

test('PublicProfilesService rejects incomplete common or TALENT onboarding', async () => {
  const incompleteCommon = createBaseRecord({
    username: 'incomplete_common',
    commonStatus: OnboardingProgressState.IN_PROGRESS,
  });
  const baseForTalent = createBaseRecord({ username: 'incomplete_talent' });
  baseForTalent.user.talentProfile.onboardingStatus = OnboardingProgressState.IN_PROGRESS;

  const missingTalentProfile = createBaseRecord({ username: 'no_talent_profile' });
  missingTalentProfile.user.talentProfile = null;

  const prisma = createMemoryPrisma([incompleteCommon, baseForTalent, missingTalentProfile]);
  const service = new PublicProfilesService(prisma);

  await assert.rejects(
    () => service.getPublicProfileByUsername('incomplete_common'),
    NotFoundException,
  );
  await assert.rejects(
    () => service.getPublicProfileByUsername('incomplete_talent'),
    NotFoundException,
  );
  await assert.rejects(
    () => service.getPublicProfileByUsername('no_talent_profile'),
    NotFoundException,
  );
});

test('PublicProfilesService rejects unverified or inactive accounts', async () => {
  const unverified = createBaseRecord({ username: 'unverified_user' });
  unverified.user.emailVerified = false;

  const suspended = createBaseRecord({ username: 'suspended_user' });
  suspended.user.status = AccountStatus.SUSPENDED;

  const prisma = createMemoryPrisma([unverified, suspended]);
  const service = new PublicProfilesService(prisma);

  await assert.rejects(
    () => service.getPublicProfileByUsername('unverified_user'),
    NotFoundException,
  );
  await assert.rejects(
    () => service.getPublicProfileByUsername('suspended_user'),
    NotFoundException,
  );
});

test('PublicProfilesService rejects non-TALENT accounts (RECRUITER, JUDGE, ADMIN, MODERATOR, SUPER_ADMIN)', async () => {
  const nonTalentRoles = [
    UserRole.RECRUITER,
    UserRole.JUDGE,
    UserRole.MODERATOR,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
  ];

  const records = nonTalentRoles.map((roleName) => {
    const rec = createBaseRecord({ username: `role_${roleName.toLowerCase()}` });
    rec.user.userRoles = [{ role: { name: roleName } }];
    return rec;
  });

  const prisma = createMemoryPrisma(records);
  const service = new PublicProfilesService(prisma);

  for (const roleName of nonTalentRoles) {
    await assert.rejects(
      () => service.getPublicProfileByUsername(`role_${roleName.toLowerCase()}`),
      NotFoundException,
    );
  }
});

test('PublicProfilesService permits multi-role user who holds TALENT alongside JUDGE', async () => {
  const multiRole = createBaseRecord({ username: 'talent_and_judge' });
  multiRole.user.userRoles = [
    { role: { name: UserRole.TALENT } },
    { role: { name: UserRole.JUDGE } },
  ];

  const prisma = createMemoryPrisma([multiRole]);
  const service = new PublicProfilesService(prisma);

  const profile = await service.getPublicProfileByUsername('talent_and_judge');
  assert.equal(profile.username, 'talent_and_judge');
});

test('PublicProfilesController wraps response in standard API success envelope', async () => {
  const prisma = createMemoryPrisma([createBaseRecord()]);
  const service = new PublicProfilesService(prisma);
  const controller = new PublicProfilesController(service);

  const response = await controller.getPublicProfile('sujal_creator');
  assert.equal(response.success, true);
  assert.equal(typeof response.timestamp, 'string');
  assert.equal(response.data.profile.username, 'sujal_creator');
});

test('PublicProfilesService exposes only PUBLIC READY portfolio items in display order and excludes PRIVATE/unready items', async () => {
  const record = createBaseRecord({ username: 'portfolio_creator' });
  record.user.portfolioItems = [
    {
      id: 'item_private_secret',
      title: 'Private Draft Work',
      description: 'Should never appear publicly.',
      tags: ['secret_tag'],
      visibility: ProfileVisibility.PRIVATE,
      sortOrder: 0,
      createdAt: new Date('2026-12-16T00:00:00.000Z'),
      category: { slug: 'singing', name: 'Singing', isActive: true },
      mediaAsset: {
        resourceType: MediaResourceType.IMAGE,
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/private-secret.jpg',
        thumbnailUrl: null,
        width: 800,
        height: 600,
        durationSec: null,
        status: MediaProcessingStatus.READY,
      },
    },
    {
      id: 'item_pending_unready',
      title: 'Pending Upload Item',
      description: 'Still uploading.',
      tags: [],
      visibility: ProfileVisibility.PUBLIC,
      sortOrder: 1,
      createdAt: new Date('2026-12-16T00:01:00.000Z'),
      category: null,
      mediaAsset: {
        resourceType: MediaResourceType.IMAGE,
        secureUrl: null,
        thumbnailUrl: null,
        width: null,
        height: null,
        durationSec: null,
        status: MediaProcessingStatus.PENDING_UPLOAD,
      },
    },
    {
      id: 'item_public_two',
      title: 'Second Ordered Public Piece',
      description: 'Acoustic live video clip.',
      tags: ['acoustic'],
      visibility: ProfileVisibility.PUBLIC,
      sortOrder: 3,
      createdAt: new Date('2026-12-16T00:02:00.000Z'),
      category: { slug: 'music-instruments', name: 'Music & Instruments', isActive: true },
      mediaAsset: {
        resourceType: MediaResourceType.VIDEO,
        secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/public-clip.mp4',
        thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/public-clip.jpg',
        width: 1920,
        height: 1080,
        durationSec: 22.4,
        status: MediaProcessingStatus.READY,
      },
    },
    {
      id: 'item_public_one',
      title: 'First Ordered Public Photo',
      description: 'Vibrant concert shot.',
      tags: ['live', 'vocals'],
      visibility: ProfileVisibility.PUBLIC,
      sortOrder: 1,
      createdAt: new Date('2026-12-16T00:03:00.000Z'),
      category: { slug: 'singing', name: 'Singing', isActive: true },
      mediaAsset: {
        resourceType: MediaResourceType.IMAGE,
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/public-photo.jpg',
        thumbnailUrl: null,
        width: 1200,
        height: 900,
        durationSec: null,
        status: MediaProcessingStatus.READY,
      },
    },
  ];

  const prisma = createMemoryPrisma([record]);
  const service = new PublicProfilesService(prisma);

  const profile = await service.getPublicProfileByUsername('portfolio_creator');
  assert.equal(profile.portfolio.items.length, 2);
  assert.deepEqual(
    profile.portfolio.items.map((item) => item.id),
    ['item_public_one', 'item_public_two'],
  );
  assert.equal(profile.portfolio.items[0].mediaType, 'IMAGE');
  assert.equal(profile.portfolio.items[1].mediaType, 'VIDEO');

  const serialized = JSON.stringify(profile);
  assert.equal(serialized.includes('private-secret.jpg'), false);
  assert.equal(serialized.includes('Private Draft Work'), false);
  assert.equal(serialized.includes('Pending Upload Item'), false);
});

test('PublicProfilesService exposes only PUBLIC achievements and ACTIVE badges cleanly without reviewer/private leaks', async () => {
  const record = createBaseRecord({ username: 'recognition_creator' });
  record.user.achievements = [
    {
      id: 'ach_private_hidden',
      title: 'Private Unpublished Award',
      description: 'Must stay hidden.',
      achievementType: AchievementType.AWARD,
      issuingOrganization: 'Private Org',
      issueDate: new Date('2025-09-01T00:00:00.000Z'),
      achievementUrl: null,
      visibility: ProfileVisibility.PRIVATE,
      verificationStatus: AchievementVerificationStatus.REJECTED,
      verifiedByUserId: 'reviewer_secret_id',
      rejectionReason: 'Secret reviewer rejection reason',
      verifiedAt: null,
      createdAt: new Date('2025-09-02T00:00:00.000Z'),
      supportingMediaAsset: null,
    },
    {
      id: 'ach_public_verified',
      title: 'Verified Vocal Championship',
      description: 'First place national vocals.',
      achievementType: AchievementType.COMPETITION_WINNER,
      issuingOrganization: 'Talent Hunt Arena',
      issueDate: new Date('2025-10-15T00:00:00.000Z'),
      achievementUrl: 'https://example.org/winner',
      visibility: ProfileVisibility.PUBLIC,
      verificationStatus: AchievementVerificationStatus.VERIFIED,
      verifiedByUserId: 'mod_secret_123',
      rejectionReason: null,
      verifiedAt: new Date('2025-10-18T00:00:00.000Z'),
      createdAt: new Date('2025-10-16T00:00:00.000Z'),
      supportingMediaAsset: {
        resourceType: MediaResourceType.IMAGE,
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cert-public.jpg',
        thumbnailUrl:
          'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/cert-public.jpg',
        width: 1200,
        height: 900,
        durationSec: null,
        status: MediaProcessingStatus.READY,
      },
    },
    {
      id: 'ach_public_unverified',
      title: 'Local Open Mic Honor',
      description: null,
      achievementType: AchievementType.OTHER_RECOGNITION,
      issuingOrganization: 'Indie Acoustic Club',
      issueDate: new Date('2025-08-10T00:00:00.000Z'),
      achievementUrl: null,
      visibility: ProfileVisibility.PUBLIC,
      verificationStatus: AchievementVerificationStatus.UNVERIFIED,
      verifiedByUserId: null,
      rejectionReason: null,
      verifiedAt: null,
      createdAt: new Date('2025-08-11T00:00:00.000Z'),
      supportingMediaAsset: null,
    },
  ];
  record.user.earnedBadges = [
    {
      id: 'award_1',
      status: BadgeStatus.ACTIVE,
      awardedAt: new Date('2025-10-18T00:00:00.000Z'),
      badge: {
        slug: 'verified-achievement',
        name: 'Verified Achievement',
        description: 'Had an achievement verified.',
        iconKey: 'shield-check',
        imageUrl: null,
        category: BadgeCategory.VERIFICATION,
        criteriaSummary: 'Official verification approved.',
        isActive: true,
      },
      relatedAchievement: {
        title: 'Private Unpublished Award',
        visibility: ProfileVisibility.PRIVATE,
      },
    },
  ];

  const prisma = createMemoryPrisma([record]);
  const service = new PublicProfilesService(prisma);
  const profile = await service.getPublicProfileByUsername('recognition_creator');

  assert.equal(profile.achievements.items.length, 2);
  assert.equal(profile.achievements.items[0].id, 'ach_public_verified');
  assert.equal(
    profile.achievements.items[0].verificationStatus,
    AchievementVerificationStatus.VERIFIED,
  );
  assert.equal(profile.achievements.items[1].id, 'ach_public_unverified');
  assert.equal(
    profile.achievements.items[1].verificationStatus,
    AchievementVerificationStatus.UNVERIFIED,
  );
  assert.equal(profile.achievements.badges.length, 1);
  assert.equal(profile.achievements.badges[0].slug, 'verified-achievement');
  // Private related achievement title must NEVER leak through badge payload
  assert.equal(profile.achievements.badges[0].relatedAchievementTitle, null);

  const serialized = JSON.stringify(profile);
  assert.equal(serialized.includes('Private Unpublished Award'), false);
  assert.equal(serialized.includes('Secret reviewer rejection reason'), false);
  assert.equal(serialized.includes('mod_secret_123'), false);
  assert.equal(serialized.includes('reviewer_secret_id'), false);
});

test('public profile exposes only ISSUED competition certificates in deterministic order without internal IDs', async () => {
  const issuedNewerRank2 = {
    id: 'cert_secret_id_1',
    status: CertificateStatus.ISSUED,
    verificationCode: 'TH-PUB000000001',
    recipientUserId: 'internal_user_id',
    resultId: 'res_secret_id_1',
    teamId: 'team_secret_id_1',
    issuedById: 'issuer_secret_id_1',
    competitionTitleSnapshot: 'Winter Acoustic Finals',
    competitionSlugSnapshot: 'winter-acoustic-finals',
    participantType: CompetitionRegistrationType.TEAM,
    teamNameSnapshot: 'Echo Collective',
    rankSnapshot: 2,
    awardTitleSnapshot: null,
    issuedAt: new Date('2026-12-27T12:00:00.000Z'),
  };

  const issuedNewerRank1 = {
    id: 'cert_secret_id_2',
    status: CertificateStatus.ISSUED,
    verificationCode: 'TH-PUB000000002',
    recipientUserId: 'internal_user_id',
    resultId: 'res_secret_id_2',
    teamId: null,
    issuedById: 'issuer_secret_id_2',
    competitionTitleSnapshot: 'Winter Acoustic Finals',
    competitionSlugSnapshot: 'winter-acoustic-finals',
    participantType: CompetitionRegistrationType.INDIVIDUAL,
    teamNameSnapshot: null,
    rankSnapshot: 1,
    awardTitleSnapshot: 'Grand Prize',
    issuedAt: new Date('2026-12-27T12:00:00.000Z'),
  };

  const issuedOlder = {
    id: 'cert_secret_id_3',
    status: CertificateStatus.ISSUED,
    verificationCode: 'TH-PUB000000003',
    recipientUserId: 'internal_user_id',
    resultId: 'res_secret_id_3',
    teamId: null,
    issuedById: 'issuer_secret_id_3',
    competitionTitleSnapshot: 'Autumn Open',
    competitionSlugSnapshot: 'autumn-open',
    participantType: CompetitionRegistrationType.INDIVIDUAL,
    teamNameSnapshot: null,
    rankSnapshot: 1,
    awardTitleSnapshot: 'First Place',
    issuedAt: new Date('2026-11-20T12:00:00.000Z'),
  };

  const revokedCert = {
    id: 'cert_secret_id_4',
    status: CertificateStatus.REVOKED,
    verificationCode: 'TH-REV000000004',
    recipientUserId: 'internal_user_id',
    resultId: 'res_secret_id_4',
    teamId: null,
    issuedById: 'issuer_secret_id_4',
    competitionTitleSnapshot: 'Revoked Comp',
    competitionSlugSnapshot: 'revoked-comp',
    participantType: CompetitionRegistrationType.INDIVIDUAL,
    teamNameSnapshot: null,
    rankSnapshot: 1,
    awardTitleSnapshot: 'Revoked Award',
    revokedReason: 'Secret internal revocation reason',
    issuedAt: new Date('2026-12-28T12:00:00.000Z'),
  };

  const publicRecord = createBaseRecord({ username: 'cert_creator' });
  publicRecord.user.receivedCompetitionCerts = [
    issuedOlder,
    revokedCert,
    issuedNewerRank2,
    issuedNewerRank1,
  ];

  const privateRecord = createBaseRecord({
    username: 'private_cert_creator',
    visibility: ProfileVisibility.PRIVATE,
  });
  privateRecord.user.receivedCompetitionCerts = [issuedNewerRank1];

  const prisma = createMemoryPrisma([publicRecord, privateRecord]);
  const service = new PublicProfilesService(prisma);

  const profile = await service.getPublicProfileByUsername('cert_creator');
  assert.deepEqual(prisma.getLastSelect().user.select.receivedCompetitionCerts.where, {
    status: CertificateStatus.ISSUED,
  });
  assert.equal(profile.achievements.certificates?.length, 3);
  assert.deepEqual(
    profile.achievements.certificates?.map((c) => c.verificationCode),
    ['TH-PUB000000002', 'TH-PUB000000001', 'TH-PUB000000003'],
  );
  assert.equal(profile.achievements.certificates?.[0].awardTitle, 'Grand Prize');
  assert.equal(profile.achievements.certificates?.[1].teamName, 'Echo Collective');
  assert.equal(profile.achievements.certificates?.[1].awardTitle, null);

  const serialized = JSON.stringify(profile);
  for (const forbidden of [
    'TH-REV000000004',
    'Revoked Award',
    'Secret internal revocation reason',
    'cert_secret_id_',
    'res_secret_id_',
    'team_secret_id_',
    'issuer_secret_id_',
    'internal_user_id',
  ]) {
    assert.equal(serialized.includes(forbidden), false);
  }

  await assert.rejects(
    () => service.getPublicProfileByUsername('private_cert_creator'),
    NotFoundException,
  );
});
