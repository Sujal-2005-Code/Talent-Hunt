import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { MyRegistrationsView } from '@/components/competitions/my-registrations-view';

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

function makeInvitation(overrides: Record<string, unknown> = {}) {
  const futureDeadline = new Date(Date.now() + 2 * 86_400_000).toISOString();
  return {
    id: 'inv_1',
    role: 'MEMBER',
    status: 'INVITED',
    invitedAt: '2026-12-24T10:00:00.000Z',
    team: {
      id: 'team_1',
      name: 'Alpha Squad',
      status: 'FORMING',
      competition: {
        id: 'comp_1',
        slug: 'winter-team-open',
        title: 'Winter Team Open',
        registrationEnd: futureDeadline,
      },
    },
    ...overrides,
  };
}

function mockRegistrationsFetch(options: {
  authUser: AuthUser | null;
  onGetMyRegistrations?: () => Response | Promise<Response>;
  onAccept?: (url: string) => Response | Promise<Response>;
  onDecline?: (url: string) => Response | Promise<Response>;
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
          timestamp: '2026-12-25T11:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/competitions/me/registrations')) {
      if (!options.onGetMyRegistrations) {
        throw new Error('Unexpected fetch to /api/competitions/me/registrations');
      }
      return options.onGetMyRegistrations();
    }
    if (url.endsWith('/invites/accept') && init?.method === 'POST') {
      if (!options.onAccept) throw new Error(`Unexpected accept fetch: ${url}`);
      return options.onAccept(url);
    }
    if (url.endsWith('/invites/decline') && init?.method === 'POST') {
      if (!options.onDecline) throw new Error(`Unexpected decline fetch: ${url}`);
      return options.onDecline(url);
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  });
}

