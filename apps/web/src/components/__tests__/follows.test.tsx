import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { FollowProfileSection } from '@/components/profiles/follow-profile-section';

function okJson(data: unknown) {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('FollowProfileSection (/u/[username])', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows guest login prompt on Follow click and opens paginated Followers dialog', async () => {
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
      if (url.includes('/follow-status')) {
        return okJson({
          followerCount: 2,
          followingCount: 1,
          viewerIsFollowing: false,
          isOwnProfile: false,
        });
      }
      if (url.includes('/followers') && url.includes('cursor=page_2')) {
        return okJson({
          users: [
            {
              displayName: 'Meera Winds',
              username: 'meerawinds',
              avatarUrl: null,
              primaryCategory: { slug: 'music', name: 'Music' },
              followedAt: '2026-12-17T03:00:00.000Z',
            },
          ],
          nextCursor: null,
          hasMore: false,
        });
      }
      if (url.includes('/followers')) {
        return okJson({
          users: [
            {
              displayName: 'Kai Motion',
              username: 'kaimotion',
              avatarUrl: null,
              primaryCategory: { slug: 'dance', name: 'Dance' },
              followedAt: '2026-12-17T04:00:00.000Z',
            },
          ],
          nextCursor: 'page_2',
          hasMore: true,
        });
      }
      return okJson({});
    });

    render(
      <AuthProvider>
        <FollowProfileSection username="ariavocal" />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Follow' }));
    expect(screen.getByText(/Sign in to follow creators/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /2\s*followers/i }));
    await waitFor(() => {
      expect(screen.getByText('Kai Motion')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Load More' }));
    await waitFor(() => {
      expect(screen.getByText('Meera Winds')).toBeInTheDocument();
    });
  });

  it('supports optimistic follow/unfollow with rollback on API failure', async () => {
    const user = userEvent.setup();
    let failFollow = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/auth/me')) {
        return okJson({
          id: 'u_kai',
          fullName: 'Kai Motion',
          email: 'kai@example.com',
          role: 'TALENT',
          roles: ['TALENT'],
          permissions: ['profile:read_self', 'content:engage'],
          onboardingComplete: true,
          status: 'ACTIVE',
          createdAt: '2026-12-16T00:00:00.000Z',
        });
      }
      if (url.includes('/follow-status')) {
        return okJson({
          followerCount: 1,
          followingCount: 0,
          viewerIsFollowing: false,
          isOwnProfile: false,
        });
      }
      if (url.includes('/follow') && method === 'POST') {
        if (failFollow) {
          return new Response(
            JSON.stringify({ success: false, error: { message: 'Follow failed' } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return okJson({ following: true, followerCount: 2 });
      }
      if (url.includes('/follow') && method === 'DELETE') {
        return okJson({ following: false, followerCount: 1 });
      }
      return okJson({});
    });

    render(
      <AuthProvider>
        <FollowProfileSection username="ariavocal" />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument();
    });

    // Failure rolls back to Follow & count 1
    await user.click(screen.getByRole('button', { name: 'Follow' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Request failed with status 500/i);
    });
    expect(screen.getByRole('button', { name: 'Follow' })).toHaveAttribute('aria-pressed', 'false');

    // Success toggles to Following & count 2
    failFollow = false;
    await user.click(screen.getByRole('button', { name: 'Follow' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Following' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: /2\s*followers/i })).toBeInTheDocument();

    // Unfollow returns to Follow & count 1
    await user.click(screen.getByRole('button', { name: 'Following' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Follow' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });
  });
});
