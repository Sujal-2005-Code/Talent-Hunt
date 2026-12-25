import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminJudgePoolManager } from '@/components/competitions/admin-judge-pool-manager';

function buildAdminUser(overrides?: Partial<AuthUser>): AuthUser {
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

function makeCompetition(status: 'DRAFT' | 'PUBLISHED' | 'COMPLETED' = 'PUBLISHED') {
  return {
    id: 'comp_1',
    slug: 'winter-open',
    title: 'Winter Open',
    description: 'Desc',
    status,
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
    category: null,
  };
}

function makeJudgePoolItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cj_1',
    competitionId: 'comp_1',
    userId: 'judge_1',
    fullName: 'Ada Lovelace',
    email: 'ada@judges.test',
    status: 'ACTIVE',
    assignedById: 'admin_1',
    removedAt: null,
    removedById: null,
    removedReason: null,
    createdAt: '2026-12-25T08:00:00.000Z',
    updatedAt: '2026-12-25T08:00:00.000Z',
    ...overrides,
  };
}

function mockJudgePoolFetch(
  authUser: AuthUser | null,
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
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
          timestamp: '2026-12-25T10:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/admin/competitions/')) {
      return handler(url, init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Admin Competition Judge Pool (/admin/competitions/[competitionId]/judges)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling judge pool APIs', async () => {
    const fetchSpy = mockJudgePoolFetch(
      buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call judge pool API');
      },
    );

    render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/judges'))).toBe(false);
  });

  it('hides pool mutation controls and skips eligible search when competition is COMPLETED', async () => {
    const fetchSpy = mockJudgePoolFetch(buildAdminUser(), (url) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return new Response(
          JSON.stringify({ success: true, data: { competition: makeCompetition('COMPLETED') } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              judges: [
                makeJudgePoolItem(),
                makeJudgePoolItem({
                  id: 'cj_removed',
                  userId: 'judge_old',
                  fullName: 'Old Judge',
                  email: 'old@judges.test',
                  status: 'REMOVED',
                  removedAt: '2026-12-24T12:00:00.000Z',
                  removedReason: 'Recused',
                }),
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('Old Judge')).toBeInTheDocument();
    expect(screen.getByText(/Removed: 2026-12-24 12:00 UTC — Recused/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Judge pool changes are only allowed while the competition is DRAFT or PUBLISHED (current status: COMPLETED).',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(screen.queryByText('Add Eligible Judges')).not.toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/judges/eligible'))).toBe(
      false,
    );
  });

  it('supports eligible judge search, pagination, adding a judge with pending guard, and refreshing', async () => {
    const user = userEvent.setup();
    let pool = [makeJudgePoolItem()];
    let addCalls = 0;
    let resolveAdd: ((res: Response) => void) | null = null;
    const eligibleUrls: string[] = [];

    mockJudgePoolFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return new Response(
          JSON.stringify({ success: true, data: { competition: makeCompetition('PUBLISHED') } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges') && !init?.method?.match(/POST/)) {
        return new Response(JSON.stringify({ success: true, data: { judges: pool } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/judges/eligible')) {
        eligibleUrls.push(url);
        if (url.includes('search=hopper')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                judges: [
                  {
                    userId: 'judge_grace',
                    fullName: 'Grace Hopper',
                    email: 'grace@judges.test',
                    username: 'ghopper',
                  },
                ],
                pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.includes('page=2')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                judges: [
                  {
                    userId: 'judge_alan',
                    fullName: 'Alan Turing',
                    email: 'alan@judges.test',
                    username: 'alanturing',
                  },
                ],
                pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              judges: [
                {
                  userId: 'judge_grace',
                  fullName: 'Grace Hopper',
                  email: 'grace@judges.test',
                  username: 'ghopper',
                },
              ],
              pagination: { page: 1, limit: 10, total: 11, totalPages: 2 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges') && init?.method === 'POST') {
        addCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveAdd = resolve;
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Alan Turing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.type(screen.getByLabelText('Search eligible judges'), 'hopper');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument();
    expect(eligibleUrls.some((u) => u.includes('search=hopper&page=1&limit=10'))).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Add Judge' }));
    expect(addCalls).toBe(1);
    expect(screen.getByRole('button', { name: 'Adding...' })).toBeDisabled();

    const addedJudge = makeJudgePoolItem({
      id: 'cj_2',
      userId: 'judge_grace',
      fullName: 'Grace Hopper',
      email: 'grace@judges.test',
    });
    pool = [makeJudgePoolItem(), addedJudge];
    resolveAdd!(
      new Response(JSON.stringify({ success: true, data: { judge: addedJudge } }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(
      await screen.findByText('Added Grace Hopper to the competition judge pool.'),
    ).toBeInTheDocument();
  });

  it('handles judge removal confirmation, optional reason, 409 min-2 conflict refresh, and success', async () => {
    const user = userEvent.setup();
    let pool = [makeJudgePoolItem()];
    let removeMode: '409' | 'success' = '409';
    let poolListCalls = 0;
    let eligibleCalls = 0;

    mockJudgePoolFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return new Response(
          JSON.stringify({ success: true, data: { competition: makeCompetition('DRAFT') } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        poolListCalls += 1;
        return new Response(JSON.stringify({ success: true, data: { judges: pool } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/judges/eligible')) {
        eligibleCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              judges: [],
              pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/judges/judge_1') && init?.method === 'DELETE') {
        if (removeMode === '409') {
          return new Response(
            JSON.stringify({
              message:
                'Cannot remove judge from pool while required to maintain minimum 2 active judges on assigned submissions.',
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
        const removed = makeJudgePoolItem({
          status: 'REMOVED',
          removedAt: '2026-12-25T11:00:00.000Z',
          removedReason: 'Schedule conflict',
        });
        pool = [removed];
        return new Response(JSON.stringify({ success: true, data: { judge: removed } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_1" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(
      screen.getByText(
        /mark their active submission assignments—including completed ones—as REMOVED/,
      ),
    ).toBeInTheDocument();

    // Cancel closes without calling DELETE
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    // Reopen, enter reason, hit 409 -> preserves reason and refreshes pool & eligible list
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.type(screen.getByLabelText(/Removal reason/), 'Schedule conflict');
    const poolCallsBefore409 = poolListCalls;
    const eligibleCallsBefore409 = eligibleCalls;
    await user.click(screen.getByRole('button', { name: 'Confirm Removal' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot remove judge from pool while required to maintain minimum 2 active judges on assigned submissions.',
    );
    expect(screen.getByLabelText(/Removal reason/)).toHaveValue('Schedule conflict');
    await waitFor(() => {
      expect(poolListCalls).toBe(poolCallsBefore409 + 1);
      expect(eligibleCalls).toBe(eligibleCallsBefore409 + 1);
    });

    // Retry and succeed
    removeMode = 'success';
    await user.click(screen.getByRole('button', { name: 'Confirm Removal' }));
    expect(
      await screen.findByText('Removed Ada Lovelace from the competition judge pool.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it('handles 403, 404, and retryable load errors', async () => {
    const user = userEvent.setup();
    let mode: '403' | '404' | '500' | 'ok' = '403';

    mockJudgePoolFetch(buildAdminUser(), (url) => {
      if (mode === '403') {
        return new Response(JSON.stringify({ message: 'Forbidden pool' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (mode === '404') {
        return new Response(JSON.stringify({ message: 'Competition not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (mode === '500') {
        return new Response(JSON.stringify({ message: 'Server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return new Response(
          JSON.stringify({ success: true, data: { competition: makeCompetition('PUBLISHED') } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return new Response(JSON.stringify({ success: true, data: { judges: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { judges: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const first = render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    first.unmount();

    mode = '404';
    const second = render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_missing" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Competition not found')).toBeInTheDocument();
    second.unmount();

    mode = '500';
    render(
      <AuthProvider>
        <AdminJudgePoolManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Unable to load judge pool')).toBeInTheDocument();

    mode = 'ok';
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No judges in pool yet')).toBeInTheDocument();
  });
});
