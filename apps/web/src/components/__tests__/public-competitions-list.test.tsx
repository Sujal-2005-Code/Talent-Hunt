import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { PublicCompetitionsView } from '@/components/competitions/public-competitions-view';

function mockFetchCompetitions(handler: () => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      return new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/api/competitions')) {
      return handler();
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Public Competition Listing (/competitions)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders PUBLISHED and COMPLETED competitions with View results link only for COMPLETED', async () => {
    mockFetchCompetitions(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competitions: [
                {
                  id: 'comp_pub',
                  slug: 'summer-open',
                  title: 'Summer Open',
                  description: 'Open for submissions.',
                  status: 'PUBLISHED',
                  participationMode: 'INDIVIDUAL',
                  minTeamSize: 1,
                  maxTeamSize: 1,
                  maxParticipants: null,
                  registrationStart: '2026-12-01T00:00:00.000Z',
                  registrationEnd: '2026-12-10T00:00:00.000Z',
                  competitionStart: '2026-12-02T00:00:00.000Z',
                  submissionEnd: '2026-12-15T00:00:00.000Z',
                  competitionEnd: '2026-12-20T00:00:00.000Z',
                  judgingStart: '2026-12-16T00:00:00.000Z',
                  judgingEnd: '2026-12-19T00:00:00.000Z',
                  publishedAt: '2026-12-01T00:00:00.000Z',
                  phase: 'SUBMISSION_OPEN',
                  category: { id: 'cat_1', slug: 'music', name: 'Music' },
                  bannerMedia: null,
                  eligibleSkills: [],
                },
                {
                  id: 'comp_done',
                  slug: 'spring-finals',
                  title: 'Spring Finals',
                  description: 'Official standings published.',
                  status: 'COMPLETED',
                  participationMode: 'TEAM',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                  maxParticipants: null,
                  registrationStart: '2026-11-01T00:00:00.000Z',
                  registrationEnd: '2026-11-10T00:00:00.000Z',
                  competitionStart: '2026-11-02T00:00:00.000Z',
                  submissionEnd: '2026-11-15T00:00:00.000Z',
                  competitionEnd: '2026-11-20T00:00:00.000Z',
                  judgingStart: '2026-11-16T00:00:00.000Z',
                  judgingEnd: '2026-11-19T00:00:00.000Z',
                  publishedAt: '2026-11-01T00:00:00.000Z',
                  phase: 'AWAITING_RESULTS',
                  category: null,
                  bannerMedia: null,
                  eligibleSkills: [],
                },
              ],
              pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    render(
      <AuthProvider>
        <PublicCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Summer Open')).toBeInTheDocument();
    expect(screen.getByText('Spring Finals')).toBeInTheDocument();
    expect(screen.getByText('PUBLISHED')).toBeInTheDocument();
    expect(screen.getByText('COMPLETED')).toBeInTheDocument();
    expect(screen.getByText('SUBMISSION_OPEN')).toBeInTheDocument();
    expect(screen.getByText('INDIVIDUAL')).toBeInTheDocument();
    expect(screen.getByText('TEAM')).toBeInTheDocument();

    const resultLinks = screen.getAllByRole('link', { name: 'View results' });
    expect(resultLinks).toHaveLength(1);
    expect(resultLinks[0]).toHaveAttribute('href', '/competitions/spring-finals/results');
  });

  it('handles error state with retry and empty state cleanly', async () => {
    const user = userEvent.setup();
    let attempt = 0;
    mockFetchCompetitions(() => {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ statusCode: 500, message: 'Service error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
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

    render(
      <AuthProvider>
        <PublicCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load competitions')).toBeInTheDocument();
    expect(screen.getByText('Service error')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByText('No competitions available')).toBeInTheDocument();
    });
  });

  it('shows loading state while pending, encodes URL-sensitive slugs, and navigates pagination boundaries', async () => {
    const user = userEvent.setup();
    let resolvePage1: ((res: Response) => void) | undefined;
    const requestedUrls: string[] = [];

    const makePage1Response = () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            competitions: [
              {
                id: 'comp_p1',
                slug: 'spring/finals?v=1',
                title: 'Page One Finals',
                description: 'First page.',
                status: 'COMPLETED',
                participationMode: 'INDIVIDUAL',
                minTeamSize: 1,
                maxTeamSize: 1,
                maxParticipants: null,
                registrationStart: '2026-11-01T00:00:00.000Z',
                registrationEnd: '2026-11-10T00:00:00.000Z',
                competitionStart: '2026-11-02T00:00:00.000Z',
                submissionEnd: '2026-11-15T00:00:00.000Z',
                competitionEnd: '2026-11-20T00:00:00.000Z',
                judgingStart: '2026-11-16T00:00:00.000Z',
                judgingEnd: '2026-11-19T00:00:00.000Z',
                publishedAt: '2026-11-01T00:00:00.000Z',
                phase: 'AWAITING_RESULTS',
                category: null,
                bannerMedia: null,
                eligibleSkills: [],
              },
            ],
            pagination: { page: 1, limit: 20, total: 2, totalPages: 2 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      requestedUrls.push(url);
      if (url.includes('page=1')) {
        if (!resolvePage1) {
          return new Promise<Response>((resolve) => {
            resolvePage1 = resolve;
          });
        }
        return makePage1Response();
      }
      if (url.includes('page=2')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              competitions: [
                {
                  id: 'comp_p2',
                  slug: 'autumn-open',
                  title: 'Page Two Open',
                  description: 'Second page.',
                  status: 'PUBLISHED',
                  participationMode: 'TEAM',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                  maxParticipants: null,
                  registrationStart: '2026-12-01T00:00:00.000Z',
                  registrationEnd: '2026-12-10T00:00:00.000Z',
                  competitionStart: '2026-12-02T00:00:00.000Z',
                  submissionEnd: '2026-12-15T00:00:00.000Z',
                  competitionEnd: '2026-12-20T00:00:00.000Z',
                  judgingStart: '2026-12-16T00:00:00.000Z',
                  judgingEnd: '2026-12-19T00:00:00.000Z',
                  publishedAt: '2026-12-01T00:00:00.000Z',
                  phase: 'SUBMISSION_OPEN',
                  category: null,
                  bannerMedia: null,
                  eligibleSkills: [],
                },
              ],
              pagination: { page: 2, limit: 20, total: 2, totalPages: 2 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL in test: ${url}`);
    });

    render(
      <AuthProvider>
        <PublicCompetitionsView />
      </AuthProvider>,
    );

    expect(screen.getByText('Loading competitions...')).toBeInTheDocument();

    resolvePage1!(makePage1Response());

    expect(await screen.findByText('Page One Finals')).toBeInTheDocument();
    expect(screen.queryByText('Loading competitions...')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View details' })).toHaveAttribute(
      'href',
      '/competitions/spring%2Ffinals%3Fv%3D1',
    );
    expect(screen.getByRole('link', { name: 'View results' })).toHaveAttribute(
      'href',
      '/competitions/spring%2Ffinals%3Fv%3D1/results',
    );
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page Two Open')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Page One Finals')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    expect(requestedUrls.some((u) => u.includes('page=2'))).toBe(true);
  });
});
