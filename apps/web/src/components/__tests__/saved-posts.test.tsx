import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SavedPostsPage from '@/app/saved/page';
import { AuthProvider } from '@/components/auth/auth-provider';
import type { PublicFeedPost } from '@/lib/feed';

const SAVED_POST_1: PublicFeedPost = {
  id: 'saved_1',
  caption: 'Saved classical flute solo',
  category: { slug: 'music', name: 'Music' },
  media: [
    {
      id: 'pm_s1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      mediaUrl: 'https://cdn.example/flute-1.jpg',
      thumbnailUrl: null,
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 800,
      durationSec: null,
    },
  ],
  likeCount: 9,
  commentCount: 2,
  viewerHasLiked: true,
  viewerHasBookmarked: true,
  createdAt: '2026-12-17T04:00:00.000Z',
  creator: {
    displayName: 'Meera Winds',
    username: 'meerawinds',
    avatarUrl: null,
    primaryCategory: { slug: 'music', name: 'Music' },
  },
};

const SAVED_POST_2: PublicFeedPost = {
  id: 'saved_2',
  caption: 'Saved contemporary oil study',
  category: { slug: 'art', name: 'Art' },
  media: [
    {
      id: 'pm_s2',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_ARTWORK',
      mediaUrl: 'https://cdn.example/oil-2.jpg',
      thumbnailUrl: null,
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 900,
      durationSec: null,
    },
  ],
  likeCount: 4,
  commentCount: 0,
  viewerHasLiked: false,
  viewerHasBookmarked: true,
  createdAt: '2026-12-17T03:00:00.000Z',
  creator: {
    displayName: 'Dev Canvas',
    username: 'devcanvas',
    avatarUrl: null,
    primaryCategory: { slug: 'art', name: 'Art' },
  },
};

function okJson(data: unknown) {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeAuthResponse(permissions = ['profile:read_self', 'content:engage']) {
  return okJson({
    id: 'user_judge',
    fullName: 'Judge Reviewer',
    email: 'judge@example.com',
    role: 'JUDGE',
    roles: ['JUDGE'],
    permissions,
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-16T00:00:00.000Z',
  });
}

describe('Saved Posts Page (/saved)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthenticated visitors through RoleGuard', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: { message: 'Unauthorized' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <SavedPostsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Authentication required/i)).toBeInTheDocument();
    });
  });

  it('renders saved posts with natural-colour media, Load More pagination, and optimistic unbookmark with rollback on failure', async () => {
    const user = userEvent.setup();
    let failUnbookmark = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/auth/me')) {
        return makeAuthResponse();
      }
      if (url.includes('/api/saved') && url.includes('cursor=saved_cursor_2')) {
        return okJson({ posts: [SAVED_POST_2], nextCursor: null, hasMore: false });
      }
      if (url.includes('/api/saved')) {
        return okJson({ posts: [SAVED_POST_1], nextCursor: 'saved_cursor_2', hasMore: true });
      }
      if (url.includes('/api/posts/saved_1/bookmark') && method === 'DELETE') {
        if (failUnbookmark) {
          return new Response(
            JSON.stringify({ success: false, error: { message: 'Unbookmark failed' } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return okJson({ bookmarked: false });
      }
      return okJson({});
    });

    render(
      <AuthProvider>
        <SavedPostsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Saved classical flute solo')).toBeInTheDocument();
    });

    const mediaImg = screen.getByRole('img', { name: /Meera Winds talent showcase 1/i });
    expect(mediaImg).toHaveClass('talent-media');
    expect(mediaImg).toHaveStyle({ filter: 'none' });

    // Load more saved posts
    await user.click(screen.getByRole('button', { name: 'Load More' }));
    await waitFor(() => {
      expect(screen.getByText('Saved contemporary oil study')).toBeInTheDocument();
    });

    // Unbookmark failure rolls back post into list
    const removeButtons = screen.getAllByRole('button', { name: 'Remove bookmark' });
    await user.click(removeButtons[0]!);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Request failed with status 500/i);
    });
    expect(screen.getByText('Saved classical flute solo')).toBeInTheDocument();

    // Unbookmark success removes post from list
    failUnbookmark = false;
    await user.click(screen.getAllByRole('button', { name: 'Remove bookmark' })[0]!);
    await waitFor(() => {
      expect(screen.queryByText('Saved classical flute solo')).not.toBeInTheDocument();
    });
  });

  it('displays empty state when user has no saved posts', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/auth/me')) {
        return makeAuthResponse();
      }
      return okJson({ posts: [], nextCursor: null, hasMore: false });
    });

    render(
      <AuthProvider>
        <SavedPostsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('No saved posts yet')).toBeInTheDocument();
    });
  });
});
