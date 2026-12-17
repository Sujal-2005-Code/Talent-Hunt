import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountStatus,
  OnboardingProgressState,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { AuthRateLimitService } from '../dist/auth/auth-rate-limit.service.js';
import { SessionAuthGuard } from '../dist/auth/session-auth.guard.js';
import { FollowsController } from '../dist/follows/follows.controller.js';
import { FollowsService } from '../dist/follows/follows.service.js';
import { resolvePermissionsForRoles } from '../dist/rbac/rbac.catalog.js';
import { RbacGuard } from '../dist/rbac/rbac.guard.js';
import { RbacService } from '../dist/rbac/rbac.service.js';

function createFollowsMemoryHarness() {
  const cat = { slug: 'singing', name: 'Singing', isActive: true };
  const users = new Map([
    [
      'u_aria',
      {
        id: 'u_aria',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        userProfile: {
          displayName: 'Aria Vocal',
          username: 'ariavocal',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: cat,
        },
      },
    ],
    [
      'u_kai',
      {
        id: 'u_kai',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        userProfile: {
          displayName: 'Kai Motion',
          username: 'kaimotion',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: cat,
        },
      },
    ],
    [
      'u_hidden',
      {
        id: 'u_hidden',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.TALENT],
        userProfile: {
          displayName: 'Hidden Talent',
          username: 'hiddentalent',
          avatarUrl: null,
          visibility: ProfileVisibility.PRIVATE,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: {
          onboardingStatus: OnboardingProgressState.COMPLETED,
          primaryCategory: cat,
        },
      },
    ],
    [
      'u_recruiter',
      {
        id: 'u_recruiter',
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        roles: [UserRole.RECRUITER],
        userProfile: {
          displayName: 'Rhea Scout',
          username: 'rheascout',
          avatarUrl: null,
          visibility: ProfileVisibility.PUBLIC,
          commonStatus: OnboardingProgressState.COMPLETED,
        },
        talentProfile: null,
      },
    ],
  ]);

  const follows = new Map(); // `${followerId}:${followingId}`
  let seq = 1;

  const isPublicEligible = (user) =>
    Boolean(user) &&
    user.status === AccountStatus.ACTIVE &&
    user.emailVerified &&
    user.roles.includes(UserRole.TALENT) &&
    user.userProfile?.visibility === ProfileVisibility.PUBLIC &&
    user.userProfile?.commonStatus === OnboardingProgressState.COMPLETED &&
    Boolean(user.userProfile?.username) &&
    user.talentProfile?.onboardingStatus === OnboardingProgressState.COMPLETED;

  const prisma = {
    user: {
      findFirst: async ({ where }) => {
        const uname = where.AND.find((c) => c.userProfile?.is?.username)?.userProfile.is.username;
        const match = Array.from(users.values()).find(
          (u) => u.userProfile?.username === uname && isPublicEligible(u),
        );
        return match ? { id: match.id } : null;
      },
    },
    userProfile: {
      findUnique: async ({ where }) => {
        const match = Array.from(users.values()).find(
          (u) => u.userProfile?.username === where.username,
        );
        return match ? { userId: match.id } : null;
      },
    },
    follow: {
      createMany: async ({ data }) => {
        let count = 0;
        for (const row of data) {
          const key = `${row.followerId}:${row.followingId}`;
          if (!follows.has(key)) {
            follows.set(key, {
              ...row,
              createdAt: new Date(Date.UTC(2026, 11, 17, 7, 0, seq++)),
            });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        const key = `${where.followerId}:${where.followingId}`;
        const existed = follows.delete(key);
        return { count: existed ? 1 : 0 };
      },
      findUnique: async ({ where }) => {
        const key = `${where.followerId_followingId.followerId}:${where.followerId_followingId.followingId}`;
        return follows.has(key) ? { followerId: where.followerId_followingId.followerId } : null;
      },
      count: async ({ where }) => {
        const andList = where.AND;
        const followingCond = andList.find((c) => typeof c.followingId === 'string');
        const followerCond = andList.find((c) => typeof c.followerId === 'string');
        return Array.from(follows.values()).filter((f) => {
          if (followingCond) {
            return (
              f.followingId === followingCond.followingId &&
              isPublicEligible(users.get(f.followerId))
            );
          }
          if (followerCond) {
            return (
              f.followerId === followerCond.followerId && isPublicEligible(users.get(f.followingId))
            );
          }
          return false;
        }).length;
      },
      findMany: async ({ where, take }) => {
        const andList = where.AND;
        const followingCond = andList.find((c) => typeof c.followingId === 'string');
        const followerCond = andList.find((c) => typeof c.followerId === 'string');
        const orCond = andList.find((c) => c.OR);

        let list = Array.from(follows.values()).filter((f) => {
          if (followingCond) {
            if (f.followingId !== followingCond.followingId) return false;
            if (!isPublicEligible(users.get(f.followerId))) return false;
            if (orCond) {
              const ltDate = orCond.OR[0].createdAt.lt;
              const eqDate = orCond.OR[1].AND[0].createdAt;
              const ltId = orCond.OR[1].AND[1].followerId.lt;
              if (!(
                f.createdAt < ltDate ||
                (f.createdAt.getTime() === eqDate.getTime() && f.followerId < ltId)
              )) {
                return false;
              }
            }
            return true;
          }
          if (followerCond) {
            if (f.followerId !== followerCond.followerId) return false;
            if (!isPublicEligible(users.get(f.followingId))) return false;
            if (orCond) {
              const ltDate = orCond.OR[0].createdAt.lt;
              const eqDate = orCond.OR[1].AND[0].createdAt;
              const ltId = orCond.OR[1].AND[1].followingId.lt;
              if (!(
                f.createdAt < ltDate ||
                (f.createdAt.getTime() === eqDate.getTime() && f.followingId < ltId)
              )) {
                return false;
              }
            }
            return true;
          }
          return false;
        });

        list.sort((a, b) => {
          const t = b.createdAt.getTime() - a.createdAt.getTime();
          if (t !== 0) return t;
          const idA = followingCond ? a.followerId : a.followingId;
          const idB = followingCond ? b.followerId : b.followingId;
          return idB.localeCompare(idA);
        });

        return list.slice(0, take).map((f) => ({
          followerId: f.followerId,
          followingId: f.followingId,
          createdAt: f.createdAt,
          follower: users.get(f.followerId),
          following: users.get(f.followingId),
        }));
      },
    },
  };

  const rateLimitService = new AuthRateLimitService({ get: () => 5 });
  const service = new FollowsService(prisma, rateLimitService);
  const sessionService = {
    getCookieConfig: () => ({ cookieName: 'th_session' }),
    validateSession: async (token) => {
      if (token === 'throw_err') throw new Error('Expired');
      if (token === 'kai_tok') return { id: 'u_kai' };
      return null;
    },
  };
  const controller = new FollowsController(service, sessionService);
  return { users, controller };
}

test('Follows RBAC enforces 401 guest and 403 missing content:engage', async () => {
  const sessionGuard = new SessionAuthGuard({
    getCookieConfig: () => ({ cookieName: 'th_session' }),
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
    (err) => err instanceof UnauthorizedException,
  );

  const rbacGuard = new RbacGuard(new Reflector(), new RbacService());
  assert.throws(
    () =>
      rbacGuard.canActivate({
        getHandler: () => FollowsController.prototype.followCreator,
        getClass: () => FollowsController,
        switchToHttp: () => ({
          getRequest: () => ({
            authUser: { id: 'u1', roles: [UserRole.TALENT], permissions: ['profile:read_self'] },
          }),
        }),
      }),
    (err) => err instanceof ForbiddenException,
  );
});

test('FollowsController enforces self-follow 400, private/non-TALENT 404, idempotency, consistent counts/lists, and unfollow-after-private', async () => {
  const { users, controller } = createFollowsMemoryHarness();
  const aria = users.get('u_aria');
  const kai = users.get('u_kai');
  const hidden = users.get('u_hidden');

  // Self-follow rejected
  await assert.rejects(
    () => controller.followCreator(aria, 'ariavocal'),
    (err) => err instanceof BadRequestException,
  );

  // Private & non-TALENT targets rejected with 404
  await assert.rejects(
    () => controller.followCreator(kai, 'hiddentalent'),
    (err) => err instanceof NotFoundException,
  );
  await assert.rejects(
    () => controller.followCreator(kai, 'rheascout'),
    (err) => err instanceof NotFoundException,
  );

  // Idempotent follow
  const f1 = await controller.followCreator(kai, 'AriaVocal');
  const f2 = await controller.followCreator(kai, 'ariavocal');
  assert.deepEqual(f1.data, { following: true, followerCount: 1 });
  assert.deepEqual(f2.data, { following: true, followerCount: 1 });

  // Hidden user following aria does NOT inflate public followerCount or appear in public followers list
  await controller.followCreator(hidden, 'ariavocal');
  const statusRes = await controller.getFollowStatus('ariavocal', {
    headers: { cookie: 'th_session=kai_tok' },
  });
  assert.deepEqual(statusRes.data, {
    followerCount: 1,
    followingCount: 0,
    viewerIsFollowing: true,
    isOwnProfile: false,
  });

  // Invalid session cookie does not break follow-status
  const expiredStatus = await controller.getFollowStatus('ariavocal', {
    headers: { cookie: 'th_session=throw_err' },
  });
  assert.equal(expiredStatus.data.viewerIsFollowing, false);
  assert.equal(expiredStatus.data.followerCount, 1);

  // Followers list excludes hidden user and exposes no internal IDs
  const followersList = await controller.getFollowers('ariavocal', {});
  assert.deepEqual(
    followersList.data.users.map((u) => u.username),
    ['kaimotion'],
  );
  assert.equal(JSON.stringify(followersList).includes('u_kai'), false);

  // Malformed cursor returns 400
  await assert.rejects(
    () => controller.getFollowers('ariavocal', { cursor: 'bad' }),
    (err) => err instanceof BadRequestException,
  );

  // If aria switches to PRIVATE, kai can still unfollow aria
  aria.userProfile.visibility = ProfileVisibility.PRIVATE;
  const unfollowAfterPriv = await controller.unfollowCreator(kai, 'ariavocal');
  assert.deepEqual(unfollowAfterPriv.data, { following: false, followerCount: 0 });
});

test('FollowsService enforces per-user rate limit (429)', async () => {
  const { users, controller } = createFollowsMemoryHarness();
  const kai = users.get('u_kai');

  for (let i = 0; i < 30; i++) {
    await controller.followCreator(kai, 'ariavocal');
  }

  await assert.rejects(
    () => controller.followCreator(kai, 'ariavocal'),
    (err) => err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
  );
});
