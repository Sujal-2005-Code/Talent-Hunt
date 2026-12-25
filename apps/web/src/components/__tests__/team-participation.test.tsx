import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { TeamParticipationManager } from '@/components/competitions/team-participation-manager';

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

function makeCompetition(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: 'comp_team_1',
    slug: 'winter-team-open',
    title: 'Winter Team Open',
    description: 'Team competition.',
    rules: 'Original team entry.',
    status: 'PUBLISHED',
    participationMode: 'TEAM',
    minTeamSize: 2,
    maxTeamSize: 4,
    maxParticipants: 50,
    registrationStart: new Date(now - 2 * 86_400_000).toISOString(),
    registrationEnd: new Date(now + 4 * 86_400_000).toISOString(),
    competitionStart: new Date(now + 1 * 86_400_000).toISOString(),
    submissionEnd: new Date(now + 8 * 86_400_000).toISOString(),
    judgingStart: new Date(now + 9 * 86_400_000).toISOString(),
    judgingEnd: new Date(now + 12 * 86_400_000).toISOString(),
    competitionEnd: new Date(now + 13 * 86_400_000).toISOString(),
    publishedAt: new Date(now - 2 * 86_400_000).toISOString(),
    phase: 'REGISTRATION_OPEN',
    category: null,
    bannerMedia: null,
    eligibleSkills: [],
    ...overrides,
  };
}

function mockTeamWorkspaceFetch(options: {
  authUser: AuthUser | null;
  onDetail?: () => Response | Promise<Response>;
  onMyRegistrations?: () => Response | Promise<Response>;
  onCreateTeam?: (init?: RequestInit) => Response | Promise<Response>;
  onGetTeam?: (url: string) => Response | Promise<Response>;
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
          timestamp: '2026-12-25T11:20:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/competitions/me/registrations')) {
      if (!options.onMyRegistrations) throw new Error('Unexpected registrations fetch');
      return options.onMyRegistrations();
    }
    if (url.endsWith('/teams') && init?.method === 'POST') {
      if (!options.onCreateTeam) throw new Error('Unexpected createTeam fetch');
      return options.onCreateTeam(init);
    }
    if (url.includes('/teams/') && init?.method === 'GET') {
      if (!options.onGetTeam) throw new Error(`Unexpected getTeam fetch: ${url}`);
      return options.onGetTeam(url);
    }
    if (url.includes('/api/competitions/')) {
      if (!options.onDetail) throw new Error(`Unexpected detail fetch: ${url}`);
      return options.onDetail();
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  });
}

