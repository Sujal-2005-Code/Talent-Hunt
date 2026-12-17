import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PortfolioSettingsPage from '@/app/settings/portfolio/page';
import { AuthProvider } from '@/components/auth/auth-provider';
import type { OwnedPortfolioItem } from '@/lib/portfolio';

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
        permissions: ['profile:read_self', 'profile:manage_self', 'portfolio:manage_self'],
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
    category: 'PORTFOLIO_PHOTO',
    provider: 'cloudinary',
    providerAssetId: 'talent-hunt/portfolio/photos/u/1',
    secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/stage-photo.jpg',
    thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/stage-photo.jpg',
    mimeType: 'image/jpeg',
    format: 'jpg',
    sizeBytes: 185000,
    width: 1200,
    height: 900,
    durationSec: null,
    status: 'READY',
    variants: null,
    createdAt: '2026-12-16T00:00:00.000Z',
  },
  {
    id: 'asset_video_2',
    resourceType: 'VIDEO',
    category: 'PORTFOLIO_VIDEO',
    provider: 'cloudinary',
    providerAssetId: 'talent-hunt/portfolio/videos/u/2',
    secureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/acoustic-set.mp4',
    thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/acoustic-set.jpg',
    mimeType: 'video/mp4',
    format: 'mp4',
    sizeBytes: 980000,
    width: 1280,
    height: 720,
    durationSec: 20,
    status: 'READY',
    variants: null,
    createdAt: '2026-12-16T00:00:00.000Z',
  },
];

const SAMPLE_ITEMS: OwnedPortfolioItem[] = [
  {
    id: 'port_item_1',
    title: 'Sunset Stage Vocals',
    description: 'Natural stage lighting photograph during finals.',
    visibility: 'PUBLIC',
    sortOrder: 0,
    tags: ['vocals', 'stage'],
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
    category: { id: 'cat_singing', slug: 'singing', name: 'Singing' },
    media: {
      id: 'asset_photo_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      mediaUrl: 'https://res.cloudinary.com/demo/image/upload/v1/stage-photo.jpg',
      thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/stage-photo.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 185000,
      width: 1200,
      height: 900,
      durationSec: null,
    },
  },
  {
    id: 'port_item_2',
    title: 'Acoustic Rehearsal Clip',
    description: 'Unplugged studio session.',
    visibility: 'PRIVATE',
    sortOrder: 1,
    tags: ['acoustic'],
    createdAt: '2026-12-16T00:01:00.000Z',
    updatedAt: '2026-12-16T00:01:00.000Z',
    category: { id: 'cat_music', slug: 'music-instruments', name: 'Music & Instruments' },
    media: {
      id: 'asset_video_2',
      resourceType: 'VIDEO',
      category: 'PORTFOLIO_VIDEO',
      mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/acoustic-set.mp4',
      thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/acoustic-set.jpg',
      mimeType: 'video/mp4',
      format: 'mp4',
      sizeBytes: 980000,
      width: 1280,
      height: 720,
      durationSec: 20,
    },
  },
];

function jsonOk(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      timestamp: '2026-12-16T00:00:00.000Z',
    }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

