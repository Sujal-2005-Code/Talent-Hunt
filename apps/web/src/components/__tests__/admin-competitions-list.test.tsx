import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminCompetitionsView } from '@/components/competitions/admin-competitions-view';

function buildAuthUser(overrides?: Partial<AuthUser>): AuthUser {
  return {
    id: 'admin_1',
    fullName: 'Admin User',
    email: 'admin@talenthunt.test',
    role: 'ADMIN',
    roles: ['ADMIN'],
    permissions: ['admin:access', 'competition:manage'],
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCompetition(overrides: Record<string, unknown> = {}) {
  return {
    id: 'comp_1',
    slug: 'winter-open',
    title: 'Winter Open',
    description: 'Admin competition entry.',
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
    judgingEnd: '2026-12-19T18:30:00.000Z',
    publishedAt: '2026-12-01T00:00:00.000Z',
    cancelledAt: null,
    cancellationReason: null,
    archivedAt: null,
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    category: { id: 'cat_1', slug: 'music', name: 'Music' },
    ...overrides,
  };
}

function mockAuthAndAdminCompetitions(
  authUser: AuthUser | null,
  adminHandler: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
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
    if (url.includes('/api/admin/competitions')) {
      return adminHandler(url, init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Admin Competition Listing (/admin/competitions)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows loading state while pending, then renders all statuses with encoded results links', async () => {
    let resolveList: ((response: Response) => void) | null = null;
    const fetchSpy = mockAuthAndAdminCompetitions(
      buildAuthUser(),
      () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
    );

    render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Loading competitions...')).toBeInTheDocument();
    await waitFor(() => {
      expect(typeof resolveList).toBe('function');
    });

    resolveList!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            competitions: [
              makeCompetition({
                id: 'comp draft/1?x=2',
                title: 'Draft Showcase',
                status: 'DRAFT',
                participationMode: 'INDIVIDUAL',
                judgingEnd: '2026-12-19T18:30:00.000Z',
              }),
              makeCompetition({
                id: 'comp_completed_2',
                title: 'Autumn Finals',
                status: 'COMPLETED',
                participationMode: 'TEAM',
                judgingEnd: '2026-11-25T12:00:00.000Z',
              }),
            ],
            pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await waitFor(() => {
      expect(screen.getByText('Draft Showcase')).toBeInTheDocument();
    });
    expect(screen.queryByText('Loading competitions...')).not.toBeInTheDocument();
    expect(screen.getByText('DRAFT')).toBeInTheDocument();
    expect(screen.getByText('COMPLETED')).toBeInTheDocument();
    expect(screen.getByText('Judging ends: 2026-12-19 18:30 UTC')).toBeInTheDocument();

    const resultsLinks = screen.getAllByRole('link', { name: 'Results' });
    expect(resultsLinks).toHaveLength(2);
    expect(resultsLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp%20draft%2F1%3Fx%3D2/results',
    );
    expect(resultsLinks[1]).toHaveAttribute('href', '/admin/competitions/comp_completed_2/results');

    const certificatesLinks = screen.getAllByRole('link', { name: 'Certificates' });
    expect(certificatesLinks).toHaveLength(2);
    expect(certificatesLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp%20draft%2F1%3Fx%3D2/certificates',
    );
    expect(certificatesLinks[1]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_completed_2/certificates',
    );

    const submissionsLinks = screen.getAllByRole('link', { name: 'Submissions' });
    expect(submissionsLinks).toHaveLength(2);
    expect(submissionsLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp%20draft%2F1%3Fx%3D2/submissions',
    );
    expect(submissionsLinks[1]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_completed_2/submissions',
    );

    const rubricLinks = screen.getAllByRole('link', { name: 'Rubric' });
    expect(rubricLinks).toHaveLength(2);
    expect(rubricLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp%20draft%2F1%3Fx%3D2/criteria',
    );
    expect(rubricLinks[1]).toHaveAttribute('href', '/admin/competitions/comp_completed_2/criteria');

    const judgesLinks = screen.getAllByRole('link', { name: 'Judges' });
    expect(judgesLinks).toHaveLength(2);
    expect(judgesLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp%20draft%2F1%3Fx%3D2/judges',
    );
    expect(judgesLinks[1]).toHaveAttribute('href', '/admin/competitions/comp_completed_2/judges');

    const conflictsLinks = screen.getAllByRole('link', { name: 'Conflicts' });
    expect(conflictsLinks).toHaveLength(2);
    expect(conflictsLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp%20draft%2F1%3Fx%3D2/conflicts',
    );
    expect(conflictsLinks[1]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_completed_2/conflicts',
    );

    const adminCall = fetchSpy.mock.calls.find(([url]) =>
      String(url).includes('/api/admin/competitions'),
    );
    expect(adminCall?.[1]).toMatchObject({ method: 'GET', cache: 'no-store' });
  });

  it('renders empty state when no competitions are returned', async () => {
    mockAuthAndAdminCompetitions(
      buildAuthUser({ role: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] }),
      () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competitions: [],
              pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('No competitions found')).toBeInTheDocument();
  });

  it('renders error state and recovers on retry', async () => {
    const user = userEvent.setup();
    let attempt = 0;

    mockAuthAndAdminCompetitions(buildAuthUser(), () => {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ message: 'Admin service unavailable.' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competitions: [makeCompetition({ id: 'comp_recovered', title: 'Recovered Cup' })],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load admin competitions')).toBeInTheDocument();
    expect(screen.getByText('Admin service unavailable.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Recovered Cup')).toBeInTheDocument();
  });

  it('requests next and previous pages and disables controls at boundaries', async () => {
    const user = userEvent.setup();
    const requestedUrls: string[] = [];

    mockAuthAndAdminCompetitions(buildAuthUser(), (url) => {
      requestedUrls.push(url);
      const parsed = new URL(url, 'http://localhost:3000');
      const currentPage = Number(parsed.searchParams.get('page') ?? '1');
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competitions: [
              makeCompetition({
                id: `comp_page_${currentPage}`,
                title: `Competition Page ${currentPage}`,
              }),
            ],
            pagination: { page: currentPage, limit: 20, total: 21, totalPages: 2 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Competition Page 1')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Competition Page 2')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Competition Page 1')).toBeInTheDocument();
    expect(
      requestedUrls.map((u) => {
        const parsed = new URL(u);
        return `${parsed.pathname}${parsed.search}`;
      }),
    ).toEqual([
      '/api/admin/competitions?page=1&limit=20',
      '/api/admin/competitions?page=2&limit=20',
      '/api/admin/competitions?page=1&limit=20',
    ]);
  });

  it('blocks unauthenticated users and users missing required role or permissions via RoleGuard', async () => {
    const fetchAnon = mockAuthAndAdminCompetitions(null, () => {
      throw new Error('Should not fetch admin competitions when unauthenticated');
    });

    const { unmount } = render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Authentication required')).toBeInTheDocument();
    expect(
      fetchAnon.mock.calls.some(([url]) => String(url).includes('/api/admin/competitions')),
    ).toBe(false);
    unmount();
    vi.restoreAllMocks();

    const fetchTalent = mockAuthAndAdminCompetitions(
      buildAuthUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not fetch admin competitions for TALENT');
      },
    );

    const talentRender = render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(
      fetchTalent.mock.calls.some(([url]) => String(url).includes('/api/admin/competitions')),
    ).toBe(false);
    talentRender.unmount();
    vi.restoreAllMocks();

    const fetchMissingPerm = mockAuthAndAdminCompetitions(
      buildAuthUser({
        role: 'ADMIN',
        roles: ['ADMIN'],
        permissions: ['admin:access'],
      }),
      () => {
        throw new Error('Should not fetch admin competitions without competition:manage');
      },
    );

    render(
      <AuthProvider>
        <AdminCompetitionsView />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(
      fetchMissingPerm.mock.calls.some(([url]) => String(url).includes('/api/admin/competitions')),
    ).toBe(false);
  });
});
