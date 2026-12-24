import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import HomePage from '@/app/page';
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
