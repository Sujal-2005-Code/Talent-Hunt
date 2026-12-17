import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  OnboardingProgressState,
  type Prisma,
  ProfileVisibility,
  UserRole,
} from '@prisma/client';
import { AuthRateLimitService } from '../auth/auth-rate-limit.service';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { MAX_FEED_LIMIT } from '../feed/dto/feed-query.dto';
import { decodeTimeIdCursor, encodeTimeIdCursor } from '../feed/feed-post.utils';
import { RESERVED_USERNAMES } from '../onboarding/onboarding-status.utils';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_FOLLOW_LIST_LIMIT, type FollowListQueryDto } from './dto/follow-list-query.dto';

const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

export const PUBLIC_ELIGIBLE_USER_WHERE: Prisma.UserWhereInput = {
  status: AccountStatus.ACTIVE,
  emailVerified: true,
  userRoles: {
    some: {
      role: {
        name: UserRole.TALENT,
      },
    },
  },
  userProfile: {
    is: {
      visibility: ProfileVisibility.PUBLIC,
      commonStatus: OnboardingProgressState.COMPLETED,
      username: { not: null },
    },
  },
  talentProfile: {
    is: {
      onboardingStatus: OnboardingProgressState.COMPLETED,
    },
  },
};

const FOLLOW_LIST_USER_SELECT = {
  userProfile: {
    select: {
      displayName: true,
      username: true,
      avatarUrl: true,
    },
  },
  talentProfile: {
    select: {
      primaryCategory: {
        select: {
          slug: true,
          name: true,
          isActive: true,
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

type FollowListUserRow = Prisma.UserGetPayload<{
  select: typeof FOLLOW_LIST_USER_SELECT;
}>;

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

@Injectable()
export class FollowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimitService: AuthRateLimitService,
  ) {}

  normalizeUsername(rawUsername: string): string {
    return rawUsername.trim().toLowerCase();
  }

  async followCreator(
    authUser: SessionAuthenticatedUser,
    rawUsername: string,
    clientIp?: string,
  ): Promise<FollowMutationResponse> {
    this.rateLimitService.enforceUserActionLimit('follow_action', authUser.id, 30, 60, clientIp);
    const targetUserId = await this.resolveEligiblePublicCreatorId(rawUsername);

    if (targetUserId === authUser.id) {
      throw new BadRequestException('You cannot follow yourself.');
    }

    await this.prisma.follow.createMany({
      data: [{ followerId: authUser.id, followingId: targetUserId }],
      skipDuplicates: true,
    });

    const followerCount = await this.countEligibleFollowers(targetUserId);
    return {
      following: true,
      followerCount,
    };
  }

  async unfollowCreator(
    authUser: SessionAuthenticatedUser,
    rawUsername: string,
    clientIp?: string,
  ): Promise<FollowMutationResponse> {
    this.rateLimitService.enforceUserActionLimit('follow_action', authUser.id, 30, 60, clientIp);
    const targetUserId = await this.resolveTargetUserIdForUnfollow(rawUsername);

    if (targetUserId === authUser.id) {
      throw new BadRequestException('You cannot unfollow yourself.');
    }

    await this.prisma.follow.deleteMany({
      where: {
        followerId: authUser.id,
        followingId: targetUserId,
      },
    });

    const followerCount = await this.countEligibleFollowers(targetUserId);
    return {
      following: false,
      followerCount,
    };
  }

  async getFollowStatus(
    rawUsername: string,
    viewerUserId?: string | null,
  ): Promise<FollowStatusResponse> {
    const targetUserId = await this.resolveEligiblePublicCreatorId(rawUsername);
    const isOwnProfile = Boolean(viewerUserId && viewerUserId === targetUserId);

    const [followerCount, followingCount, followRecord] = await Promise.all([
      this.countEligibleFollowers(targetUserId),
      this.countEligibleFollowing(targetUserId),
      viewerUserId && !isOwnProfile
        ? this.prisma.follow.findUnique({
            where: {
              followerId_followingId: {
                followerId: viewerUserId,
                followingId: targetUserId,
              },
            },
            select: { followerId: true },
          })
        : Promise.resolve(null),
    ]);

    return {
      followerCount,
      followingCount,
      viewerIsFollowing: Boolean(followRecord),
      isOwnProfile,
    };
  }

  async getFollowers(
    rawUsername: string,
    query: FollowListQueryDto,
  ): Promise<PublicFollowListResponse> {
    const targetUserId = await this.resolveEligiblePublicCreatorId(rawUsername);
    const limit = Math.min(Math.max(query.limit ?? DEFAULT_FOLLOW_LIST_LIMIT, 1), MAX_FEED_LIMIT);
    const decodedCursor = query.cursor
      ? decodeTimeIdCursor(query.cursor, 'Invalid followers cursor.')
      : null;

    const andConditions: Prisma.FollowWhereInput[] = [
      { followingId: targetUserId },
      { follower: { is: PUBLIC_ELIGIBLE_USER_WHERE } },
    ];

    if (decodedCursor) {
      andConditions.push({
        OR: [
          { createdAt: { lt: decodedCursor.createdAt } },
          {
            AND: [{ createdAt: decodedCursor.createdAt }, { followerId: { lt: decodedCursor.id } }],
          },
        ],
      });
    }

    const rows = await this.prisma.follow.findMany({
      where: { AND: andConditions },
      orderBy: [{ createdAt: 'desc' }, { followerId: 'desc' }],
      take: limit + 1,
      select: {
        followerId: true,
        createdAt: true,
        follower: {
          select: FOLLOW_LIST_USER_SELECT,
        },
      },
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const lastRow = pageRows[pageRows.length - 1];

    return {
      users: pageRows.map((row) => this.toPublicFollowUser(row.follower, row.createdAt)),
      nextCursor:
        hasMore && lastRow ? encodeTimeIdCursor(lastRow.createdAt, lastRow.followerId) : null,
      hasMore,
    };
  }

  async getFollowing(
    rawUsername: string,
    query: FollowListQueryDto,
  ): Promise<PublicFollowListResponse> {
    const targetUserId = await this.resolveEligiblePublicCreatorId(rawUsername);
    const limit = Math.min(Math.max(query.limit ?? DEFAULT_FOLLOW_LIST_LIMIT, 1), MAX_FEED_LIMIT);
    const decodedCursor = query.cursor
      ? decodeTimeIdCursor(query.cursor, 'Invalid following cursor.')
      : null;

    const andConditions: Prisma.FollowWhereInput[] = [
      { followerId: targetUserId },
      { following: { is: PUBLIC_ELIGIBLE_USER_WHERE } },
    ];

    if (decodedCursor) {
      andConditions.push({
        OR: [
          { createdAt: { lt: decodedCursor.createdAt } },
          {
            AND: [
              { createdAt: decodedCursor.createdAt },
              { followingId: { lt: decodedCursor.id } },
            ],
          },
        ],
      });
    }

    const rows = await this.prisma.follow.findMany({
      where: { AND: andConditions },
      orderBy: [{ createdAt: 'desc' }, { followingId: 'desc' }],
      take: limit + 1,
      select: {
        followingId: true,
        createdAt: true,
        following: {
          select: FOLLOW_LIST_USER_SELECT,
        },
      },
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const lastRow = pageRows[pageRows.length - 1];

    return {
      users: pageRows.map((row) => this.toPublicFollowUser(row.following, row.createdAt)),
      nextCursor:
        hasMore && lastRow ? encodeTimeIdCursor(lastRow.createdAt, lastRow.followingId) : null,
      hasMore,
    };
  }

  private async resolveEligiblePublicCreatorId(rawUsername: string): Promise<string> {
    const username = this.normalizeUsername(rawUsername);
    if (!USERNAME_REGEX.test(username) || RESERVED_USERNAMES.has(username)) {
      throw new NotFoundException('Public creator profile not found.');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        AND: [{ userProfile: { is: { username } } }, PUBLIC_ELIGIBLE_USER_WHERE],
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('Public creator profile not found.');
    }

    return user.id;
  }

  private async resolveTargetUserIdForUnfollow(rawUsername: string): Promise<string> {
    const username = this.normalizeUsername(rawUsername);
    if (!USERNAME_REGEX.test(username) || RESERVED_USERNAMES.has(username)) {
      throw new NotFoundException('Creator not found.');
    }

    const profile = await this.prisma.userProfile.findUnique({
      where: { username },
      select: { userId: true },
    });

    if (!profile) {
      throw new NotFoundException('Creator not found.');
    }

    return profile.userId;
  }

  private countEligibleFollowers(targetUserId: string): Promise<number> {
    return this.prisma.follow.count({
      where: {
        AND: [{ followingId: targetUserId }, { follower: { is: PUBLIC_ELIGIBLE_USER_WHERE } }],
      },
    });
  }

  private countEligibleFollowing(targetUserId: string): Promise<number> {
    return this.prisma.follow.count({
      where: {
        AND: [{ followerId: targetUserId }, { following: { is: PUBLIC_ELIGIBLE_USER_WHERE } }],
      },
    });
  }

  private toPublicFollowUser(user: FollowListUserRow, followedAt: Date): PublicFollowListUser {
    const primaryCategory = user.talentProfile?.primaryCategory;

    return {
      displayName: user.userProfile?.displayName ?? 'Talent Creator',
      username: user.userProfile?.username ?? '',
      avatarUrl: user.userProfile?.avatarUrl ?? null,
      primaryCategory:
        primaryCategory && primaryCategory.isActive
          ? {
              slug: primaryCategory.slug,
              name: primaryCategory.name,
            }
          : null,
      followedAt: followedAt.toISOString(),
    };
  }
}
