import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminCompetitionsView } from '@/components/competitions/admin-competitions-view';
import { PublicCompetitionsView } from '@/components/competitions/public-competitions-view';
import { AppShell } from '@/components/layout/app-shell';
import { Footer } from '@/components/layout/footer';
import { MobileNav } from '@/components/layout/mobile-nav';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '@/components/layout/nav-items';
import { Navbar } from '@/components/layout/navbar';

const ALLOWED_ROUTES = new Set([
  '/',
  '/feed',
  '/#discover',
  '/#categories',
  '/#arena',
  '/competitions',
  '/#opportunities',
  '/design-system',
  '/register',
  '/login',
]);

describe('Responsive Application Shell & Navigation', () => {
  it('renders Navbar, MobileNav, Footer, and AppShell with valid navigation targets only', () => {
    render(
      <AppShell>
        <div>Shell Child</div>
      </AppShell>,
    );

    expect(screen.getByText('Shell Child')).toBeInTheDocument();

    const links = screen.getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);

    for (const link of links) {
      const href = link.getAttribute('href');
      expect(href).toBeTruthy();
      expect(ALLOWED_ROUTES.has(href!)).toBe(true);
    }

    for (const item of [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS]) {
      expect(ALLOWED_ROUTES.has(item.href)).toBe(true);
    }
  });

  it('opens and closes the mobile navigation drawer with keyboard accessibility', async () => {
    const user = userEvent.setup();
    render(<Navbar />);

    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
    await user.click(menuButton);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Design System' })).toHaveAttribute(
      'href',
      '/design-system',
    );

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders MobileNav bottom bar with all 4 primary destinations and Footer links', () => {
    render(
      <div>
        <MobileNav />
        <Footer />
      </div>,
    );

    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    const mobileLinks = within(mobileNav).getAllByRole('link');
    expect(mobileLinks).toHaveLength(4);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText(/Discover\. Showcase\. Get Recognized\./)).toBeInTheDocument();
  });
});

describe('Public Landing Page', () => {
  it('renders hero, showcase, categories tabs, arena, opportunities, and natural-colour media', async () => {
    const user = userEvent.setup();
    const { container } = render(<HomePage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Discover. Showcase. Get Recognized.' }),
    ).toBeInTheDocument();

    expect(container.querySelector('#discover')).toBeInTheDocument();
    expect(container.querySelector('#categories')).toBeInTheDocument();
    expect(container.querySelector('#arena')).toBeInTheDocument();
    expect(container.querySelector('#opportunities')).toBeInTheDocument();

    // Verify TalentMedia images retain natural colours (no grayscale)
    const images = screen.getAllByRole('img');
    expect(images.length).toBeGreaterThanOrEqual(4);
    for (const img of images) {
      expect(img).toHaveClass('talent-media');
      expect(img).toHaveStyle({ filter: 'none' });
      expect(img.className).not.toContain('grayscale');
    }

    // Verify category Tabs interaction
    await user.click(screen.getByRole('tab', { name: 'Visual & Digital' }));
    expect(screen.getByText('Editorial Photography')).toBeVisible();
  });
});

function mockAuthSession(authUser: AuthUser | null) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      if (!authUser) {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: authUser,
          timestamp: '2026-12-24T15:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Admin Navigation Visibility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Admin Competitions in desktop navbar and mobile drawer for ADMIN and SUPER_ADMIN with both permissions', async () => {
    const user = userEvent.setup();

    for (const role of ['ADMIN', 'SUPER_ADMIN'] as const) {
      mockAuthSession({
        id: `user_${role}`,
        fullName: `${role} User`,
        email: `${role.toLowerCase()}@talenthunt.test`,
        role,
        roles: [role],
        permissions: ['admin:access', 'competition:manage'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
      });

      const { unmount } = render(
        <AuthProvider>
          <Navbar />
        </AuthProvider>,
      );

      const desktopLink = await screen.findByRole('link', { name: 'Admin Competitions' });
      expect(desktopLink).toHaveAttribute('href', '/admin/competitions');

      await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('link', { name: 'Admin Competitions' })).toHaveAttribute(
        'href',
        '/admin/competitions',
      );

      unmount();
      vi.restoreAllMocks();
    }
  });

  it('hides Admin Competitions for anonymous users, TALENT users, and users missing either permission', async () => {
    const user = userEvent.setup();
    const unauthorizedUsers: Array<AuthUser | null> = [
      null,
      {
        id: 'talent_1',
        fullName: 'Talent User',
        email: 'talent@talenthunt.test',
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'admin_missing_manage',
        fullName: 'Partial Admin 1',
        email: 'partial1@talenthunt.test',
        role: 'ADMIN',
        roles: ['ADMIN'],
        permissions: ['admin:access'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'admin_missing_access',
        fullName: 'Partial Admin 2',
        email: 'partial2@talenthunt.test',
        role: 'ADMIN',
        roles: ['ADMIN'],
        permissions: ['competition:manage'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    for (const candidate of unauthorizedUsers) {
      mockAuthSession(candidate);

      const { unmount } = render(
        <AuthProvider>
          <Navbar />
        </AuthProvider>,
      );

      await waitFor(() => {
        if (candidate) {
          expect(screen.getByText(candidate.fullName)).toBeInTheDocument();
        } else {
          expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument();
        }
      });

      expect(screen.queryByRole('link', { name: 'Admin Competitions' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
      const dialog = screen.getByRole('dialog');
      expect(
        within(dialog).queryByRole('link', { name: 'Admin Competitions' }),
      ).not.toBeInTheDocument();

      unmount();
      vi.restoreAllMocks();
    }
  });
});

describe('Competition Page Shell Deduplication', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders only one navbar and one footer when competition pages are wrapped in AppShell', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'admin_1',
              fullName: 'Admin User',
              email: 'admin@talenthunt.test',
              role: 'ADMIN',
              roles: ['ADMIN'],
              permissions: ['admin:access', 'competition:manage'],
              onboardingComplete: true,
              status: 'ACTIVE',
              createdAt: '2026-12-01T00:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competitions: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const { unmount } = render(
      <AuthProvider>
        <AppShell>
          <AdminCompetitionsView />
        </AppShell>
      </AuthProvider>,
    );

    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
    unmount();

    render(
      <AuthProvider>
        <AppShell>
          <PublicCompetitionsView />
        </AppShell>
      </AuthProvider>,
    );

    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  });
});
