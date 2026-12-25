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
  onInvite?: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onRevoke?: (url: string) => Response | Promise<Response>;
  onRegister?: (url: string) => Response | Promise<Response>;
  onWithdraw?: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onLeave?: (url: string) => Response | Promise<Response>;
  onRemoveMember?: (url: string) => Response | Promise<Response>;
  onTransferLeadership?: (url: string, init?: RequestInit) => Response | Promise<Response>;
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
    if (url.endsWith('/invites') && init?.method === 'POST') {
      if (!options.onInvite) throw new Error(`Unexpected invite fetch: ${url}`);
      return options.onInvite(url, init);
    }
    if (url.includes('/invites/') && init?.method === 'DELETE') {
      if (!options.onRevoke) throw new Error(`Unexpected revoke fetch: ${url}`);
      return options.onRevoke(url);
    }
    if (url.endsWith('/register') && init?.method === 'POST') {
      if (!options.onRegister) throw new Error(`Unexpected register fetch: ${url}`);
      return options.onRegister(url);
    }
    if (url.endsWith('/withdraw') && init?.method === 'POST') {
      if (!options.onWithdraw) throw new Error(`Unexpected withdraw fetch: ${url}`);
      return options.onWithdraw(url, init);
    }
    if (url.endsWith('/leave') && init?.method === 'POST') {
      if (!options.onLeave) throw new Error(`Unexpected leave fetch: ${url}`);
      return options.onLeave(url);
    }
    if (url.includes('/members/') && init?.method === 'DELETE') {
      if (!options.onRemoveMember) throw new Error(`Unexpected removeMember fetch: ${url}`);
      return options.onRemoveMember(url);
    }
    if (url.endsWith('/transfer-leadership') && init?.method === 'POST') {
      if (!options.onTransferLeadership) throw new Error(`Unexpected transfer fetch: ${url}`);
      return options.onTransferLeadership(url, init);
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

  it('supports leader invite validation, capacity limit, duplicate-click prevention, revoke by memberId, and stale-invite refresh', async () => {
    const user = userEvent.setup();
    let resolveInvite: ((res: Response) => void) | null = null;
    let revokeUrlCaptured: string | undefined;
    let revokeAttempt = 0;

    let pendingInvites: Array<Record<string, unknown>> = [];

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ minTeamSize: 2, maxTeamSize: 2 }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Leader Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Leader Squad',
                leaderId: 'talent_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 2,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: [
                {
                  id: 'tm_leader',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_1', username: 'leader1', displayName: 'Leader One' },
                },
              ],
              pendingInvites,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onInvite: () =>
        new Promise<Response>((resolve) => {
          resolveInvite = resolve;
        }),
      onRevoke: (url) => {
        revokeUrlCaptured = url;
        revokeAttempt += 1;
        if (revokeAttempt === 1) {
          pendingInvites = [];
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                member: {
                  id: 'member_inv_99',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'user_2',
                  role: 'MEMBER',
                  status: 'REMOVED',
                  invitedAt: '2026-12-25T11:00:00.000Z',
                  respondedAt: null,
                  leftAt: null,
                  removedAt: '2026-12-25T11:05:00.000Z',
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        pendingInvites = [];
        return new Response(JSON.stringify({ message: 'Pending team invitation not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    const inviteInput = await screen.findByLabelText('Invite member by username');
    await user.type(inviteInput, 'ab!');
    await user.click(screen.getByRole('button', { name: 'Send Invite' }));
    expect(
      screen.getByText(
        'Username must be 3–30 characters using lowercase letters, numbers, and underscores.',
      ),
    ).toBeInTheDocument();

    await user.clear(inviteInput);
    await user.type(inviteInput, 'Valid_User2');
    await user.click(screen.getByRole('button', { name: 'Send Invite' }));
    expect(screen.getByRole('button', { name: 'Inviting...' })).toBeDisabled();

    pendingInvites = [
      {
        id: 'member_inv_99',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'user_2',
        role: 'MEMBER',
        status: 'INVITED',
        invitedAt: '2026-12-25T11:00:00.000Z',
        respondedAt: null,
        leftAt: null,
        removedAt: null,
        user: { id: 'user_2', username: 'valid_user2', displayName: 'Valid User Two' },
      },
    ];
    resolveInvite!(
      new Response(
        JSON.stringify({
          success: true,
          data: { member: pendingInvites[0] },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(await screen.findByText('Invitation sent to @valid_user2.')).toBeInTheDocument();
    expect(
      screen.getByText('Reserved capacity: 2 / 2 (1 accepted, 1 pending)'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Team capacity is full/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send Invite' })).toBeDisabled();

    // Revoke by memberId (not userId), freeing capacity
    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(await screen.findByText('Pending invitation revoked.')).toBeInTheDocument();
    expect(revokeUrlCaptured).toContain('/invites/member_inv_99');
    expect(revokeUrlCaptured).not.toContain('/invites/user_2');
    expect(
      screen.getByText('Reserved capacity: 1 / 2 (1 accepted, 0 pending)'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send Invite' })).toBeEnabled();
  });

  it('refreshes team details and registrations on stale-invite revoke conflict', async () => {
    const user = userEvent.setup();
    let getTeamCount = 0;
    let pendingInvites = [
      {
        id: 'member_stale_1',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'user_2',
        role: 'MEMBER',
        status: 'INVITED',
        invitedAt: '2026-12-25T11:00:00.000Z',
        respondedAt: null,
        leftAt: null,
        removedAt: null,
        user: { id: 'user_2', username: 'user2', displayName: 'User Two' },
      },
    ];

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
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
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Leader Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetTeam: () => {
        getTeamCount += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Leader Squad',
                leaderId: 'talent_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: [],
              pendingInvites,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onRevoke: () => {
        pendingInvites = [];
        return new Response(JSON.stringify({ message: 'Pending team invitation not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Revoke' }));
    expect(await screen.findByText('Pending team invitation not found.')).toBeInTheDocument();
    expect(await screen.findByText('No pending invitations.')).toBeInTheDocument();
    expect(getTeamCount).toBe(2);
  });

  it('hides invite and revoke controls for non-leader members and after registrationEnd', async () => {
    // 1) Non-leader ACCEPTED member
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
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
              teamMemberships: [
                {
                  id: 'tm_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Member Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Member Squad',
                leaderId: 'leader_other',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: [],
              pendingInvites: [
                {
                  id: 'inv_pending_1',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'u_other',
                  role: 'MEMBER',
                  status: 'INVITED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: null,
                  leftAt: null,
                  removedAt: null,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const memberRender = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Member Squad')).toBeInTheDocument();
    expect(screen.queryByLabelText('Invite member by username')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
    memberRender.unmount();
    vi.restoreAllMocks();

    // 2) Leader after registrationEnd
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                registrationEnd: new Date(Date.now() - 60_000).toISOString(),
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
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Closed Window Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Closed Window Squad',
                leaderId: 'talent_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: [],
              pendingInvites: [
                {
                  id: 'inv_pending_2',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'u_other',
                  role: 'MEMBER',
                  status: 'INVITED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: null,
                  leftAt: null,
                  removedAt: null,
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
    expect(await screen.findByText('Closed Window Squad')).toBeInTheDocument();
    expect(screen.queryByLabelText('Invite member by username')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
  });

  it('blocks registration when only pending invites meet minTeamSize, then registers and withdraws with confirmation, reason preservation, and refresh', async () => {
    const user = userEvent.setup();
    let teamStatus: 'FORMING' | 'REGISTERED' | 'WITHDRAWN' = 'FORMING';
    let acceptedCount = 1;
    let resolveRegister: ((res: Response) => void) | null = null;
    let withdrawAttempt = 0;
    let capturedWithdrawBody: string | undefined;

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ minTeamSize: 2, maxTeamSize: 4 }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Reg Squad',
                    status: teamStatus,
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetTeam: () => {
        const acceptedMembers = [
          {
            id: 'tm_leader',
            teamId: 'team_1',
            competitionId: 'comp_team_1',
            userId: 'talent_1',
            role: 'LEADER',
            status: 'ACCEPTED',
            invitedAt: '2026-12-25T10:00:00.000Z',
            respondedAt: '2026-12-25T10:00:00.000Z',
            leftAt: null,
            removedAt: null,
            user: { id: 'talent_1', username: 'leader1', displayName: 'Leader One' },
          },
          ...(acceptedCount >= 2
            ? [
                {
                  id: 'tm_member_2',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_2',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:10:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_2', username: 'member2', displayName: 'Member Two' },
                },
              ]
            : []),
        ];
        const pendingInvites =
          acceptedCount === 1
            ? [
                {
                  id: 'tm_inv_2',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_2',
                  role: 'MEMBER',
                  status: 'INVITED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: null,
                  leftAt: null,
                  removedAt: null,
                },
              ]
            : [];

        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Reg Squad',
                leaderId: 'talent_1',
                status: teamStatus,
                registeredAt: teamStatus === 'REGISTERED' ? '2026-12-25T11:30:00.000Z' : null,
                withdrawnAt: teamStatus === 'WITHDRAWN' ? '2026-12-25T11:35:00.000Z' : null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers,
              pendingInvites,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onRegister: () =>
        new Promise<Response>((resolve) => {
          resolveRegister = resolve;
        }),
      onWithdraw: (_url, init) => {
        withdrawAttempt += 1;
        capturedWithdrawBody = typeof init?.body === 'string' ? init.body : undefined;
        if (withdrawAttempt === 1) {
          return new Response(JSON.stringify({ message: 'Temporary error withdrawing team.' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        teamStatus = 'WITHDRAWN';
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Reg Squad',
                leaderId: 'talent_1',
                status: 'WITHDRAWN',
                registeredAt: '2026-12-25T11:30:00.000Z',
                withdrawnAt: '2026-12-25T11:35:00.000Z',
                createdAt: '2026-12-25T10:00:00.000Z',
              },
              registration: {
                id: 'reg_team_1',
                competitionId: 'comp_team_1',
                teamId: 'team_1',
                registrationType: 'TEAM',
                status: 'WITHDRAWN',
                registeredAt: '2026-12-25T11:30:00.000Z',
                withdrawnAt: '2026-12-25T11:35:00.000Z',
                withdrawalReason: 'Schedule conflict',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    // 1) 1 accepted + 1 pending -> Register Team disabled with explanation
    const firstRender = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );
    expect(
      await screen.findByText(
        'At least 2 accepted members are required to register (pending invitations do not count).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register Team' })).toBeDisabled();
    firstRender.unmount();

    // 2) 2 accepted -> Register Team enabled, pending disable, transitions to REGISTERED
    acceptedCount = 2;
    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    const regBtn = await screen.findByRole('button', { name: 'Register Team' });
    expect(regBtn).toBeEnabled();
    await user.click(regBtn);
    expect(screen.getByRole('button', { name: 'Registering Team...' })).toBeDisabled();

    teamStatus = 'REGISTERED';
    resolveRegister!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            team: {
              id: 'team_1',
              competitionId: 'comp_team_1',
              name: 'Reg Squad',
              leaderId: 'talent_1',
              status: 'REGISTERED',
              registeredAt: '2026-12-25T11:30:00.000Z',
              withdrawnAt: null,
              createdAt: '2026-12-25T10:00:00.000Z',
            },
            registration: {
              id: 'reg_team_1',
              competitionId: 'comp_team_1',
              teamId: 'team_1',
              registrationType: 'TEAM',
              status: 'REGISTERED',
              registeredAt: '2026-12-25T11:30:00.000Z',
              withdrawnAt: null,
              withdrawalReason: null,
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText('Team "Reg Squad" is now registered for this competition.'),
    ).toBeInTheDocument();

    // 3) Withdraw with confirmation + failed attempt preserves reason -> retry succeeds
    await user.click(screen.getByRole('button', { name: 'Withdraw Team' }));
    await user.type(screen.getByLabelText(/Withdrawal reason/), '  Schedule conflict  ');
    await user.click(screen.getByRole('button', { name: 'Confirm Withdrawal' }));

    expect(await screen.findByText('Temporary error withdrawing team.')).toBeInTheDocument();

    // Reopen dialog -> reason was preserved
    await user.click(screen.getByRole('button', { name: 'Withdraw Team' }));
    expect(screen.getByLabelText(/Withdrawal reason/)).toHaveValue('  Schedule conflict  ');
    await user.click(screen.getByRole('button', { name: 'Confirm Withdrawal' }));

    expect(await screen.findByText('Team "Reg Squad" has been withdrawn.')).toBeInTheDocument();
    expect(capturedWithdrawBody).toBe(JSON.stringify({ reason: 'Schedule conflict' }));
    expect(
      screen.getByText('This team has been withdrawn and cannot register again.'),
    ).toBeInTheDocument();
  });

  it('hides registration and withdrawal controls from non-leaders and hides withdraw after registrationEnd', async () => {
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                registrationEnd: new Date(Date.now() - 60_000).toISOString(),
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
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Past Deadline Registered',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Past Deadline Registered',
                leaderId: 'talent_1',
                status: 'REGISTERED',
                registeredAt: '2026-12-24T10:00:00.000Z',
                withdrawnAt: null,
                createdAt: '2026-12-24T09:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: [],
              pendingInvites: [],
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

    expect(
      await screen.findByText('Withdrawal is closed after the registration deadline.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw Team' })).not.toBeInTheDocument();
  });

  it('allows non-leader accepted member to leave team with confirmation and refreshes without re-fetching team detail', async () => {
    const user = userEvent.setup();
    let leftTeam = false;
    let getTeamCount = 0;

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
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
              teamMemberships: leftTeam
                ? []
                : [
                    {
                      id: 'tm_member',
                      role: 'MEMBER',
                      status: 'ACCEPTED',
                      respondedAt: '2026-12-25T10:00:00.000Z',
                      team: {
                        id: 'team_1',
                        name: 'Leaveable Squad',
                        status: 'FORMING',
                        competition: {
                          id: 'comp_team_1',
                          slug: 'winter-team-open',
                          title: 'Winter Team Open',
                        },
                      },
                    },
                  ],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetTeam: () => {
        getTeamCount += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Leaveable Squad',
                leaderId: 'leader_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'leader_1', username: 'leader1', displayName: 'Leader One' },
                },
                {
                  id: 'tm_member',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_member', username: 'member1', displayName: 'Member One' },
                },
              ],
              pendingInvites: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onLeave: () => {
        leftTeam = true;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              member: {
                id: 'tm_member',
                teamId: 'team_1',
                competitionId: 'comp_team_1',
                userId: 'talent_member',
                role: 'MEMBER',
                status: 'LEFT',
                invitedAt: '2026-12-25T10:05:00.000Z',
                respondedAt: '2026-12-25T10:06:00.000Z',
                leftAt: '2026-12-25T11:40:00.000Z',
                removedAt: null,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Leave Team' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Leave' }));

    expect(await screen.findByText('You have left team "Leaveable Squad".')).toBeInTheDocument();
    expect(await screen.findByText('Create Competition Team')).toBeInTheDocument();
    expect(getTeamCount).toBe(1);
  });

  it('supports leader remove member, stale-member refresh, leadership transfer role swap, and hides controls on REGISTERED or expired teams', async () => {
    const user = userEvent.setup();
    let leaderId = 'talent_1';
    let removeAttempt = 0;
    let members = [
      {
        id: 'tm_1',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'talent_1',
        role: 'LEADER',
        status: 'ACCEPTED',
        invitedAt: '2026-12-25T10:00:00.000Z',
        respondedAt: '2026-12-25T10:00:00.000Z',
        leftAt: null,
        removedAt: null,
        user: { id: 'talent_1', username: 'leader1', displayName: 'Leader One' },
      },
      {
        id: 'tm_2',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'talent_2',
        role: 'MEMBER',
        status: 'ACCEPTED',
        invitedAt: '2026-12-25T10:05:00.000Z',
        respondedAt: '2026-12-25T10:06:00.000Z',
        leftAt: null,
        removedAt: null,
        user: { id: 'talent_2', username: 'member2', displayName: 'Member Two' },
      },
      {
        id: 'tm_3',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'talent_3',
        role: 'MEMBER',
        status: 'ACCEPTED',
        invitedAt: '2026-12-25T10:07:00.000Z',
        respondedAt: '2026-12-25T10:08:00.000Z',
        leftAt: null,
        removedAt: null,
        user: { id: 'talent_3', username: 'member3', displayName: 'Member Three' },
      },
    ];

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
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
              teamMemberships: [
                {
                  id: 'tm_1',
                  role: leaderId === 'talent_1' ? 'LEADER' : 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Roster Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Roster Squad',
                leaderId,
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: members,
              pendingInvites: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onRemoveMember: () => {
        removeAttempt += 1;
        if (removeAttempt === 1) {
          members = members.filter((m) => m.userId !== 'talent_2');
          return new Response(JSON.stringify({ message: 'Accepted team member not found.' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        members = members.filter((m) => m.userId !== 'talent_3');
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              member: {
                id: 'tm_3',
                teamId: 'team_1',
                competitionId: 'comp_team_1',
                userId: 'talent_3',
                role: 'MEMBER',
                status: 'REMOVED',
                invitedAt: '2026-12-25T10:07:00.000Z',
                respondedAt: '2026-12-25T10:08:00.000Z',
                leftAt: null,
                removedAt: '2026-12-25T11:42:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onTransferLeadership: () => {
        leaderId = 'talent_3';
        members = members.map((m) => ({
          ...m,
          role: m.userId === 'talent_3' ? 'LEADER' : 'MEMBER',
        }));
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Roster Squad',
                leaderId: 'talent_3',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const firstRender = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    // 1) Stale remove returns 404 -> preserves error and refreshes roster
    const removeButtons = await screen.findAllByRole('button', { name: 'Remove Member' });
    await user.click(removeButtons[0]!);
    expect(screen.getByText('Remove Member Two (@member2) from this team?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Removal' }));

    expect(await screen.findByText('Accepted team member not found.')).toBeInTheDocument();
    expect(screen.queryByText('Member Two (@member2)')).not.toBeInTheDocument();

    // 2) Transfer leadership to Member Three -> role swaps and former leader sees Leave Team
    await user.click(screen.getByRole('button', { name: 'Transfer Leadership' }));
    expect(
      screen.getByText(/Transfer team leadership to Member Three \(@member3\)\?/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Transfer' }));

    expect(
      await screen.findByText('Leadership transferred to Member Three (@member3).'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer Leadership' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave Team' })).toBeInTheDocument();
    firstRender.unmount();
    vi.restoreAllMocks();

    // 3) REGISTERED team hides all roster management controls
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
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
              teamMemberships: [
                {
                  id: 'tm_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Registered Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Registered Squad',
                leaderId: 'talent_1',
                status: 'REGISTERED',
                registeredAt: '2026-12-25T11:00:00.000Z',
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: members,
              pendingInvites: [],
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
    expect(await screen.findByText('Registered Squad')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer Leadership' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave Team' })).not.toBeInTheDocument();
  });

  it('allows non-leader accepted member to leave team with confirmation and refreshes without re-fetching team detail', async () => {
    const user = userEvent.setup();
    let leftTeam = false;
    let getTeamCount = 0;

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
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
              teamMemberships: leftTeam
                ? []
                : [
                    {
                      id: 'tm_member',
                      role: 'MEMBER',
                      status: 'ACCEPTED',
                      respondedAt: '2026-12-25T10:00:00.000Z',
                      team: {
                        id: 'team_1',
                        name: 'Leaveable Squad',
                        status: 'FORMING',
                        competition: {
                          id: 'comp_team_1',
                          slug: 'winter-team-open',
                          title: 'Winter Team Open',
                        },
                      },
                    },
                  ],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetTeam: () => {
        getTeamCount += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Leaveable Squad',
                leaderId: 'leader_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'leader_1', username: 'leader1', displayName: 'Leader One' },
                },
                {
                  id: 'tm_member',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_member', username: 'member1', displayName: 'Member One' },
                },
              ],
              pendingInvites: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onLeave: () => {
        leftTeam = true;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              member: {
                id: 'tm_member',
                teamId: 'team_1',
                competitionId: 'comp_team_1',
                userId: 'talent_member',
                role: 'MEMBER',
                status: 'LEFT',
                invitedAt: '2026-12-25T10:05:00.000Z',
                respondedAt: '2026-12-25T10:06:00.000Z',
                leftAt: '2026-12-25T11:40:00.000Z',
                removedAt: null,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Leave Team' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Leave' }));

    expect(await screen.findByText('You have left team "Leaveable Squad".')).toBeInTheDocument();
    expect(await screen.findByText('Create Competition Team')).toBeInTheDocument();
    expect(getTeamCount).toBe(1);
  });

  it('supports leader remove member, stale-member refresh, leadership transfer role swap, and hides controls on REGISTERED or expired teams', async () => {
    const user = userEvent.setup();
    let leaderId = 'talent_1';
    let removeAttempt = 0;
    let members = [
      {
        id: 'tm_1',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'talent_1',
        role: 'LEADER',
        status: 'ACCEPTED',
        invitedAt: '2026-12-25T10:00:00.000Z',
        respondedAt: '2026-12-25T10:00:00.000Z',
        leftAt: null,
        removedAt: null,
        user: { id: 'talent_1', username: 'leader1', displayName: 'Leader One' },
      },
      {
        id: 'tm_2',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'talent_2',
        role: 'MEMBER',
        status: 'ACCEPTED',
        invitedAt: '2026-12-25T10:05:00.000Z',
        respondedAt: '2026-12-25T10:06:00.000Z',
        leftAt: null,
        removedAt: null,
        user: { id: 'talent_2', username: 'member2', displayName: 'Member Two' },
      },
      {
        id: 'tm_3',
        teamId: 'team_1',
        competitionId: 'comp_team_1',
        userId: 'talent_3',
        role: 'MEMBER',
        status: 'ACCEPTED',
        invitedAt: '2026-12-25T10:07:00.000Z',
        respondedAt: '2026-12-25T10:08:00.000Z',
        leftAt: null,
        removedAt: null,
        user: { id: 'talent_3', username: 'member3', displayName: 'Member Three' },
      },
    ];

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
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
              teamMemberships: [
                {
                  id: 'tm_1',
                  role: leaderId === 'talent_1' ? 'LEADER' : 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Roster Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Roster Squad',
                leaderId,
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: members,
              pendingInvites: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onRemoveMember: () => {
        removeAttempt += 1;
        if (removeAttempt === 1) {
          members = members.filter((m) => m.userId !== 'talent_2');
          return new Response(JSON.stringify({ message: 'Accepted team member not found.' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        members = members.filter((m) => m.userId !== 'talent_3');
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              member: {
                id: 'tm_3',
                teamId: 'team_1',
                competitionId: 'comp_team_1',
                userId: 'talent_3',
                role: 'MEMBER',
                status: 'REMOVED',
                invitedAt: '2026-12-25T10:07:00.000Z',
                respondedAt: '2026-12-25T10:08:00.000Z',
                leftAt: null,
                removedAt: '2026-12-25T11:42:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onTransferLeadership: () => {
        leaderId = 'talent_3';
        members = members.map((m) => ({
          ...m,
          role: m.userId === 'talent_3' ? 'LEADER' : 'MEMBER',
        }));
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Roster Squad',
                leaderId: 'talent_3',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const firstRender = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    // 1) Stale remove returns 404 -> preserves error and refreshes roster
    const removeButtons = await screen.findAllByRole('button', { name: 'Remove Member' });
    await user.click(removeButtons[0]!);
    expect(screen.getByText('Remove Member Two (@member2) from this team?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Removal' }));

    expect(await screen.findByText('Accepted team member not found.')).toBeInTheDocument();
    expect(screen.queryByText('Member Two (@member2)')).not.toBeInTheDocument();

    // 2) Transfer leadership to Member Three -> role swaps and former leader sees Leave Team
    await user.click(screen.getByRole('button', { name: 'Transfer Leadership' }));
    expect(
      screen.getByText(/Transfer team leadership to Member Three \(@member3\)\?/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Transfer' }));

    expect(
      await screen.findByText('Leadership transferred to Member Three (@member3).'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer Leadership' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave Team' })).toBeInTheDocument();
    firstRender.unmount();
    vi.restoreAllMocks();

    // 3) REGISTERED team hides all roster management controls
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_1' }),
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
              teamMemberships: [
                {
                  id: 'tm_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Registered Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Registered Squad',
                leaderId: 'talent_1',
                status: 'REGISTERED',
                registeredAt: '2026-12-25T11:00:00.000Z',
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
                competition: {
                  id: 'comp_team_1',
                  slug: 'winter-team-open',
                  title: 'Winter Team Open',
                  minTeamSize: 2,
                  maxTeamSize: 4,
                },
              },
              viewerAccess: 'MEMBER',
              acceptedMembers: members,
              pendingInvites: [],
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
    expect(await screen.findByText('Registered Squad')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer Leadership' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave Team' })).not.toBeInTheDocument();
  });

  it('hides roster management controls for FORMING teams after registrationEnd', async () => {
    const pastEnd = new Date(Date.now() - 60_000).toISOString();
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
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
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Expired Forming Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Expired Forming Squad',
                leaderId: 'leader_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
                {
                  id: 'tm_member',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
              ],
              pendingInvites: [],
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

    expect(await screen.findByText('Expired Forming Squad')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer Leadership' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave Team' })).not.toBeInTheDocument();
  });

  it('hides roster management controls for FORMING teams after registrationEnd', async () => {
    const pastEnd = new Date(Date.now() - 60_000).toISOString();
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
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
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Expired Forming Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Expired Forming Squad',
                leaderId: 'leader_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
                {
                  id: 'tm_member',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
              ],
              pendingInvites: [],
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

    expect(await screen.findByText('Expired Forming Squad')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer Leadership' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave Team' })).not.toBeInTheDocument();
  });

  it('shows Manage Team Submission link on REGISTERED teams for accepted members and hides it on FORMING teams', async () => {
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition() },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Registered Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Registered Squad',
                leaderId: 'leader_1',
                status: 'REGISTERED',
                registeredAt: '2026-12-25T11:00:00.000Z',
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
                {
                  id: 'tm_member',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
              ],
              pendingInvites: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const { unmount } = render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    const submissionLink = await screen.findByRole('link', { name: 'Manage Team Submission' });
    expect(submissionLink).toHaveAttribute('href', '/competitions/winter-team-open/submission');
    unmount();
    vi.restoreAllMocks();

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'leader_1' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition() },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_2',
                    name: 'Forming Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_2',
                competitionId: 'comp_team_1',
                name: 'Forming Squad',
                leaderId: 'leader_1',
                status: 'FORMING',
                registeredAt: null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_2',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
              ],
              pendingInvites: [],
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

    expect(await screen.findByText('Forming Squad')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Manage Team Submission' })).not.toBeInTheDocument();
  });

  it('refreshes the workspace and keeps the conflict notice visible when leader member removal returns 409', async () => {
    const user = userEvent.setup();
    let registrationsCalls = 0;
    let teamDetailCalls = 0;
    let currentStatus: 'FORMING' | 'REGISTERED' = 'FORMING';

    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'leader_1' }),
      onDetail: () =>
        new Response(JSON.stringify({ success: true, data: { competition: makeCompetition() } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onMyRegistrations: () => {
        registrationsCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Conflict Squad',
                    status: currentStatus,
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onGetTeam: () => {
        teamDetailCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              team: {
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Conflict Squad',
                leaderId: 'leader_1',
                status: currentStatus,
                registeredAt: currentStatus === 'REGISTERED' ? '2026-12-25T11:00:00.000Z' : null,
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'leader_1', username: 'leader1', displayName: 'Leader One' },
                },
                {
                  id: 'tm_member_2',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_2',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                  user: { id: 'talent_2', username: 'member2', displayName: 'Member Two' },
                },
              ],
              pendingInvites: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onRemoveMember: () => {
        currentStatus = 'REGISTERED';
        return new Response(
          JSON.stringify({ message: 'Team status changed before member removal.' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <TeamParticipationManager slug="winter-team-open" />
      </AuthProvider>,
    );

    const removeButton = await screen.findByRole('button', { name: 'Remove Member' });
    expect(registrationsCalls).toBe(1);
    expect(teamDetailCalls).toBe(1);

    await user.click(removeButton);
    expect(screen.getByText('Remove Member Two (@member2) from this team?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Removal' }));

    expect(await screen.findByRole('link', { name: 'Manage Team Submission' })).toBeInTheDocument();
    expect(registrationsCalls).toBe(2);
    expect(teamDetailCalls).toBe(2);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Team status changed before member removal.',
    );
    expect(screen.queryByRole('button', { name: 'Remove Member' })).not.toBeInTheDocument();
  });

  it('shows View Submission link on REGISTERED teams when competition is COMPLETED', async () => {
    mockTeamWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ status: 'COMPLETED', phase: 'COMPLETED' }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Completed Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_team_1',
                      slug: 'winter-team-open',
                      title: 'Winter Team Open',
                    },
                  },
                },
              ],
              incomingTeamInvitations: [],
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
                id: 'team_1',
                competitionId: 'comp_team_1',
                name: 'Completed Squad',
                leaderId: 'leader_1',
                status: 'REGISTERED',
                registeredAt: '2026-12-25T11:00:00.000Z',
                withdrawnAt: null,
                createdAt: '2026-12-25T10:00:00.000Z',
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
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'leader_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:00:00.000Z',
                  respondedAt: '2026-12-25T10:00:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
                {
                  id: 'tm_member',
                  teamId: 'team_1',
                  competitionId: 'comp_team_1',
                  userId: 'talent_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  invitedAt: '2026-12-25T10:05:00.000Z',
                  respondedAt: '2026-12-25T10:06:00.000Z',
                  leftAt: null,
                  removedAt: null,
                },
              ],
              pendingInvites: [],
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

    const viewLink = await screen.findByRole('link', { name: 'View Submission' });
    expect(viewLink).toHaveAttribute('href', '/competitions/winter-team-open/submission');
  });
});
