import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicOrganizationProfileView } from '@/components/organizations/public-organization-profile-view';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makePublicOrganization(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'prism-acoustic',
    name: 'Prism Acoustic Studio',
    organizationType: 'STUDIO_OR_AGENCY',
    description: 'Independent acoustic production house supporting emerging musicians.',
    websiteUrl: 'https://prism.example.org',
    logoUrl: 'https://cdn.example.org/prism-logo.png',
    verificationStatus: 'VERIFIED',
    verifiedAt: '2026-12-28T10:00:00.000Z',
    isVerified: true,
    ...overrides,
  };
}

describe('PublicOrganizationProfileView (/org/[slug])', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders verified organization details and logo publicly without authentication', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/organizations/prism-acoustic')) {
        return jsonResponse({ success: true, data: makePublicOrganization() });
      }
      return jsonResponse({ success: false, message: `Unexpected ${url}` }, 404);
    });

    render(<PublicOrganizationProfileView slug="PRISM-ACOUSTIC" />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Prism Acoustic Studio' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Studio or Agency')).toBeInTheDocument();
    expect(screen.getByText('@prism-acoustic')).toBeInTheDocument();
    expect(
      screen.getByText('Independent acoustic production house supporting emerging musicians.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Verified Organization')).toBeInTheDocument();
    expect(screen.getByText(/Verified on December 28, 2026/)).toBeInTheDocument();

    const logo = screen.getByRole('img', { name: 'Prism Acoustic Studio logo' });
    expect(logo).toHaveAttribute('src', 'https://cdn.example.org/prism-logo.png');

    const websiteLink = screen.getByRole('link', { name: /https:\/\/prism\.example\.org/ });
    expect(websiteLink).toHaveAttribute('target', '_blank');
    expect(websiteLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toContain('/api/organizations/prism-acoustic');
  });

  it('handles missing logo, unsafe website URLs, pending/unverified status, and never renders private fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse({
        success: true,
        data: makePublicOrganization({
          slug: 'nova-collective',
          name: 'Nova Collective',
          description: null,
          logoUrl: null,
          websiteUrl: 'javascript:alert(1)',
          verificationStatus: 'PENDING',
          verifiedAt: null,
          isVerified: false,
          // Extra private-looking fields that must never be rendered even if present
          rejectionReason: 'Secret internal rejection note',
          verificationEvidenceUrl: 'https://private.example.org/evidence.pdf',
          verificationContactEmail: 'private-legal@nova.test',
          ownerId: 'owner_secret_123',
        }),
      }),
    );

    render(<PublicOrganizationProfileView slug="nova-collective" />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nova Collective' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('No public description provided yet.')).toBeInTheDocument();
    expect(screen.getByText('No website listed.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /javascript:/ })).not.toBeInTheDocument();
    expect(screen.getByText('Pending Verification')).toBeInTheDocument();

    expect(screen.queryByText(/Secret internal rejection note/)).not.toBeInTheDocument();
    expect(screen.queryByText(/evidence\.pdf/)).not.toBeInTheDocument();
    expect(screen.queryByText(/private-legal@nova\.test/)).not.toBeInTheDocument();
    expect(screen.queryByText(/owner_secret_123/)).not.toBeInTheDocument();
  });

  it('renders 404 not-found state for missing organizations and invalid slugs', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        jsonResponse({ success: false, message: 'Organization not found.' }, 404),
      );

    const { unmount } = render(<PublicOrganizationProfileView slug="missing-org" />);
    expect(await screen.findByText('Organization not found')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    unmount();

    // Invalid slug short-circuits client-side without calling fetch
    render(<PublicOrganizationProfileView slug="invalid slug!" />);
    expect(screen.getByText('Organization not found')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('shows retryable error state on server failure and recovers on retry', async () => {
    const user = userEvent.setup();
    let attempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      attempt += 1;
      if (attempt === 1) {
        return jsonResponse({ success: false, message: 'Upstream service unavailable' }, 503);
      }
      return jsonResponse({ success: true, data: makePublicOrganization() });
    });

    render(<PublicOrganizationProfileView slug="prism-acoustic" />);

    expect(await screen.findByText('Unable to load organization')).toBeInTheDocument();
    expect(screen.getByText('Upstream service unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Prism Acoustic Studio' }),
      ).toBeInTheDocument(),
    );
  });
});
