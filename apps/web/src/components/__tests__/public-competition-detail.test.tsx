import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { PublicCompetitionDetailView } from '@/components/competitions/public-competition-detail-view';

function buildTalentUser(overrides?: Partial<AuthUser>): AuthUser {
  return {
    id: 'talent_1',
    fullName: 'Talent User',
    email: 'talent@talenthunt.test',
    role: 'TALENT',
    roles: ['TALENT'],
    permissions: ['competition:participate'],
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCompetitionDetails(overrides: Record<string, unknown> = {}) {
  return {
    id: 'comp_1',
    slug: 'winter-open',
    title: 'Winter Open',
    description: 'Annual solo showcase.',
    rules: 'Original work only.\nMax 5 minutes.',
    status: 'PUBLISHED',
    participationMode: 'INDIVIDUAL',
    minTeamSize: 1,
    maxTeamSize: 1,
    maxParticipants: 100,
    registrationStart: '2026-12-01T00:00:00.000Z',
    registrationEnd: '2026-12-10T00:00:00.000Z',
    competitionStart: '2026-12-02T00:00:00.000Z',
    submissionEnd: '2026-12-15T00:00:00.000Z',
    competitionEnd: '2026-12-20T00:00:00.000Z',
    judgingStart: '2026-12-16T00:00:00.000Z',
    judgingEnd: '2026-12-19T18:30:00.000Z',
    publishedAt: '2026-12-01T00:00:00.000Z',
    phase: 'REGISTRATION_OPEN',
    category: { id: 'cat_1', slug: 'music', name: 'Music' },
    bannerMedia: null,
    eligibleSkills: [{ id: 'skill_1', slug: 'vocals', name: 'Vocals' }],
    ...overrides,
  };
}

function mockCompetitionDetailFetch(options: {
  authUser: AuthUser | null;
  onDetail: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onMyRegistrations?: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onRegister?: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onWithdraw?: (url: string, init?: RequestInit) => Response | Promise<Response>;
}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      if (!options.authUser) {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: options.authUser,
          timestamp: '2026-12-24T15:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/competitions/me/registrations')) {
      if (!options.onMyRegistrations) {
        throw new Error('Unexpected fetch to /api/competitions/me/registrations');
      }
      return options.onMyRegistrations(url, init);
    }
    if (url.endsWith('/register')) {
      if (!options.onRegister) {
        throw new Error(`Unexpected register fetch: ${url}`);
      }
      return options.onRegister(url, init);
    }
    if (url.endsWith('/withdraw')) {
      if (!options.onWithdraw) {
        throw new Error(`Unexpected withdraw fetch: ${url}`);
      }
      return options.onWithdraw(url, init);
    }
    if (url.includes('/api/competitions/')) {
      return options.onDetail(url, init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Public Competition Detail & Registration (/competitions/[slug])', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows loading state, encodes slug, renders full details and View results for COMPLETED, and skips private registration fetch for guests', async () => {
    let resolveDetail: ((res: Response) => void) | null = null;
    const fetchSpy = mockCompetitionDetailFetch({
      authUser: null,
      onDetail: () =>
        new Promise<Response>((resolve) => {
          resolveDetail = resolve;
        }),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="spring finals/2026" />
      </AuthProvider>,
    );

    expect(screen.getByText('Loading competition details...')).toBeInTheDocument();

    resolveDetail!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: makeCompetitionDetails({
              slug: 'spring finals/2026',
              title: 'Spring Finals',
              status: 'COMPLETED',
              phase: 'AWAITING_RESULTS',
            }),
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(await screen.findByText('Spring Finals')).toBeInTheDocument();
    expect(screen.getByText(/Original work only\./)).toBeInTheDocument();
    expect(screen.getByText('Vocals')).toBeInTheDocument();
    expect(screen.getByText('Music')).toBeInTheDocument();
    expect(screen.getByText('2026-12-01 00:00 UTC')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View results' })).toHaveAttribute(
      'href',
      '/competitions/spring%20finals%2F2026/results',
    );
    expect(screen.getByRole('link', { name: 'Sign In to Register' })).toHaveAttribute(
      'href',
      '/login',
    );

    const detailCall = fetchSpy.mock.calls.find(([url]) =>
      String(url).includes('/api/competitions/spring%20finals%2F2026'),
    );
    expect(detailCall).toBeDefined();
    expect(detailCall?.[1]).toMatchObject({ method: 'GET', cache: 'no-store' });
    expect(
      fetchSpy.mock.calls.some(([url]) =>
        String(url).includes('/api/competitions/me/registrations'),
      ),
    ).toBe(false);
  });

  it('renders 404 not-found and error/retry states cleanly', async () => {
    const user = userEvent.setup();
    let mode: 'error' | 'not_found' | 'ok' = 'error';

    mockCompetitionDetailFetch({
      authUser: null,
      onDetail: () => {
        if (mode === 'error') {
          return new Response(JSON.stringify({ message: 'Upstream failure.' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (mode === 'not_found') {
          return new Response(JSON.stringify({ message: 'Competition not found.' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ success: true, data: { competition: makeCompetitionDetails() } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const { unmount } = render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load competition')).toBeInTheDocument();
    expect(screen.getByText('Upstream failure.')).toBeInTheDocument();

    mode = 'ok';
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Winter Open')).toBeInTheDocument();
    unmount();

    mode = 'not_found';
    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="missing-slug" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Competition not found')).toBeInTheDocument();
  });

  it('supports TALENT individual registration and withdrawal with pending disable, trimmed reason, and refresh', async () => {
    const user = userEvent.setup();
    let currentStatus: 'NONE' | 'REGISTERED' | 'WITHDRAWN' = 'NONE';
    let resolveRegister: ((res: Response) => void) | null = null;
    let detailFetchCount = 0;
    let regFetchCount = 0;
    let capturedWithdrawBody: string | undefined;

    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () => {
        detailFetchCount += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetitionDetails() },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onMyRegistrations: () => {
        regFetchCount += 1;
        const individualRegistrations =
          currentStatus === 'NONE'
            ? []
            : [
                {
                  id: 'reg_1',
                  registrationType: 'INDIVIDUAL',
                  status: currentStatus,
                  registeredAt: '2026-12-03T10:00:00.000Z',
                  withdrawnAt: currentStatus === 'WITHDRAWN' ? '2026-12-04T11:00:00.000Z' : null,
                  withdrawalReason: currentStatus === 'WITHDRAWN' ? 'Schedule conflict' : null,
                  competition: {
                    id: 'comp_1',
                    slug: 'winter-open',
                    title: 'Winter Open',
                    participationMode: 'INDIVIDUAL',
                    status: 'PUBLISHED',
                    phase: 'REGISTRATION_OPEN',
                    registrationStart: '2026-12-01T00:00:00.000Z',
                    registrationEnd: '2026-12-10T00:00:00.000Z',
                    competitionStart: '2026-12-02T00:00:00.000Z',
                    competitionEnd: '2026-12-20T00:00:00.000Z',
                  },
                },
              ];
        return new Response(
          JSON.stringify({
            success: true,
            data: { individualRegistrations, teamMemberships: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onRegister: () =>
        new Promise<Response>((resolve) => {
          resolveRegister = resolve;
        }),
      onWithdraw: (_url, init) => {
        capturedWithdrawBody = typeof init?.body === 'string' ? init.body : undefined;
        currentStatus = 'WITHDRAWN';
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              registration: {
                id: 'reg_1',
                competitionId: 'comp_1',
                registrationType: 'INDIVIDUAL',
                status: 'WITHDRAWN',
                registeredAt: '2026-12-03T10:00:00.000Z',
                withdrawnAt: '2026-12-04T11:00:00.000Z',
                withdrawalReason: 'Schedule conflict',
                competition: { id: 'comp_1', slug: 'winter-open', title: 'Winter Open' },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    const registerBtn = await screen.findByRole('button', { name: 'Register for Competition' });
    await user.click(registerBtn);

    const pendingBtn = screen.getByRole('button', { name: 'Registering...' });
    expect(pendingBtn).toBeDisabled();

    currentStatus = 'REGISTERED';
    resolveRegister!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            registration: {
              id: 'reg_1',
              competitionId: 'comp_1',
              registrationType: 'INDIVIDUAL',
              status: 'REGISTERED',
              registeredAt: '2026-12-03T10:00:00.000Z',
              withdrawnAt: null,
              withdrawalReason: null,
              competition: { id: 'comp_1', slug: 'winter-open', title: 'Winter Open' },
            },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText('You are now registered for this competition.'),
    ).toBeInTheDocument();
    expect(screen.getByText('REGISTERED')).toBeInTheDocument();
    expect(detailFetchCount).toBeGreaterThanOrEqual(2);
    expect(regFetchCount).toBe(2);

    await user.type(screen.getByLabelText('Withdrawal reason (optional)'), '  Schedule conflict  ');
    await user.click(screen.getByRole('button', { name: 'Withdraw Registration' }));

    expect(
      await screen.findByText('Your competition registration has been withdrawn.'),
    ).toBeInTheDocument();
    expect(screen.getByText('WITHDRAWN')).toBeInTheDocument();
    expect(capturedWithdrawBody).toBe(JSON.stringify({ reason: 'Schedule conflict' }));
    // After withdrawal while registration is still open, user can re-register.
    expect(screen.getByRole('button', { name: 'Register for Competition' })).toBeInTheDocument();
  });

  it('refreshes state and displays error feedback when registration or withdrawal is rejected', async () => {
    const user = userEvent.setup();
    let phase = 'REGISTRATION_OPEN';
    let regFetchCount = 0;

    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetitionDetails({ phase }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () => {
        regFetchCount += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: { individualRegistrations: [], teamMemberships: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onRegister: () => {
        phase = 'SUBMISSION_OPEN';
        return new Response(
          JSON.stringify({ message: 'Competition registration window has closed.' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Register for Competition' }));

    expect(
      await screen.findByText('Competition registration window has closed.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Registration actions are closed (current phase: SUBMISSION_OPEN).'),
    ).toBeInTheDocument();
    expect(regFetchCount).toBe(2);
  });

  it('does not fetch private registrations for users missing permission and shows TEAM info without register button', async () => {
    const fetchMissingPerm = mockCompetitionDetailFetch({
      authUser: buildTalentUser({ permissions: [] }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetitionDetails() },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const { unmount } = render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText(
        'Registration is available only to accounts with the TALENT role and competition participation permission.',
      ),
    ).toBeInTheDocument();
    expect(
      fetchMissingPerm.mock.calls.some(([url]) =>
        String(url).includes('/api/competitions/me/registrations'),
      ),
    ).toBe(false);
    unmount();
    vi.restoreAllMocks();

    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetitionDetails({
                participationMode: 'TEAM',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { individualRegistrations: [], teamMemberships: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText(/This is a team competition \(team size 2–4\)\./),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Register for Competition' }),
    ).not.toBeInTheDocument();
  });

  it('prevents DISQUALIFIED users from registering or withdrawing', async () => {
    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetitionDetails({ phase: 'REGISTRATION_OPEN' }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [
                {
                  id: 'reg_disq',
                  registrationType: 'INDIVIDUAL',
                  status: 'DISQUALIFIED',
                  registeredAt: '2026-12-02T00:00:00.000Z',
                  withdrawnAt: null,
                  withdrawalReason: null,
                  competition: {
                    id: 'comp_1',
                    slug: 'winter-open',
                    title: 'Winter Open',
                    participationMode: 'INDIVIDUAL',
                    status: 'PUBLISHED',
                    phase: 'REGISTRATION_OPEN',
                    registrationStart: '2026-12-01T00:00:00.000Z',
                    registrationEnd: '2026-12-10T00:00:00.000Z',
                    competitionStart: '2026-12-02T00:00:00.000Z',
                    competitionEnd: '2026-12-20T00:00:00.000Z',
                  },
                },
              ],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText(
        'Disqualified participations cannot re-register for this competition.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('DISQUALIFIED')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Register for Competition' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw Registration' })).not.toBeInTheDocument();
  });

  it('shows Manage Submission link for eligible REGISTERED participants even after submission window closes', async () => {
    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetitionDetails({
                status: 'PUBLISHED',
                phase: 'JUDGING',
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [
                {
                  id: 'reg_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  registeredAt: '2026-12-02T00:00:00.000Z',
                  withdrawnAt: null,
                  withdrawalReason: null,
                  competition: {
                    id: 'comp_1',
                    slug: 'winter-open',
                    title: 'Winter Open',
                    participationMode: 'INDIVIDUAL',
                    status: 'PUBLISHED',
                    phase: 'JUDGING',
                    registrationStart: '2026-12-01T00:00:00.000Z',
                    registrationEnd: '2026-12-10T00:00:00.000Z',
                    competitionStart: '2026-12-02T00:00:00.000Z',
                    competitionEnd: '2026-12-20T00:00:00.000Z',
                  },
                },
              ],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    const manageLink = await screen.findByRole('link', { name: 'Manage Submission' });
    expect(manageLink).toHaveAttribute('href', '/competitions/winter-open/submission');
  });

  it('links eligible TALENT users to the team workspace on TEAM competitions', async () => {
    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetitionDetails({
                slug: 'team-open',
                participationMode: 'TEAM',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { individualRegistrations: [], teamMemberships: [], incomingTeamInvitations: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="team-open" />
      </AuthProvider>,
    );

    const teamLink = await screen.findByRole('link', { name: 'Manage Team' });
    expect(teamLink).toHaveAttribute('href', '/competitions/team-open/team');
  });

  it('shows View Submission link on COMPLETED competitions for REGISTERED participants', async () => {
    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetitionDetails({
                status: 'COMPLETED',
                phase: 'COMPLETED',
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [
                {
                  id: 'reg_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  registeredAt: '2026-12-02T00:00:00.000Z',
                  withdrawnAt: null,
                  withdrawalReason: null,
                  competition: {
                    id: 'comp_1',
                    slug: 'winter-open',
                    title: 'Winter Open',
                    participationMode: 'INDIVIDUAL',
                    status: 'COMPLETED',
                    phase: 'COMPLETED',
                    registrationStart: '2026-12-01T00:00:00.000Z',
                    registrationEnd: '2026-12-10T00:00:00.000Z',
                    competitionStart: '2026-12-02T00:00:00.000Z',
                    competitionEnd: '2026-12-20T00:00:00.000Z',
                  },
                },
              ],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    const viewLink = await screen.findByRole('link', { name: 'View Submission' });
    expect(viewLink).toHaveAttribute('href', '/competitions/winter-open/submission');
  });

  it('shows Judging Workspace link on PUBLISHED competitions only for JUDGE users with competition:view_assigned', async () => {
    mockCompetitionDetailFetch({
      authUser: {
        id: 'judge_1',
        fullName: 'Ada Lovelace',
        email: 'ada@judges.test',
        role: 'JUDGE',
        roles: ['JUDGE'],
        permissions: ['competition:view_assigned'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetitionDetails({ status: 'PUBLISHED' }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const { unmount } = render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    const judgingLink = await screen.findByRole('link', { name: 'Judging Workspace' });
    expect(judgingLink).toHaveAttribute('href', '/competitions/winter-open/judging');
    unmount();
    vi.restoreAllMocks();

    mockCompetitionDetailFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetitionDetails({ status: 'PUBLISHED' }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { individualRegistrations: [], teamMemberships: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <PublicCompetitionDetailView slug="winter-open" />
      </AuthProvider>,
    );

    await screen.findByText('Winter Open');
    expect(screen.queryByRole('link', { name: 'Judging Workspace' })).not.toBeInTheDocument();
  });
});
