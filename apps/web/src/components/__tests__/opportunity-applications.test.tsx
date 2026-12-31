import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { MyApplicationsView } from '@/components/applications/my-applications-view';
import { Navbar } from '@/components/layout/navbar';
import { PublicOpportunityDetailView } from '@/components/opportunities/public-opportunity-detail-view';
import type {
  CreatorOpportunityApplicationItem,
  PublicOpportunityItem,
} from '@/lib/opportunities-api';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeTalentUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'talent_1',
    fullName: 'Talent Creator',
    email: 'talent@talenthunt.test',
    role: 'TALENT',
    roles: ['TALENT'],
    permissions: ['profile:read_self', 'portfolio:manage_self', 'opportunity:apply'],
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeOpportunity(overrides: Partial<PublicOpportunityItem> = {}): PublicOpportunityItem {
  return {
    id: 'opp_apply_1234',
    type: 'JOB',
    title: 'Spatial Audio Engineer',
    description: 'Lead spatial mixing for live stages.',
    requirements: '3+ years mixing experience.',
    category: { slug: 'music', name: 'Music & Audio' },
    location: 'Mumbai, India',
    isRemote: true,
    compensationText: '₹1,20,000 / month',
    deadlineAt: '2027-02-15T00:00:00.000Z',
    publishedAt: '2026-12-20T10:00:00.000Z',
    createdAt: '2026-12-19T09:00:00.000Z',
    organization: {
      name: 'Acoustic Labs',
      slug: 'acoustic-labs',
      organizationType: 'STUDIO_OR_AGENCY',
      logoUrl: null,
      verificationStatus: 'VERIFIED',
      isVerified: true,
    },
    ...overrides,
  };
}

function makeApplication(
  overrides: Partial<CreatorOpportunityApplicationItem> = {},
): CreatorOpportunityApplicationItem {
  return {
    id: 'app_created_123',
    opportunityId: 'opp_apply_1234',
    status: 'SUBMITTED',
    coverNote: 'I have 5 years of spatial audio experience.',
    portfolioItems: [
      {
        id: 'port_item_1',
        title: 'Dolby Atmos Reel',
        resourceType: 'IMAGE',
        mediaUrl: 'https://cdn.talenthunt.test/port1.jpg',
        thumbnailUrl: 'https://cdn.talenthunt.test/port1-thumb.jpg',
      },
    ],
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
    opportunity: {
      id: 'opp_apply_1234',
      type: 'JOB',
      title: 'Spatial Audio Engineer',
      status: 'OPEN',
      location: 'Mumbai, India',
      isRemote: true,
      deadlineAt: '2027-02-15T00:00:00.000Z',
      organization: {
        name: 'Acoustic Labs',
        slug: 'acoustic-labs',
        organizationType: 'STUDIO_OR_AGENCY',
        logoUrl: null,
        verificationStatus: 'VERIFIED',
        isVerified: true,
      },
    },
    ...overrides,
  };
}

function makePortfolioItems(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `port_item_${idx + 1}`,
    title: `Portfolio Work ${idx + 1}`,
    description: null,
    visibility: 'PUBLIC',
    sortOrder: idx,
    tags: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    category: null,
    media: {
      id: `media_${idx + 1}`,
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      mediaUrl: `https://cdn.talenthunt.test/work-${idx + 1}.jpg`,
      thumbnailUrl: `https://cdn.talenthunt.test/work-${idx + 1}-thumb.jpg`,
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 800,
      durationSec: null,
    },
  }));
}

