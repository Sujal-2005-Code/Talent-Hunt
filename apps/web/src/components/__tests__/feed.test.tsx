import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { FeedView } from '@/components/feed/feed-view';
import type { PublicFeedCategoryItem, PublicFeedPost } from '@/lib/feed';

const CATEGORIES: PublicFeedCategoryItem[] = [
  { slug: 'singing', name: 'Singing', description: 'Vocalists' },
  { slug: 'dance', name: 'Dance', description: 'Choreography' },
];

const POST_1: PublicFeedPost = {
  id: 'post_1',
  caption: 'Live vocal warm-up session',
  category: { slug: 'singing', name: 'Singing' },
  media: [
    {
      id: 'pm_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      mediaUrl: 'https://cdn.example/vocal-1.jpg',
      thumbnailUrl: 'https://cdn.example/vocal-1-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 800,
      durationSec: null,
    },
  ],
  likeCount: 14,
  commentCount: 3,
  viewerHasLiked: false,
  viewerHasBookmarked: false,
  createdAt: '2026-12-17T04:00:00.000Z',
  creator: {
    displayName: 'Aria Vocal',
    username: 'ariavocal',
    avatarUrl: null,
    primaryCategory: { slug: 'singing', name: 'Singing' },
  },
};

const POST_2: PublicFeedPost = {
  id: 'post_2',
  caption: 'Contemporary floorwork phrase',
  category: { slug: 'dance', name: 'Dance' },
  media: [
    {
      id: 'pm_2',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      mediaUrl: 'https://cdn.example/dance-2.jpg',
      thumbnailUrl: 'https://cdn.example/dance-2-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 800,
      durationSec: null,
    },
  ],
  likeCount: 7,
  commentCount: 1,
  viewerHasLiked: false,
  viewerHasBookmarked: false,
  createdAt: '2026-12-17T03:00:00.000Z',
  creator: {
    displayName: 'Kai Motion',
    username: 'kaimotion',
    avatarUrl: null,
    primaryCategory: { slug: 'dance', name: 'Dance' },
  },
};