describe('My Registrations & Incoming Team Invitations (/competitions/registrations)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without fetching registrations', async () => {
    const anonFetch = mockRegistrationsFetch({ authUser: null });
    const { unmount } = render(
      <AuthProvider>
        <MyRegistrationsView />
      </AuthProvider>,
    );
    expect(await screen.findByText('Authentication required')).toBeInTheDocument();
    expect(
      anonFetch.mock.calls.some(([u]) => String(u).includes('/api/competitions/me/registrations')),
    ).toBe(false);
    unmount();
    vi.restoreAllMocks();

    const adminFetch = mockRegistrationsFetch({
      authUser: buildTalentUser({ role: 'ADMIN', roles: ['ADMIN'], permissions: [] }),
    });
    render(
      <AuthProvider>
        <MyRegistrationsView />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(
      adminFetch.mock.calls.some(([u]) => String(u).includes('/api/competitions/me/registrations')),
    ).toBe(false);
  });

  it('shows loading, error/retry, and empty states cleanly', async () => {
    const user = userEvent.setup();
    let attempt = 0;

    mockRegistrationsFetch({
      authUser: buildTalentUser(),
      onGetMyRegistrations: () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ message: 'Server error loading registrations.' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [],
              incomingTeamInvitations: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <MyRegistrationsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load registrations')).toBeInTheDocument();
    expect(screen.getByText('Server error loading registrations.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('No incoming team invitations')).toBeInTheDocument();
  });

  it('renders active and expired invitations, disables expired actions, and prevents duplicate clicks on accept/decline', async () => {
    const user = userEvent.setup();
    const pastDeadline = new Date(Date.now() - 60_000).toISOString();
    let resolveAccept: ((res: Response) => void) | null = null;
    let currentInvitations = [
      makeInvitation(),
      makeInvitation({
        id: 'inv_expired',
        team: {
          id: 'team_expired',
          name: 'Expired Squad',
          status: 'FORMING',
          competition: {
            id: 'comp_exp',
            slug: 'expired-open',
            title: 'Expired Open',
            registrationEnd: pastDeadline,
          },
        },
      }),
    ];

    mockRegistrationsFetch({
      authUser: buildTalentUser(),
      onGetMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [
                {
                  id: 'reg_indiv_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  registeredAt: '2026-12-20T10:00:00.000Z',
                  withdrawnAt: null,
                  withdrawalReason: null,
                  competition: {
                    id: 'comp_indiv',
                    slug: 'solo-cup',
                    title: 'Solo Cup',
                    participationMode: 'BOTH',
                    status: 'PUBLISHED',
                    phase: 'REGISTRATION_OPEN',
                    registrationStart: '2026-12-01T00:00:00.000Z',
                    registrationEnd: '2026-12-30T00:00:00.000Z',
                    competitionStart: '2026-12-15T00:00:00.000Z',
                    competitionEnd: '2027-01-05T00:00:00.000Z',
                  },
                },
              ],
              teamMemberships: [
                {
                  id: 'tm_1',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-20T10:00:00.000Z',
                  team: {
                    id: 'team_my_1',
                    name: 'My Existing Team',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_team_existing',
                      slug: 'team-cup',
                      title: 'Team Cup',
                    },
                  },
                },
              ],
              incomingTeamInvitations: currentInvitations,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onAccept: () =>
        new Promise<Response>((resolve) => {
          resolveAccept = resolve;
        }),
    });

    render(
      <AuthProvider>
        <MyRegistrationsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Alpha Squad')).toBeInTheDocument();
    expect(screen.getByText('Expired Squad')).toBeInTheDocument();
    expect(screen.getByText('Expired')).toBeInTheDocument();
    expect(screen.getByText('Solo Cup')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage Team' })).toHaveAttribute(
      'href',
      '/competitions/team-cup/team',
    );
    expect(screen.getByRole('link', { name: 'Winter Team Open' })).toHaveAttribute(
      'href',
      '/competitions/winter-team-open',
    );

    const acceptButtons = screen.getAllByRole('button', { name: 'Accept' });
    const declineButtons = screen.getAllByRole('button', { name: 'Decline' });
    expect(acceptButtons[0]).toBeEnabled();
    expect(declineButtons[0]).toBeEnabled();
    expect(acceptButtons[1]).toBeDisabled();
    expect(declineButtons[1]).toBeDisabled();

    await user.click(acceptButtons[0]!);
    expect(screen.getByRole('button', { name: 'Accepting...' })).toBeDisabled();
    expect(declineButtons[0]).toBeDisabled();

    currentInvitations = [currentInvitations[1]!];
    resolveAccept!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            member: {
              id: 'inv_1',
              teamId: 'team_1',
              competitionId: 'comp_1',
              userId: 'talent_1',
              role: 'MEMBER',
              status: 'ACCEPTED',
              invitedAt: '2026-12-24T10:00:00.000Z',
              respondedAt: '2026-12-25T11:00:00.000Z',
              leftAt: null,
              removedAt: null,
            },
            declinedCompetingInviteCount: 1,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText('Joined team "Alpha Squad". (1 competing invitation(s) declined)'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Alpha Squad')).not.toBeInTheDocument();
  });

  it('handles decline and refreshes registrations on stale-invitation error', async () => {
    const user = userEvent.setup();
    let getCount = 0;
    let invitations = [
      makeInvitation({
        id: 'inv_decline',
        team: {
          id: 't_d',
          name: 'Decline Team',
          status: 'FORMING',
          competition: {
            id: 'c_d',
            slug: 'decline-open',
            title: 'Decline Open',
            registrationEnd: new Date(Date.now() + 86_400_000).toISOString(),
          },
        },
      }),
      makeInvitation({
        id: 'inv_stale',
        team: {
          id: 't_s',
          name: 'Stale Team',
          status: 'FORMING',
          competition: {
            id: 'c_s',
            slug: 'stale-open',
            title: 'Stale Open',
            registrationEnd: new Date(Date.now() + 86_400_000).toISOString(),
          },
        },
      }),
    ];

    mockRegistrationsFetch({
      authUser: buildTalentUser(),
      onGetMyRegistrations: () => {
        getCount += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [],
              incomingTeamInvitations: invitations,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onDecline: () => {
        invitations = [invitations[1]!];
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              member: {
                id: 'inv_decline',
                teamId: 't_d',
                competitionId: 'c_d',
                userId: 'talent_1',
                role: 'MEMBER',
                status: 'DECLINED',
                invitedAt: '2026-12-24T10:00:00.000Z',
                respondedAt: '2026-12-25T11:00:00.000Z',
                leftAt: null,
                removedAt: null,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onAccept: () => {
        invitations = [];
        return new Response(JSON.stringify({ message: 'Pending team invitation not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    render(
      <AuthProvider>
        <MyRegistrationsView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Decline Team')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Decline' })[0]!);
    expect(await screen.findByText('Declined invitation from "Decline Team".')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('Pending team invitation not found.')).toBeInTheDocument();
    expect(await screen.findByText('No incoming team invitations')).toBeInTheDocument();
    expect(getCount).toBe(3);
  });
});
