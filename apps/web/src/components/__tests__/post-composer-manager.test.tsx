import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PostSettingsPage from '@/app/settings/posts/page';
import { AuthProvider } from '@/components/auth/auth-provider';
import type { OwnedPost } from '@/lib/posts';

function makeAuthResponse(overrides: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        id: 'user_talent',
        fullName: 'Sujal Sharma',
        email: 'sujal@example.com',
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['profile:read_self', 'profile:manage_self', 'content:publish_self'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-16T00:00:00.000Z',
        ...overrides,
      },
      timestamp: '2026-12-16T00:00:00.000Z',
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

const SAMPLE_ASSETS = [
  {
    id: 'asset_photo_1',
    resourceType: 'IMAGE',
    category: 'GENERAL_TALENT',
    provider: 'cloudinary',
    providerAssetId: 'talent-hunt/posts/u/1',
    secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/post1.jpg',
    thumbnailUrl: null,
    mimeType: 'image/jpeg',
    format: 'jpg',
    sizeBytes: 160000,
    width: 1200,
    height: 900,
    durationSec: null,
    status: 'READY',
    variants: null,
    createdAt: '2026-12-17T00:00:00.000Z',
  },
  {
    id: 'asset_video_2',
    resourceType: 'VIDEO',
    category: 'PORTFOLIO_VIDEO',
    provider: 'cloudinary',
    providerAssetId: 'talent-hunt/posts/u/2',
    secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip2.mp4',
    thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/clip2.jpg',
    mimeType: 'video/mp4',
    format: 'mp4',
    sizeBytes: 820000,
    width: 1280,
    height: 720,
    durationSec: 15,
    status: 'READY',
    variants: null,
    createdAt: '2026-12-17T00:00:00.000Z',
  },
];

function jsonOk(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({ success: true, data, timestamp: '2026-12-17T00:00:00.000Z' }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

describe('Post Creation & Management (/settings/posts)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks non-TALENT users through RoleGuard', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return makeAuthResponse({
          role: 'RECRUITER',
          roles: ['RECRUITER'],
          permissions: ['opportunity:manage_self'],
        });
      }
      return jsonOk({});
    });

    render(
      <AuthProvider>
        <PostSettingsPage />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
  });

  it('validates composer inputs, orders attachments, publishes, edits, and deletes posts with natural-colour media', async () => {
    const user = userEvent.setup();
    let currentPosts: OwnedPost[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.includes('/api/auth/me')) return makeAuthResponse();
      if (url.endsWith('/api/posts/me') && method === 'GET') {
        return jsonOk({ posts: currentPosts });
      }
      if (url.includes('/api/media/my')) return jsonOk({ assets: SAMPLE_ASSETS });
      if (url.includes('/api/onboarding/catalog')) {
        return jsonOk({
          categories: [
            {
              id: 'cat_singing',
              slug: 'singing',
              name: 'Singing',
              description: null,
              sortOrder: 1,
            },
          ],
          skills: [],
          showcaseInterests: [],
        });
      }
      if (url.includes('/api/media/capabilities')) {
        return jsonOk({
          enabled: true,
          provider: 'cloudinary',
          maxBytes: 50 * 1024 * 1024,
          limits: {},
        });
      }
      if (url.endsWith('/api/posts') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          caption: string;
          categoryId?: string | null;
          mediaAssetIds: string[];
          visibility?: 'PUBLIC' | 'PRIVATE';
        };
        const created: OwnedPost = {
          id: 'post_1',
          caption: body.caption,
          visibility: body.visibility ?? 'PUBLIC',
          likeCount: 0,
          commentCount: 0,
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
          category: body.categoryId
            ? { id: body.categoryId, slug: 'singing', name: 'Singing' }
            : null,
          media: body.mediaAssetIds.map((assetId, idx) => {
            const asset = SAMPLE_ASSETS.find((a) => a.id === assetId)!;
            return {
              id: `pm_${idx}`,
              mediaAssetId: assetId,
              sortOrder: idx,
              resourceType: asset.resourceType as 'IMAGE' | 'VIDEO',
              category: asset.category as 'GENERAL_TALENT' | 'PORTFOLIO_VIDEO',
              mediaUrl: asset.secureUrl,
              thumbnailUrl: asset.thumbnailUrl,
              mimeType: asset.mimeType,
              format: asset.format,
              sizeBytes: asset.sizeBytes,
              width: asset.width,
              height: asset.height,
              durationSec: asset.durationSec,
            };
          }),
        };
        currentPosts = [created, ...currentPosts];
        return jsonOk({ post: created }, 201);
      }
      if (url.includes('/api/posts/post_1') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Partial<OwnedPost>;
        currentPosts = currentPosts.map((p) => (p.id === 'post_1' ? { ...p, ...body } : p));
        return jsonOk({ post: currentPosts[0] });
      }
      if (url.includes('/api/posts/post_1') && method === 'DELETE') {
        currentPosts = [];
        return jsonOk({ deleted: true, id: 'post_1', deletedMediaAssetIds: ['asset_photo_1'] });
      }
      return jsonOk({});
    });

    render(
      <AuthProvider>
        <PostSettingsPage />
      </AuthProvider>,
    );

    expect(await screen.findByText('No posts published yet')).toBeInTheDocument();

    // Open composer and trigger validation
    await user.click(screen.getByRole('button', { name: /New Post/i }));
    await user.click(screen.getByRole('button', { name: 'Publish Post' }));
    expect(screen.getByText('Caption is required.')).toBeInTheDocument();
    expect(
      screen.getByText('Attach at least one photo or video to publish a post.'),
    ).toBeInTheDocument();

    // Fill caption, pick 2 media items, reorder second item left
    await user.type(screen.getByLabelText(/Caption/i), 'Acoustic studio rehearsal night');
    await user.selectOptions(screen.getByLabelText(/Talent Category/i), 'cat_singing');

    const mediaButtons = screen.getAllByRole('button', {
      name: /media library item/i,
    });
    await user.click(mediaButtons[0]!);
    await user.click(mediaButtons[1]!);

    await user.click(screen.getByRole('button', { name: 'Move attachment 2 left' }));
    await user.click(screen.getByRole('button', { name: 'Publish Post' }));

    await waitFor(() => {
      expect(screen.getByText('Acoustic studio rehearsal night')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Post published.');
    });

    // Natural colour check
    const renderedImg = screen.getByRole('img', { name: 'Post attachment 2' });
    expect(renderedImg).toHaveStyle({ filter: 'none' });

    // Edit post
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const captionInput = screen.getByLabelText(/Caption/i);
    await user.clear(captionInput);
    await user.type(captionInput, 'Updated acoustic session');
    await user.click(screen.getByRole('button', { name: 'Save Post Changes' }));

    await waitFor(() => {
      expect(screen.getByText('Updated acoustic session')).toBeInTheDocument();
    });

    // Delete post via confirmation modal
    await user.click(screen.getByRole('button', { name: 'Delete post post_1' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => {
      expect(screen.getByText('No posts published yet')).toBeInTheDocument();
    });
  });
});