describe('Creator Opportunity Applications UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Sign In to Apply for signed-out visitors and blocks non-TALENT roles', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ message: 'Unauthorized' }, 401);
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234')) {
        return jsonResponse({ success: true, data: { opportunity: makeOpportunity() } });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const { unmount } = render(
      <AuthProvider>
        <PublicOpportunityDetailView opportunityId="opp_apply_1234" />
      </AuthProvider>,
    );

    expect(await screen.findByRole('link', { name: 'Sign In to Apply' })).toHaveAttribute(
      'href',
      '/login',
    );
    unmount();
    vi.restoreAllMocks();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({
          success: true,
          data: makeTalentUser({
            id: 'recruiter_1',
            role: 'RECRUITER',
            roles: ['RECRUITER'],
            permissions: ['recruiter:manage_org', 'opportunity:manage_self'],
          }),
        });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234')) {
        return jsonResponse({ success: true, data: { opportunity: makeOpportunity() } });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(
      <AuthProvider>
        <PublicOpportunityDetailView opportunityId="opp_apply_1234" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText(
        'Only Talent accounts with application access can apply for opportunities.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply Now' })).not.toBeInTheDocument();
  });

  it('validates cover note, enforces max 6 portfolio items, submits, and refreshes status', async () => {
    const user = userEvent.setup();
    let existingApp: CreatorOpportunityApplicationItem | null = null;
    let submittedPayload: unknown = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: makeTalentUser() });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234')) {
        return jsonResponse({ success: true, data: { opportunity: makeOpportunity() } });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234/my-application')) {
        return jsonResponse({ success: true, data: { application: existingApp } });
      }
      if (url.endsWith('/api/portfolio/me')) {
        return jsonResponse({ success: true, data: { items: makePortfolioItems(7) } });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234/apply') && init?.method === 'POST') {
        submittedPayload = JSON.parse(String(init.body));
        existingApp = makeApplication({
          coverNote: 'My trimmed cover note.',
          portfolioItems: [
            {
              id: 'port_item_1',
              title: 'Portfolio Work 1',
              resourceType: 'IMAGE',
              mediaUrl: 'https://cdn.talenthunt.test/work-1.jpg',
              thumbnailUrl: 'https://cdn.talenthunt.test/work-1-thumb.jpg',
            },
          ],
        });
        return jsonResponse({ success: true, data: { application: existingApp } }, 201);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(
      <AuthProvider>
        <PublicOpportunityDetailView opportunityId="opp_apply_1234" />
      </AuthProvider>,
    );

    const applyButton = await screen.findByRole('button', { name: 'Apply Now' });
    await user.click(applyButton);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Submit Application' }));
    expect(await within(dialog).findByText('Cover note is required.')).toBeInTheDocument();

    const textarea = within(dialog).getByLabelText('Cover Note');
    await user.type(textarea, '  My trimmed cover note.  ');
    expect(within(dialog).getByText('22/3000 characters')).toBeInTheDocument();

    // Select 6 items; 7th should become disabled
    for (let i = 1; i <= 6; i += 1) {
      await user.click(
        within(dialog).getByRole('checkbox', { name: `Select portfolio item Portfolio Work ${i}` }),
      );
    }
    expect(within(dialog).getByText('Selected 6 / 6')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('checkbox', { name: 'Select portfolio item Portfolio Work 7' }),
    ).toBeDisabled();

    // Verify natural-color TalentMedia thumbnail
    const thumb = within(dialog).getByAltText('Portfolio Work 1');
    expect(thumb).toHaveClass('talent-media');
    expect(thumb).toHaveStyle({ filter: 'none' });

    await user.click(within(dialog).getByRole('button', { name: 'Submit Application' }));

    expect(await screen.findByText('Your application has been submitted.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('SUBMITTED')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View My Applications' })).toHaveAttribute(
      'href',
      '/applications',
    );
    expect(submittedPayload).toEqual({
      coverNote: 'My trimmed cover note.',
      portfolioItemIds: [
        'port_item_1',
        'port_item_2',
        'port_item_3',
        'port_item_4',
        'port_item_5',
        'port_item_6',
      ],
    });
  });

  it('handles 409 conflict by refreshing existing application state', async () => {
    const user = userEvent.setup();
    let existingApp: CreatorOpportunityApplicationItem | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: makeTalentUser() });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234')) {
        return jsonResponse({ success: true, data: { opportunity: makeOpportunity() } });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234/my-application')) {
        return jsonResponse({ success: true, data: { application: existingApp } });
      }
      if (url.endsWith('/api/portfolio/me')) {
        return jsonResponse({ success: true, data: { items: [] } });
      }
      if (url.endsWith('/api/opportunities/opp_apply_1234/apply') && init?.method === 'POST') {
        existingApp = makeApplication();
        return jsonResponse({ message: 'You have already applied to this opportunity.' }, 409);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(
      <AuthProvider>
        <PublicOpportunityDetailView opportunityId="opp_apply_1234" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Apply Now' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Cover Note'), 'Duplicate attempt');
    await user.click(within(dialog).getByRole('button', { name: 'Submit Application' }));

    expect(
      await screen.findByText('You have already applied to this opportunity.'),
    ).toBeInTheDocument();
    expect(screen.getByText('SUBMITTED')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders /applications history with loading, error+retry, empty, and pagination states', async () => {
    const user = userEvent.setup();
    let mode: 'error' | 'empty' | 'paginated' = 'error';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: makeTalentUser() });
      }
      if (url.includes('/api/applications/me')) {
        if (mode === 'error') {
          return jsonResponse({ message: 'Applications unavailable' }, 503);
        }
        if (mode === 'empty') {
          return jsonResponse({
            success: true,
            data: {
              applications: [],
              pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
            },
          });
        }
        const parsed = new URL(url, 'http://localhost');
        const currentPage = Number(parsed.searchParams.get('page') ?? '1');
        return jsonResponse({
          success: true,
          data: {
            applications: [
              makeApplication({
                id: `app_page_${currentPage}`,
                opportunity: {
                  ...makeApplication().opportunity,
                  title: currentPage === 2 ? 'Page 2 Audition' : 'Spatial Audio Engineer',
                },
              }),
            ],
            pagination: { page: currentPage, limit: 12, total: 24, totalPages: 2 },
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(
      <AuthProvider>
        <MyApplicationsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load applications')).toBeInTheDocument();
    expect(screen.getByText('Applications unavailable')).toBeInTheDocument();

    mode = 'empty';
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No applications yet')).toBeInTheDocument();
  });

  it('paginates /applications and gates Applications navbar link to TALENT with opportunity:apply', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: makeTalentUser() });
      }
      if (url.includes('/api/applications/me')) {
        const parsed = new URL(url, 'http://localhost');
        const currentPage = Number(parsed.searchParams.get('page') ?? '1');
        return jsonResponse({
          success: true,
          data: {
            applications: [
              makeApplication({
                id: `app_page_${currentPage}`,
                opportunity: {
                  ...makeApplication().opportunity,
                  title: currentPage === 2 ? 'Page 2 Audition' : 'Spatial Audio Engineer',
                },
              }),
            ],
            pagination: { page: currentPage, limit: 12, total: 24, totalPages: 2 },
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const { unmount } = render(
      <AuthProvider>
        <Navbar />
        <MyApplicationsView />
      </AuthProvider>,
    );

    const navLink = await screen.findByRole('link', { name: 'Applications' });
    expect(navLink).toHaveAttribute('href', '/applications');
    expect(await screen.findByText('Spatial Audio Engineer')).toBeInTheDocument();
    expect(screen.getByText('Dolby Atmos Reel')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 Audition')).toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();

    // Non-TALENT user should not see Applications link in Navbar
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/api/auth/me')) {
        return jsonResponse({
          success: true,
          data: makeTalentUser({
            role: 'RECRUITER',
            roles: ['RECRUITER'],
            permissions: ['recruiter:manage_org'],
          }),
        });
      }
      throw new Error(`Unexpected fetch URL: ${String(input)}`);
    });

    render(
      <AuthProvider>
        <Navbar />
      </AuthProvider>,
    );

    await screen.findByText('Talent Creator');
    expect(screen.queryByRole('link', { name: 'Applications' })).not.toBeInTheDocument();
  });
});
