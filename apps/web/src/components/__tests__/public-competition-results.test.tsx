import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { PublicResultsView } from '@/components/competitions/public-results-view';

function mockFetchRoutes(resultsHandler: () => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      return new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/api/competitions/') && url.endsWith('/results')) {
      return resultsHandler();
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Public Competition Results Page (/competitions/[slug]/results)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders ranked results, tied ranks (1, 1, 3), 4-decimal scores, optional awards, and safe participant links', async () => {
    mockFetchRoutes(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: {
                id: 'comp_1',
                slug: 'spring-open',
                title: 'Spring Open Showcase',
                participationMode: 'INDIVIDUAL',
                status: 'COMPLETED',
              },
              results: [
                {
                  rank: 1,
                  aggregatedScore: '85.1235',
                  awardTitle: 'Grand Champion',
                  submissionId: 'sub_a',
                  submissionTitle: 'Midnight Sonata',
                  participantType: 'INDIVIDUAL',
                  participantDisplayName: 'Public Star',
                  participantUsername: 'public_star',
                  publishedAt: '2026-12-24T12:00:00.000Z',
                },
                {
                  rank: 1,
                  aggregatedScore: '85.1235',
                  awardTitle: null,
                  submissionId: 'sub_b',
                  submissionTitle: 'Silent Horizon',
                  participantType: 'INDIVIDUAL',
                  participantDisplayName: 'Private Participant',
                  participantUsername: null,
                  publishedAt: '2026-12-24T12:00:00.000Z',
                },
                {
                  rank: 3,
                  aggregatedScore: '72.5000',
                  awardTitle: null,
                  submissionId: 'sub_c',
                  submissionTitle: 'Urban Pulse',
                  participantType: 'TEAM',
                  participantDisplayName: 'Studio Collective',
                  participantUsername: null,
                  publishedAt: '2026-12-24T12:00:00.000Z',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    render(
      <AuthProvider>
        <PublicResultsView slug="spring-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Spring Open Showcase')).toBeInTheDocument();
    expect(screen.getByText('Midnight Sonata')).toBeInTheDocument();
    expect(screen.getByText('Silent Horizon')).toBeInTheDocument();
    expect(screen.getByText('Urban Pulse')).toBeInTheDocument();
    expect(screen.getByText('Grand Champion')).toBeInTheDocument();
    expect(screen.getAllByText('85.1235')).toHaveLength(2);
    expect(screen.getByText('72.5000')).toBeInTheDocument();
    expect(screen.getAllByText('#1')).toHaveLength(2);
    expect(screen.getByText('#3')).toBeInTheDocument();
    expect(screen.getAllByText('Tied')).toHaveLength(2);

    // Public username renders link; null username renders plain text without broken /u/ link
    const publicLink = screen.getByRole('link', { name: 'Public Star' });
    expect(publicLink).toHaveAttribute('href', '/u/public_star');
    expect(screen.queryByRole('link', { name: 'Private Participant' })).not.toBeInTheDocument();
    expect(screen.getByText('Private Participant')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Studio Collective' })).not.toBeInTheDocument();
    expect(screen.getByText('Studio Collective')).toBeInTheDocument();
  });

  it('renders unavailable state on 404 without implying results exist', async () => {
    mockFetchRoutes(
      () =>
        new Response(
          JSON.stringify({
            statusCode: 404,
            message: 'Official results are not available for this competition.',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    render(
      <AuthProvider>
        <PublicResultsView slug="unpublished-comp" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Official results are not available')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return Home' })).toHaveAttribute('href', '/');
  });

  it('renders empty state when completed competition has zero results and supports error retry', async () => {
    const user = userEvent.setup();
    let attempt = 0;
    mockFetchRoutes(() => {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ statusCode: 500, message: 'Server unavailable' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_2',
              slug: 'empty-comp',
              title: 'Empty Completed Comp',
              participationMode: 'TEAM',
              status: 'COMPLETED',
            },
            results: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <AuthProvider>
        <PublicResultsView slug="empty-comp" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load official results')).toBeInTheDocument();
    expect(screen.getByText('Server unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByText('Empty Completed Comp')).toBeInTheDocument();
      expect(screen.getByText('No ranked entries recorded')).toBeInTheDocument();
    });
  });
});
