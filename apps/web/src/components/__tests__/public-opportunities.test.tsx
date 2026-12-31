import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { Navbar } from '@/components/layout/navbar';
import { PublicOpportunitiesBrowseView } from '@/components/opportunities/public-opportunities-browse-view';
import { PublicOpportunityDetailView } from '@/components/opportunities/public-opportunity-detail-view';
import type { PublicOpportunityItem } from '@/lib/opportunities-api';

function makeOpportunity(overrides: Partial<PublicOpportunityItem> = {}): PublicOpportunityItem {
  return {
    id: 'opp_public_1234',
    type: 'JOB',
    title: 'Lead Sound Designer',
    description: 'Design spatial audio and mixing pipelines for live stage productions.',
    requirements: '5+ years in live audio engineering and spatial mixing.',
    category: {
      slug: 'music',
      name: 'Music & Audio',
    },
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
      logoUrl: 'https://cdn.talenthunt.test/logos/acoustic.png',
      verificationStatus: 'VERIFIED',
      isVerified: true,
    },
    ...overrides,
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Public Opportunities Browse & Detail UI', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders browse list, categories from /api/feed/categories, natural-color logo, and detail links', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/feed/categories')) {
        return jsonResponse({
          success: true,
          data: {
            categories: [
              { slug: 'music', name: 'Music & Audio', description: null },
              { slug: 'film', name: 'Film & Video', description: null },
            ],
          },
        });
      }
      if (url.includes('/api/opportunities')) {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [makeOpportunity()],
            pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<PublicOpportunitiesBrowseView />);

    expect(screen.getByText('Loading opportunities...')).toBeInTheDocument();

    const titleLink = await screen.findByRole('link', { name: 'Lead Sound Designer' });
    expect(titleLink).toHaveAttribute('href', '/opportunities/opp_public_1234');
    expect(screen.getByText('Acoustic Labs')).toBeInTheDocument();
    expect(screen.getByLabelText('Verified Organization')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View Details' })).toHaveAttribute(
      'href',
      '/opportunities/opp_public_1234',
    );

    const logo = screen.getByAltText('Acoustic Labs logo');
    expect(logo).toHaveClass('talent-media');
    expect(logo).toHaveStyle({ filter: 'none' });

    const categorySelect = screen.getByLabelText('Category');
    expect(within(categorySelect).getByRole('option', { name: 'Music & Audio' })).toHaveValue(
      'music',
    );
    expect(within(categorySelect).getByRole('option', { name: 'Film & Video' })).toHaveValue(
      'film',
    );
  });

  it('applies type, category, remote filters, keyword search, and pagination', async () => {
    const user = userEvent.setup();
    const requestedUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/feed/categories')) {
        return jsonResponse({
          success: true,
          data: {
            categories: [{ slug: 'music', name: 'Music & Audio', description: null }],
          },
        });
      }
      if (url.includes('/api/opportunities')) {
        requestedUrls.push(url);
        const parsed = new URL(url, 'http://localhost');
        const currentPage = Number(parsed.searchParams.get('page') ?? '1');
        return jsonResponse({
          success: true,
          data: {
            opportunities: [
              makeOpportunity({
                id: `opp_page_${currentPage}`,
                title: currentPage === 2 ? 'Page 2 Role' : 'Lead Sound Designer',
              }),
            ],
            pagination: { page: currentPage, limit: 12, total: 24, totalPages: 2 },
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<PublicOpportunitiesBrowseView />);

    await screen.findByText('Lead Sound Designer');

    await user.selectOptions(screen.getByLabelText('Type'), 'AUDITION');
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('type=AUDITION'))).toBe(true);
    });

    await user.selectOptions(screen.getByLabelText('Category'), 'music');
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('category=music'))).toBe(true);
    });

    await user.selectOptions(screen.getByLabelText('Work Mode'), 'remote');
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('remote=true'))).toBe(true);
    });

    await user.selectOptions(screen.getByLabelText('Work Mode'), 'onsite');
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('remote=false'))).toBe(true);
    });

    await user.type(screen.getByLabelText('Search'), 'spatial');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('q=spatial'))).toBe(true);
    });

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Page 2 Role');
    expect(requestedUrls.some((u) => u.includes('page=2'))).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByText('Lead Sound Designer');
  });

  it('recovers to a valid page while preserving filters when totalPages shrinks below current page', async () => {
    const user = userEvent.setup();
    const requestedUrls: string[] = [];
    let page2Attempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/feed/categories')) {
        return jsonResponse({ success: true, data: { categories: [] } });
      }
      if (url.includes('/api/opportunities')) {
        requestedUrls.push(url);
        const parsed = new URL(url, 'http://localhost');
        const currentPage = Number(parsed.searchParams.get('page') ?? '1');
        if (currentPage === 2) {
          page2Attempt += 1;
          if (page2Attempt === 1) {
            return jsonResponse({ message: 'Temporary error' }, 503);
          }
          return jsonResponse({
            success: true,
            data: {
              opportunities: [],
              pagination: { page: 2, limit: 12, total: 5, totalPages: 1 },
            },
          });
        }
        return jsonResponse({
          success: true,
          data: {
            opportunities: [
              makeOpportunity({ id: 'opp_recovered_1', title: 'Recovered Page 1 Role' }),
            ],
            pagination: {
              page: 1,
              limit: 12,
              total: page2Attempt >= 2 ? 5 : 24,
              totalPages: page2Attempt >= 2 ? 1 : 2,
            },
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<PublicOpportunitiesBrowseView />);
    await screen.findByText('Recovered Page 1 Role');

    await user.selectOptions(screen.getByLabelText('Type'), 'JOB');
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('type=JOB'))).toBe(true);
    });

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Unable to load opportunities')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Recovered Page 1 Role')).toBeInTheDocument();

    const lastRequest = requestedUrls[requestedUrls.length - 1] ?? '';
    expect(lastRequest).toContain('type=JOB');
    expect(lastRequest).toContain('page=1');
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('shows empty state and retryable error state on browse', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/feed/categories')) {
        return jsonResponse({ success: true, data: { categories: [] } });
      }
      if (url.includes('/api/opportunities')) {
        if (shouldFail) {
          return jsonResponse({ message: 'Service temporarily unavailable' }, 503);
        }
        return jsonResponse({
          success: true,
          data: {
            opportunities: [],
            pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<PublicOpportunitiesBrowseView />);

    expect(await screen.findByText('Unable to load opportunities')).toBeInTheDocument();
    expect(screen.getByText('Service temporarily unavailable')).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();
  });

  it('prevents stale earlier responses from overwriting newer filter results', async () => {
    const user = userEvent.setup();
    let resolveInitial!: (res: Response) => void;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/feed/categories')) {
        return jsonResponse({ success: true, data: { categories: [] } });
      }
      if (url.includes('type=FREELANCE')) {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [makeOpportunity({ id: 'opp_new_1234', title: 'Freelance Colorist' })],
            pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
          },
        });
      }
      if (url.includes('/api/opportunities')) {
        return new Promise<Response>((resolve) => {
          resolveInitial = resolve;
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<PublicOpportunitiesBrowseView />);

    await waitFor(() => {
      expect(typeof resolveInitial).toBe('function');
    });

    await user.selectOptions(screen.getByLabelText('Type'), 'FREELANCE');
    expect(await screen.findByText('Freelance Colorist')).toBeInTheDocument();

    await act(async () => {
      resolveInitial(
        jsonResponse({
          success: true,
          data: {
            opportunities: [makeOpportunity({ id: 'opp_stale_123', title: 'Stale Old Role' })],
            pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
          },
        }),
      );
    });

    expect(screen.getByText('Freelance Colorist')).toBeInTheDocument();
    expect(screen.queryByText('Stale Old Role')).not.toBeInTheDocument();
  });

  it('renders full opportunity detail, organization link, and Task 7.4 Apply notice', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/opportunities/opp_public_1234')) {
        return jsonResponse({
          success: true,
          data: {
            opportunity: makeOpportunity(),
          },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<PublicOpportunityDetailView opportunityId="opp_public_1234" />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Lead Sound Designer' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Design spatial audio and mixing pipelines for live stage productions.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('5+ years in live audio engineering and spatial mixing.'),
    ).toBeInTheDocument();
    expect(screen.getByText('₹1,20,000 / month')).toBeInTheDocument();
    expect(screen.getAllByText('Music & Audio').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Mumbai, India · Remote eligible').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('February 15, 2027')).toBeInTheDocument();
    expect(screen.getByText(/Published December 20, 2026/)).toBeInTheDocument();

    const orgLink = screen.getByRole('link', { name: 'View Organization Profile' });
    expect(orgLink).toHaveAttribute('href', '/org/acoustic-labs');

    const applyButton = screen.getByRole('button', { name: 'Apply (Coming Soon)' });
    expect(applyButton).toBeDisabled();
    expect(
      screen.getByText(
        'Application submission is not available yet and will be implemented in Task 7.4.',
      ),
    ).toBeInTheDocument();
  });

  it('handles detail 404, invalid IDs without fetching, and retryable errors', async () => {
    const user = userEvent.setup();
    let mode: 'error' | 'not_found' = 'error';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/opportunities/opp_missing_123')) {
        if (mode === 'error') {
          return jsonResponse({ message: 'Network gateway error' }, 502);
        }
        return jsonResponse({ message: 'Opportunity not found.' }, 404);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const { unmount } = render(<PublicOpportunityDetailView opportunityId="bad" />);
    expect(screen.getByText('Opportunity not found')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    unmount();

    render(<PublicOpportunityDetailView opportunityId="opp_missing_123" />);
    expect(await screen.findByText('Unable to load opportunity')).toBeInTheDocument();
    expect(screen.getByText('Network gateway error')).toBeInTheDocument();

    mode = 'not_found';
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Opportunity not found')).toBeInTheDocument();
  });

  it('links Opportunities navigation item to /opportunities', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, 401));

    render(
      <AuthProvider>
        <Navbar />
      </AuthProvider>,
    );

    await screen.findByRole('link', { name: 'Sign In' });
    const navLink = screen.getByRole('link', { name: 'Opportunities' });
    expect(navLink).toHaveAttribute('href', '/opportunities');
  });
});