describe('Team Creation & Roster Workspace (/competitions/[slug]/team)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without fetching registrations or team details', async () => {
    const anonFetch = mockTeamWorkspaceFetch({ authUser: null });
    const { unmount } = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Authentication required')).toBeInTheDocument();
    expect(anonFetch.mock.calls.some(([u]) => String(u).includes('/teams'))).toBe(false);
    unmount();
    vi.restoreAllMocks();

    const judgeFetch = mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ role: 'JUDGE', roles: ['JUDGE'], permissions: [] }),
    });
    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(judgeFetch.mock.calls.some(([u]) => String(u).includes('/teams'))).toBe(false);
  });

  it('enforces eligibility for INDIVIDUAL mode, closed deadline, and active individual registration in BOTH mode', async () => {
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ participationMode: 'INDIVIDUAL' }) },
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

    const indivRender = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Team participation unavailable')).toBeInTheDocument();
    indivRender.unmount();
    vi.restoreAllMocks();

    // Closed registration deadline
    const pastEnd = new Date(Date.now() - 60_000).toISOString();
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ registrationEnd: pastEnd }) },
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

    const closedRender = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Team creation closed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create Team' })).not.toBeInTheDocument();
    closedRender.unmount();
    vi.restoreAllMocks();

    // Active individual registration in BOTH competition
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ participationMode: 'BOTH' }) },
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
                  registeredAt: '2026-12-24T00:00:00.000Z',
                  withdrawnAt: null,
                  withdrawalReason: null,
                  competition: {
                    id: 'comp_team_1',
                    slug: 'winter-team-open',
                    title: 'Winter Team Open',
                    participationMode: 'BOTH',
                    status: 'PUBLISHED',
                    phase: 'REGISTRATION_OPEN',
                    registrationStart: '2026-12-20T00:00:00.000Z',
                    registrationEnd: '2026-12-30T00:00:00.000Z',
                    competitionStart: '2026-12-25T00:00:00.000Z',
                    competitionEnd: '2027-01-05T00:00:00.000Z',
                  },
                },
              ],
              teamMemberships: [],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Individual registration active')).toBeInTheDocument();
  });

  it('validates team name, displays server errors, creates team, and refreshes into accepted roster + pending capacity', async () => {
    const user = userEvent.setup();
    let createdTeam = false;
    let createAttempt = 0;

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(JSON.stringify({ success: true, data: { competition: makeCompetition() } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: createdTeam
                ? [
                    {
                      id: 'tm_leader',
                      role: 'LEADER',
                      status: 'ACCEPTED',
                      respondedAt: '2026-12-25T11:20:00.000Z',
                      team: {
                        id: 'team_created_1',
                        name: 'Nova Collective',
                        status: 'FORMING',
                        competition: {
                          id: 'comp_team_1',
                          slug: 'winter-team-open',
                          title: 'Winter Team Open',
                        },
                      },
                    },
                  ]
                : [],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onCreateTeam: () => {
        createAttempt += 1;
        if (createAttempt === 1) {
          return new Response(
            JSON.stringify({ message: 'A team with this name already exists.' }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
        createdTeam = true;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_created_1',
                competitionId: 'comp_team_1',
                name: 'Nova Collective',
                leaderId: 'talent_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T11:20:00.000Z',
              },
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onGetTeam: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_created_1',
                competitionId: 'comp_team_1',
                name: 'Nova Collective',
                leaderId: 'talent_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T11:20:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: [
                {
                  id: 'tm_leader',
                  teamId: 'team_created_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T11:20:00.000Z',
                  respondedAt: '2026-12-25T11:20:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_1', username: 'talent1', displayName: 'Talent One' },
                },
              ],
              pendingInvites: [
                {
                  id: 'tm_inv_1',
                  teamId: 'team_created_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_2',
                  role: 'MEMBER',
                  status: 'INVITED',
                  invitedAt: '2026-12-25T11:21:00.000Z',
                  respondedAt: null,
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_2', username: 'talent2', displayName: 'Talent Two' },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    const input = await screen.findByLabelText(/Team name/);
    await user.type(input, 'A');
    await user.click(screen.getByRole('button', { name: 'Create Team' }));
    expect(screen.getByText('Team name must be at least 2 characters.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'Nova Collective');
    await user.click(screen.getByRole('button', { name: 'Create Team' }));
    expect(await screen.findByText('A team with this name already exists.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create Team' }));
    expect(await screen.findByText('Team "Nova Collective" created.')).toBeInTheDocument();
    expect(
      screen.getByText('Reserved capacity: 2 / 4 (1 accepted, 1 pending)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Talent One (@talent1)')).toBeInTheDocument();
    expect(screen.getByText('Talent Two (@talent2)')).toBeInTheDocument();
    expect(screen.getByText('LEADER')).toBeInTheDocument();
  });

  it('does not expose member-only roster data to INVITED viewers', async () => {
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(JSON.stringify({ success: true, data: { competition: makeCompetition() } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [],
              incomingTeamInvitations: [
                {
                  id: 'inv_1',
                  role: 'MEMBER',
                  status: 'INVITED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_inv_1',
                    name: 'Invited Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                      registrationEnd: new Date(Date.now() + 86_400_000).toISOString(),
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetTeam: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_inv_1',
                competitionId: 'comp_team_1',
                name: 'Invited Squad',
                leaderId: 'leader_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T09:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'INVITED',
              myInvitation: {
                id: 'inv_1',
                teamId: 'team_inv_1',
                competitionId: 'comp_team_1',
                userId: 'talent_1',
                role: 'MEMBER',
                status: 'INVITED',
                invitedAt: '2026-12-25T10:00:00.000Z',
                respondedAt: null,
                leftAt: null,
                removedAt: null,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Invited Squad')).toBeInTheDocument();
    expect(screen.queryByText('Accepted Roster')).not.toBeInTheDocument();
    expect(screen.queryByText('Pending Invitations')).not.toBeInTheDocument();
    expect(screen.queryByText(/Reserved capacity/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Respond in My Registrations' })).toHaveAttribute(
      'href',
      '/competitions/registrations',
    );
  });
});