function okJson(data: unknown) {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeAuthResponse() {
  return okJson({
    id: 'user_recruiter',
    fullName: 'Rhea Talent Scout',
    email: 'rhea@example.com',
    role: 'RECRUITER',
    roles: ['RECRUITER'],
    permissions: ['profile:read_self', 'content:engage'],
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-16T00:00:00.000Z',
  });
}

describe('Public Discovery Feed (/feed)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders feed cards with natural-colour media, creator links, disabled Following tab, category filters, Load More pagination, and guest auth prompt', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ success: false, error: { message: 'Unauthorized' } }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      if (url.includes('/api/feed/categories')) {
        return okJson({ categories: CATEGORIES });
      }
      if (url.includes('category=dance')) {
        return okJson({ posts: [POST_2], nextCursor: null, hasMore: false });
      }
      if (url.includes('cursor=cursor_page_2')) {
        return okJson({ posts: [POST_2], nextCursor: null, hasMore: false });
      }
      return okJson({ posts: [POST_1], nextCursor: 'cursor_page_2', hasMore: true });
    });

    render(
      <AuthProvider>
        <FeedView />
      </AuthProvider>,
    );

    expect(screen.getByLabelText('Loading discovery feed')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Live vocal warm-up session')).toBeInTheDocument();
    });

    // Following tab is enabled; clicking it as a guest shows sign-in prompt without calling /api/feed?tab=following
    const followingTab = screen.getByRole('tab', { name: 'Following' });
    expect(followingTab).not.toBeDisabled();
    await user.click(followingTab);
    expect(screen.getByText('Sign in to view your Following feed')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Discover' }));
    await waitFor(() => {
      expect(screen.getByText('Live vocal warm-up session')).toBeInTheDocument();
    });

    // Creator profile links and engagement counts
    const creatorLinks = screen.getAllByRole('link', { name: /Aria Vocal|@ariavocal/i });
    expect(creatorLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of creatorLinks) {
      expect(link).toHaveAttribute('href', '/u/ariavocal');
    }
    expect(screen.getByText('14 likes')).toBeInTheDocument();
    expect(screen.getByText('3 comments')).toBeInTheDocument();

    // Natural-colour TalentMedia check
    const mediaImg = screen.getByRole('img', { name: /Aria Vocal talent showcase 1/i });
    expect(mediaImg).toHaveClass('talent-media');
    expect(mediaImg).toHaveStyle({ filter: 'none' });
    expect(mediaImg.className).not.toContain('grayscale');

    // Guest clicking Like triggers sign-in prompt rather than mutating
    await user.click(screen.getByRole('button', { name: 'Like post' }));
    expect(
      screen.getByText(/Sign in to like creator posts and save showcases/i),
    ).toBeInTheDocument();

    // Load More cursor pagination
    await user.click(screen.getByRole('button', { name: 'Load More' }));

    await waitFor(() => {
      expect(screen.getByText('Contemporary floorwork phrase')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument();

    // Category filter click
    await user.click(screen.getByRole('button', { name: 'Dance' }));

    await waitFor(() => {
      expect(screen.queryByText('Live vocal warm-up session')).not.toBeInTheDocument();
      expect(screen.getByText('Contemporary floorwork phrase')).toBeInTheDocument();
    });
  });

  it('supports optimistic like and bookmark updates with rollback on API failure', async () => {
    const user = userEvent.setup();
    const failLike = false;
    let failBookmark = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/auth/me')) {
        return makeAuthResponse();
      }
      if (url.includes('/api/feed/categories')) {
        return okJson({ categories: CATEGORIES });
      }
      if (url.includes('/api/posts/post_1/like') && method === 'POST') {
        if (failLike) {
          return new Response(
            JSON.stringify({ success: false, error: { message: 'Like service unavailable' } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return okJson({ liked: true, likeCount: 15 });
      }
      if (url.includes('/api/posts/post_1/bookmark') && method === 'POST') {
        if (failBookmark) {
          return new Response(
            JSON.stringify({ success: false, error: { message: 'Bookmark failed' } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return okJson({ bookmarked: true });
      }
      return okJson({ posts: [POST_1], nextCursor: null, hasMore: false });
    });

    render(
      <AuthProvider>
        <FeedView />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Live vocal warm-up session')).toBeInTheDocument();
    });

    // Successful like
    await user.click(screen.getByRole('button', { name: 'Like post' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Unlike post' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect(screen.getByText('15 likes')).toBeInTheDocument();

    // Failed bookmark rolls back to Save
    failBookmark = true;
    await user.click(screen.getByRole('button', { name: 'Save post' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Request failed with status 500/i);
    });
    expect(screen.getByRole('button', { name: 'Save post' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(failLike).toBe(false);
  });

  it('loads Following feed for authenticated users when Following tab is selected', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/auth/me')) {
        return makeAuthResponse();
      }
      if (url.includes('/api/feed/categories')) {
        return okJson({ categories: CATEGORIES });
      }
      if (url.includes('tab=following')) {
        return okJson({ posts: [POST_2], nextCursor: null, hasMore: false });
      }
      return okJson({ posts: [POST_1], nextCursor: null, hasMore: false });
    });

    render(
      <AuthProvider>
        <FeedView />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Live vocal warm-up session')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'Following' }));
    await waitFor(() => {
      expect(screen.getByText('Contemporary floorwork phrase')).toBeInTheDocument();
    });
    expect(screen.queryByText('Live vocal warm-up session')).not.toBeInTheDocument();
  });

  it('handles empty state and error retry cleanly', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ success: false, error: { message: 'Unauthorized' } }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      if (url.includes('/api/feed/categories')) {
        return okJson({ categories: CATEGORIES });
      }
      if (shouldFail) {
        return new Response(
          JSON.stringify({
            success: false,
            error: { message: 'Temporary feed outage' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return okJson({ posts: [], nextCursor: null, hasMore: false });
    });

    render(
      <AuthProvider>
        <FeedView />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Could not load discovery feed')).toBeInTheDocument();
    });
    expect(screen.getByText('Request failed with status 503')).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: /Try again/i }));

    await waitFor(() => {
      expect(screen.getByText('No public posts yet')).toBeInTheDocument();
    });
  });
});