describe('Portfolio Settings Page (/settings/portfolio)', () => {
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
        <PortfolioSettingsPage />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
  });

  it('renders existing portfolio items, supports grid/list toggle, reorder, create, edit, visibility, and safe delete', async () => {
    const user = userEvent.setup();
    let currentItems: OwnedPortfolioItem[] = structuredClone(SAMPLE_ITEMS);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.includes('/api/auth/me')) {
        return makeAuthResponse();
      }
      if (url.endsWith('/api/portfolio/me') && method === 'GET') {
        return jsonOk({ items: currentItems });
      }
      if (url.includes('/api/media/my') && method === 'GET') {
        return jsonOk({ assets: SAMPLE_ASSETS });
      }
      if (url.includes('/api/onboarding/catalog') && method === 'GET') {
        return jsonOk({
          categories: [
            {
              id: 'cat_singing',
              slug: 'singing',
              name: 'Singing',
              description: null,
              sortOrder: 1,
            },
            {
              id: 'cat_music',
              slug: 'music-instruments',
              name: 'Music & Instruments',
              description: null,
              sortOrder: 2,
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
          maxBytes: 25 * 1024 * 1024,
          limits: {},
        });
      }
      if (url.endsWith('/api/portfolio') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          title: string;
          description?: string | null;
          visibility?: 'PRIVATE' | 'PUBLIC';
          categoryId?: string | null;
          tags?: string[];
        };
        const created: OwnedPortfolioItem = {
          id: 'port_item_3',
          title: body.title,
          description: body.description ?? null,
          visibility: body.visibility ?? 'PRIVATE',
          sortOrder: currentItems.length,
          tags: body.tags ?? [],
          createdAt: '2026-12-16T00:05:00.000Z',
          updatedAt: '2026-12-16T00:05:00.000Z',
          category: body.categoryId
            ? { id: body.categoryId, slug: 'singing', name: 'Singing' }
            : null,
          media: SAMPLE_ITEMS[0]!.media,
        };
        currentItems = [...currentItems, created];
        return jsonOk({ item: created }, 201);
      }
      if (url.endsWith('/api/portfolio/reorder') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { itemIds: string[] };
        currentItems = body.itemIds.map((id: string, idx: number) => {
          const match = currentItems.find((item) => item.id === id);
          if (!match) {
            throw new Error(`Missing item ${id}`);
          }
          return { ...match, sortOrder: idx };
        });
        return jsonOk({ items: currentItems });
      }
      if (url.includes('/api/portfolio/port_item_1') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Partial<OwnedPortfolioItem>;
        currentItems = currentItems.map((item) =>
          item.id === 'port_item_1' ? { ...item, ...body } : item,
        );
        return jsonOk({ item: currentItems.find((item) => item.id === 'port_item_1') });
      }
      if (url.includes('/api/portfolio/port_item_2') && method === 'DELETE') {
        currentItems = currentItems.filter((item) => item.id !== 'port_item_2');
        return jsonOk({ deleted: true, id: 'port_item_2', mediaDeleted: false });
      }

      return jsonOk({});
    });

    render(
      <AuthProvider>
        <PortfolioSettingsPage />
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Portfolio Gallery' })).toBeInTheDocument();
    expect(screen.getByText('Sunset Stage Vocals')).toBeInTheDocument();
    expect(screen.getByText('Acoustic Rehearsal Clip')).toBeInTheDocument();

    // Natural colour media preserved (filter: none)
    const img = screen.getByRole('img', { name: 'Sunset Stage Vocals' });
    expect(img).toHaveStyle({ filter: 'none' });

    // Switch to List view
    await user.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');

    // Move second item up
    await user.click(screen.getByRole('button', { name: 'Move Acoustic Rehearsal Clip up' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Updated portfolio display order for "Acoustic Rehearsal Clip".',
      );
    });

    // Open Add Portfolio Item dialog, validate required title, then submit valid item
    await user.click(screen.getByRole('button', { name: /Add Portfolio Item/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Create Portfolio Item' }));
    expect(within(dialog).getByText('Title must be at least 2 characters.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Title/i), 'Gallery Opening Night');
    await user.type(within(dialog).getByLabelText(/Tags/i), 'live, Portrait ');
    await user.click(within(dialog).getByRole('button', { name: 'PUBLIC' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create Portfolio Item' }));

    await waitFor(() => {
      expect(screen.getByText('Gallery Opening Night')).toBeInTheDocument();
    });

    // Quick visibility toggle on Sunset Stage Vocals (PUBLIC -> PRIVATE)
    const makePrivateButtons = screen.getAllByRole('button', { name: /Make Private/i });
    await user.click(makePrivateButtons[0]!);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('"Sunset Stage Vocals" is now private.');
    });

    // Delete Acoustic Rehearsal Clip with confirmation dialog (media preserved case)
    await user.click(screen.getByRole('button', { name: 'Delete Acoustic Rehearsal Clip' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('Acoustic Rehearsal Clip')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Associated media was preserved');
    });
  });

  it('displays empty state when user has no portfolio items yet', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) return makeAuthResponse();
      if (url.endsWith('/api/portfolio/me')) return jsonOk({ items: [] });
      if (url.includes('/api/media/my')) return jsonOk({ assets: [] });
      if (url.includes('/api/onboarding/catalog')) {
        return jsonOk({ categories: [], skills: [], showcaseInterests: [] });
      }
      return jsonOk({ enabled: false, provider: 'disabled', maxBytes: 0, limits: {} });
    });

    render(
      <AuthProvider>
        <PortfolioSettingsPage />
      </AuthProvider>,
    );

    expect(await screen.findByText('No portfolio items yet')).toBeInTheDocument();
  });
});
