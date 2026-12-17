import { BadRequestException } from '@nestjs/common';
import {
  AccountStatus,
  MediaCategory,
  MediaProcessingStatus,
  OnboardingProgressState,
  ProfileVisibility,
  UserRole,
  type Prisma,
} from '@prisma/client';

export interface PublicFeedMediaItem {
  id: string;
  resourceType: 'IMAGE' | 'VIDEO';
  category: MediaCategory;
  mediaUrl: string;
  thumbnailUrl: string | null;
  mimeType: string;
  format: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface PublicFeedCreator {
  displayName: string;
  username: string;
  avatarUrl: string | null;
  primaryCategory: {
    slug: string;
    name: string;
  } | null;
}

export interface PublicFeedPost {
  id: string;
  caption: string;
  category: {
    slug: string;
    name: string;
  } | null;
  media: PublicFeedMediaItem[];
  likeCount: number;
  commentCount: number;
  viewerHasLiked: boolean;
  viewerHasBookmarked: boolean;
  createdAt: string;
  creator: PublicFeedCreator;
}

export interface PublicFeedResponse {
  posts: PublicFeedPost[];
  nextCursor: string | null;
  hasMore: boolean;
}

export const PUBLIC_ELIGIBLE_POST_WHERE: Prisma.PostWhereInput = {
  deletedAt: null,
  visibility: ProfileVisibility.PUBLIC,
  author: {
    is: {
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
    },
  },
  mediaAttachments: {
    some: {
      mediaAsset: {
        status: MediaProcessingStatus.READY,
        secureUrl: { not: null },
      },
    },
  },
};

export const PUBLIC_FEED_POST_SELECT = {
  id: true,
  caption: true,
  likeCount: true,
  commentCount: true,
  createdAt: true,
  category: {
    select: {
      slug: true,
      name: true,
      isActive: true,
    },
  },
  author: {
    select: {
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
    },
  },
  mediaAttachments: {
    where: {
      mediaAsset: {
        status: MediaProcessingStatus.READY,
        secureUrl: { not: null },
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      mediaAsset: {
        select: {
          resourceType: true,
          category: true,
          secureUrl: true,
          thumbnailUrl: true,
          mimeType: true,
          format: true,
          width: true,
          height: true,
          durationSec: true,
        },
      },
    },
  },
} satisfies Prisma.PostSelect;

export type PublicFeedPostRow = Prisma.PostGetPayload<{
  select: typeof PUBLIC_FEED_POST_SELECT;
}>;

export function toPublicFeedPost(
  row: PublicFeedPostRow,
  viewerState?: { likedPostIds: ReadonlySet<string>; bookmarkedPostIds: ReadonlySet<string> },
): PublicFeedPost {
  const profile = row.author.userProfile;
  const primaryCategory = row.author.talentProfile?.primaryCategory;

  return {
    id: row.id,
    caption: row.caption,
    category:
      row.category && row.category.isActive
        ? {
            slug: row.category.slug,
            name: row.category.name,
          }
        : null,
    media: row.mediaAttachments
      .filter((attachment) => Boolean(attachment.mediaAsset.secureUrl))
      .map((attachment) => ({
        id: attachment.id,
        resourceType: attachment.mediaAsset.resourceType,
        category: attachment.mediaAsset.category,
        mediaUrl: attachment.mediaAsset.secureUrl as string,
        thumbnailUrl: attachment.mediaAsset.thumbnailUrl ?? null,
        mimeType: attachment.mediaAsset.mimeType,
        format: attachment.mediaAsset.format ?? null,
        width: attachment.mediaAsset.width ?? null,
        height: attachment.mediaAsset.height ?? null,
        durationSec: attachment.mediaAsset.durationSec ?? null,
      })),
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    viewerHasLiked: viewerState ? viewerState.likedPostIds.has(row.id) : false,
    viewerHasBookmarked: viewerState ? viewerState.bookmarkedPostIds.has(row.id) : false,
    createdAt: row.createdAt.toISOString(),
    creator: {
      displayName: profile?.displayName ?? 'Talent Creator',
      username: profile?.username ?? '',
      avatarUrl: profile?.avatarUrl ?? null,
      primaryCategory:
        primaryCategory && primaryCategory.isActive
          ? {
              slug: primaryCategory.slug,
              name: primaryCategory.name,
            }
          : null,
    },
  };
}

export function encodeTimeIdCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: createdAt.toISOString(),
      id,
    }),
    'utf8',
  ).toString('base64url');
}

export function decodeTimeIdCursor(
  rawCursor: string,
  errorMessage = 'Invalid cursor.',
): {
  createdAt: Date;
  id: string;
} {
  try {
    const parsed = JSON.parse(
      Buffer.from(rawCursor.trim(), 'base64url').toString('utf8'),
    ) as Partial<{ createdAt: string; id: string }>;

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string' ||
      parsed.id.trim().length === 0
    ) {
      throw new BadRequestException(errorMessage);
    }

    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
      throw new BadRequestException(errorMessage);
    }

    return {
      createdAt,
      id: parsed.id.trim(),
    };
  } catch {
    throw new BadRequestException(errorMessage);
  }
}
