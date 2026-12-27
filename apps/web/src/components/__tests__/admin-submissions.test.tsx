import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminSubmissionsManager } from '@/components/competitions/admin-submissions-manager';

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

function mockAdminSubmissionsFetch(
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

describe('Admin Competition Submissions (/admin/competitions/[competitionId]/submissions)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling the submissions API', async () => {
    const fetchSpy = mockAdminSubmissionsFetch(
      buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call admin submissions endpoint');
      },
    );

    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/submissions'))).toBe(false);
  });

  it('shows loading state, competition metadata, individual & team submissions without lock/reopen buttons', async () => {
    const fixedNow = new Date('2026-12-25T10:00:00.000Z');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(fixedNow);

    const judgingStartIso = new Date(fixedNow.getTime() + 26 * 3600_000).toISOString();
    const submittedAtIso = new Date(fixedNow.getTime() - 45 * 60_000).toISOString();
    const reopenUntilIso = new Date(fixedNow.getTime() + 24 * 3600_000).toISOString();

    let resolveList: ((res: Response) => void) | null = null;
    mockAdminSubmissionsFetch(
      buildAdminUser(),
      () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
    );

    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Loading submissions...')).toBeInTheDocument();

    resolveList!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_1',
              status: 'PUBLISHED',
              judgingStart: judgingStartIso,
            },
            submissions: [
              {
                id: 'sub_ind_1',
                title: 'Solo Sonata',
                status: 'SUBMITTED',
                currentVersion: 2,
                submittedAt: submittedAtIso,
                reopenUntil: null,
                registration: {
                  id: 'reg_ind_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  participant: {
                    userId: 'u_1',
                    username: 'soloist',
                    displayName: 'Solo Artist',
                  },
                  team: null,
                },
              },
              {
                id: 'sub_team_1',
                title: 'Ensemble Piece',
                status: 'DRAFT',
                currentVersion: 1,
                submittedAt: null,
                reopenUntil: reopenUntilIso,
                registration: {
                  id: 'reg_team_1',
                  registrationType: 'TEAM',
                  status: 'REGISTERED',
                  participant: null,
                  team: {
                    id: 'team_1',
                    name: 'Echo Quartet',
                    status: 'REGISTERED',
                  },
                },
              },
            ],
            pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(await screen.findByText('Solo Sonata')).toBeInTheDocument();
    expect(screen.getByText('Ensemble Piece')).toBeInTheDocument();
    expect(screen.getByText(/Judging starts: 2026-12-26 12:00 UTC/)).toBeInTheDocument();
    expect(screen.getByText('Participant: Solo Artist (@soloist)')).toBeInTheDocument();
    expect(screen.getByText('Team: Echo Quartet (REGISTERED)')).toBeInTheDocument();
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();
    expect(screen.getByText('Submitted: 2026-12-25 09:15 UTC')).toBeInTheDocument();
    expect(screen.getByText('Submitted: Not submitted')).toBeInTheDocument();
    expect(screen.getByText('Reopen until: 2026-12-26 10:00 UTC')).toBeInTheDocument();

    // Before judgingStart -> bulk lock is disabled; SUBMITTED+REGISTERED sub_ind_1 is reopenable, DRAFT sub_team_1 is not
    expect(screen.getByRole('button', { name: 'Lock Eligible Submissions' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Reopen' })).toHaveLength(1);

    const manageJudgeLinks = screen.getAllByRole('link', { name: 'Manage Judges' });
    expect(manageJudgeLinks).toHaveLength(2);
    expect(manageJudgeLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_1/submissions/sub_ind_1/judges',
    );
    expect(manageJudgeLinks[1]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_1/submissions/sub_team_1/judges',
    );

    const scoreLinks = screen.getAllByRole('link', { name: 'Scores' });
    expect(scoreLinks).toHaveLength(2);
    expect(scoreLinks[0]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_1/submissions/sub_ind_1/scores',
    );
    expect(scoreLinks[1]).toHaveAttribute(
      'href',
      '/admin/competitions/comp_1/submissions/sub_team_1/scores',
    );
  });

  it('supports status filtering and pagination with boundary states', async () => {
    const user = userEvent.setup();
    const requestedUrls: string[] = [];

    mockAdminSubmissionsFetch(buildAdminUser(), (url) => {
      requestedUrls.push(url);
      if (url.includes('status=LOCKED')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: {
                id: 'comp_1',
                status: 'PUBLISHED',
                judgingStart: '2026-12-26T12:00:00.000Z',
              },
              submissions: [],
              pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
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
              competition: {
                id: 'comp_1',
                status: 'PUBLISHED',
                judgingStart: '2026-12-26T12:00:00.000Z',
              },
              submissions: [
                {
                  id: 'sub_p2',
                  title: 'Page Two Submission',
                  status: 'SUBMITTED',
                  currentVersion: 1,
                  submittedAt: '2026-12-25T08:00:00.000Z',
                  reopenUntil: null,
                  registration: {
                    id: 'reg_2',
                    registrationType: 'INDIVIDUAL',
                    status: 'REGISTERED',
                    participant: { userId: 'u_2', username: 'user2', displayName: 'User Two' },
                    team: null,
                  },
                },
              ],
              pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_1',
              status: 'PUBLISHED',
              judgingStart: '2026-12-26T12:00:00.000Z',
            },
            submissions: [
              {
                id: 'sub_p1',
                title: 'Page One Submission',
                status: 'SUBMITTED',
                currentVersion: 1,
                submittedAt: '2026-12-25T09:00:00.000Z',
                reopenUntil: null,
                registration: {
                  id: 'reg_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  participant: { userId: 'u_1', username: 'user1', displayName: 'User One' },
                  team: null,
                },
              },
            ],
            pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Page One Submission')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page Two Submission')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();

    await user.selectOptions(screen.getByLabelText('Filter by status'), 'LOCKED');
    expect(await screen.findByText('No submissions found')).toBeInTheDocument();
    expect(screen.getByText('No submissions match the LOCKED status filter.')).toBeInTheDocument();

    expect(requestedUrls.some((u) => u.includes('status=LOCKED&page=1&limit=20'))).toBe(true);
  });

  it('handles forbidden (403), not-found (404), and retryable error states', async () => {
    const user = userEvent.setup();
    let mode: '403' | '404' | '500' | 'ok' = '403';

    mockAdminSubmissionsFetch(buildAdminUser(), () => {
      if (mode === '403') {
        return new Response(JSON.stringify({ message: 'Forbidden competition' }), {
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
        return new Response(JSON.stringify({ message: 'Internal server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_1',
              status: 'PUBLISHED',
              judgingStart: '2026-12-26T12:00:00.000Z',
            },
            submissions: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const first = render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.getByText('Forbidden competition')).toBeInTheDocument();
    first.unmount();

    mode = '404';
    const second = render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_missing" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Competition not found')).toBeInTheDocument();
    second.unmount();

    mode = '500';
    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Unable to load submissions')).toBeInTheDocument();

    mode = 'ok';
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByText('No submissions found')).toBeInTheDocument();
    });
  });

  it('enforces bulk lock lifecycle boundaries, confirmation/cancel, pending guard, summary, and refresh', async () => {
    const user = userEvent.setup();
    const pastJudgingStart = new Date(Date.now() - 3600_000).toISOString();
    let listCalls = 0;
    let lockCalls = 0;
    let resolveLock: ((res: Response) => void) | null = null;
    let competitionStatus: 'COMPLETED' | 'PUBLISHED' = 'COMPLETED';

    mockAdminSubmissionsFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/submissions/lock') && init?.method === 'POST') {
        lockCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveLock = resolve;
        });
      }

      listCalls += 1;
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_1',
              status: competitionStatus,
              judgingStart: pastJudgingStart,
            },
            submissions: [
              {
                id: 'sub_1',
                title: 'Final Entry',
                status: lockCalls > 0 ? 'LOCKED' : 'SUBMITTED',
                currentVersion: 1,
                submittedAt: '2026-12-25T08:00:00.000Z',
                reopenUntil: null,
                registration: {
                  id: 'reg_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  participant: { userId: 'u_1', username: 'user1', displayName: 'User One' },
                  team: null,
                },
              },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const completedRender = render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Final Entry')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lock Eligible Submissions' })).toBeDisabled();
    expect(
      screen.getByText('Bulk locking is only available while the competition is PUBLISHED.'),
    ).toBeInTheDocument();
    completedRender.unmount();

    competitionStatus = 'PUBLISHED';
    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    const lockButton = await screen.findByRole('button', { name: 'Lock Eligible Submissions' });
    expect(lockButton).toBeEnabled();

    // Open and cancel
    await user.click(lockButton);
    expect(screen.getByText('Confirm Bulk Submission Lock')).toBeInTheDocument();
    expect(screen.getByText(/Unsubmitted DRAFT entries/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(lockCalls).toBe(0);

    // Confirm and verify pending state prevents duplicate calls
    await user.click(lockButton);
    const confirmButton = screen.getByRole('button', { name: 'Confirm & Lock' });
    await user.click(confirmButton);
    expect(lockCalls).toBe(1);
    expect(screen.getByRole('button', { name: 'Locking...' })).toBeDisabled();

    resolveLock!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            competitionId: 'comp_1',
            lockedCount: 1,
            skippedAlreadyLockedCount: 0,
            unsubmittedDraftCount: 2,
            excludedCount: 1,
            lockedAt: '2026-12-25T10:30:00.000Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(await screen.findByText('Eligible submissions locked.')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Locked: 1 · Already locked: 0 · Unsubmitted drafts skipped: 2 · Excluded: 1/,
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(listCalls).toBe(3);
      expect(screen.getAllByText('LOCKED').length).toBeGreaterThanOrEqual(2);
    });
  });

  it('handles 403, 409 conflict refresh, and network errors on bulk lock without claiming success', async () => {
    const user = userEvent.setup();
    const pastJudgingStart = new Date(Date.now() - 3600_000).toISOString();
    let listCalls = 0;
    let lockMode: '403' | '409' | 'network' = '403';

    mockAdminSubmissionsFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/submissions/lock') && init?.method === 'POST') {
        if (lockMode === '403') {
          return new Response(JSON.stringify({ message: 'Forbidden lock' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (lockMode === '409') {
          return new Response(JSON.stringify({ message: 'Competition status changed.' }), {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return Promise.reject(new TypeError('Network error'));
      }

      listCalls += 1;
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_1',
              status: 'PUBLISHED',
              judgingStart: pastJudgingStart,
            },
            submissions: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    const lockButton = await screen.findByRole('button', { name: 'Lock Eligible Submissions' });
    expect(listCalls).toBe(1);

    // 403
    await user.click(lockButton);
    await user.click(screen.getByRole('button', { name: 'Confirm & Lock' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden lock');
    expect(screen.queryByText('Eligible submissions locked.')).not.toBeInTheDocument();
    expect(listCalls).toBe(1);

    // 409 refreshes list while keeping error visible
    lockMode = '409';
    await user.click(lockButton);
    await user.click(screen.getByRole('button', { name: 'Confirm & Lock' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Competition status changed.');
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
    expect(screen.queryByText('Eligible submissions locked.')).not.toBeInTheDocument();

    // Network error
    lockMode = 'network';
    await user.click(lockButton);
    await user.click(screen.getByRole('button', { name: 'Confirm & Lock' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Network error');
    expect(screen.queryByText('Eligible submissions locked.')).not.toBeInTheDocument();
  });

  it('enforces reopen eligibility, deadline/reason validation, cancel, pending guard, success refresh, and 409/network errors', async () => {
    const user = userEvent.setup();
    const futureJudgingStart = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const validReopenUntil = new Date(Date.now() + 86_400_000).toISOString();
    const pastReopenUntil = new Date(Date.now() - 3600_000).toISOString();
    const afterJudgingStart = new Date(Date.now() + 3 * 86_400_000).toISOString();

    let listCalls = 0;
    let reopenCalls = 0;
    let capturedBody: string | undefined;
    let resolveReopen: ((res: Response) => void) | null = null;
    let reopenMode: 'success' | '409' | 'network' = 'success';
    let competitionStatus: 'PUBLISHED' | 'COMPLETED' = 'PUBLISHED';
    let judgingStart = futureJudgingStart;

    mockAdminSubmissionsFetch(buildAdminUser(), (url, init) => {
      if (url.includes('/reopen') && init?.method === 'POST') {
        reopenCalls += 1;
        capturedBody = typeof init.body === 'string' ? init.body : undefined;
        if (reopenMode === '409') {
          return Promise.resolve(
            new Response(JSON.stringify({ message: 'Submission status changed.' }), {
              status: 409,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        if (reopenMode === 'network') {
          return Promise.reject(new TypeError('Reopen network error'));
        }
        return new Promise<Response>((resolve) => {
          resolveReopen = resolve;
        });
      }

      listCalls += 1;
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competition: {
              id: 'comp_1',
              status: competitionStatus,
              judgingStart,
            },
            submissions: [
              {
                id: 'sub_eligible',
                title: 'Eligible Submitted Entry',
                status: reopenCalls > 0 && reopenMode === 'success' ? 'DRAFT' : 'SUBMITTED',
                currentVersion: 1,
                submittedAt: '2026-12-25T08:00:00.000Z',
                reopenUntil: reopenCalls > 0 && reopenMode === 'success' ? validReopenUntil : null,
                registration: {
                  id: 'reg_1',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  participant: { userId: 'u_1', username: 'user1', displayName: 'User One' },
                  team: null,
                },
              },
              {
                id: 'sub_locked',
                title: 'Locked Entry',
                status: 'LOCKED',
                currentVersion: 1,
                submittedAt: '2026-12-25T07:00:00.000Z',
                reopenUntil: null,
                registration: {
                  id: 'reg_2',
                  registrationType: 'INDIVIDUAL',
                  status: 'REGISTERED',
                  participant: { userId: 'u_2', username: 'user2', displayName: 'User Two' },
                  team: null,
                },
              },
              {
                id: 'sub_dq',
                title: 'Disqualified Entry',
                status: 'DISQUALIFIED',
                currentVersion: 1,
                submittedAt: '2026-12-25T06:00:00.000Z',
                reopenUntil: null,
                registration: {
                  id: 'reg_3',
                  registrationType: 'INDIVIDUAL',
                  status: 'DISQUALIFIED',
                  participant: { userId: 'u_3', username: 'user3', displayName: 'User Three' },
                  team: null,
                },
              },
            ],
            pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    // 1. COMPLETED competition -> no Reopen button
    competitionStatus = 'COMPLETED';
    const completedRender = render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Eligible Submitted Entry')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
    completedRender.unmount();

    // 2. PUBLISHED after judgingStart -> no Reopen button
    competitionStatus = 'PUBLISHED';
    judgingStart = new Date(Date.now() - 3600_000).toISOString();
    const afterStartRender = render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Eligible Submitted Entry')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
    afterStartRender.unmount();

    // 3. PUBLISHED before judgingStart -> only sub_eligible has Reopen
    judgingStart = futureJudgingStart;
    render(
      <AuthProvider>
        <AdminSubmissionsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    const reopenButtons = await screen.findAllByRole('button', { name: 'Reopen' });
    expect(reopenButtons).toHaveLength(1);

    // Open and cancel
    await user.click(reopenButtons[0]!);
    expect(screen.getByText('Reopen Submission Draft')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(reopenCalls).toBe(0);

    // Open and test validation (blank reason, past deadline, > judgingStart) preserving inputs
    await user.click(reopenButtons[0]!);
    await user.type(screen.getByLabelText(/Reason/), '   ');
    await user.type(screen.getByLabelText(/Reopen until/), pastReopenUntil);
    await user.click(screen.getByRole('button', { name: 'Confirm & Reopen' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Reopen reason is required.');
    expect(reopenCalls).toBe(0);

    await user.clear(screen.getByLabelText(/Reason/));
    await user.type(screen.getByLabelText(/Reason/), '  Allow final media fix  ');
    await user.click(screen.getByRole('button', { name: 'Confirm & Reopen' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Reopen deadline must be in the future.');
    expect(screen.getByLabelText(/Reason/)).toHaveValue('  Allow final media fix  ');
    expect(reopenCalls).toBe(0);

    await user.clear(screen.getByLabelText(/Reopen until/));
    await user.type(screen.getByLabelText(/Reopen until/), afterJudgingStart);
    await user.click(screen.getByRole('button', { name: 'Confirm & Reopen' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Reopen deadline cannot be later than judgingStart.',
    );
    expect(reopenCalls).toBe(0);

    // Network error preserves inputs and does not claim success
    reopenMode = 'network';
    await user.clear(screen.getByLabelText(/Reopen until/));
    await user.type(screen.getByLabelText(/Reopen until/), validReopenUntil);
    await user.click(screen.getByRole('button', { name: 'Confirm & Reopen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Reopen network error');
    expect(screen.getByLabelText(/Reason/)).toHaveValue('  Allow final media fix  ');
    expect(screen.getByLabelText(/Reopen until/)).toHaveValue(validReopenUntil);

    // 409 refreshes stale state while keeping error visible
    const callsBefore409 = listCalls;
    reopenMode = '409';
    await user.click(screen.getByRole('button', { name: 'Confirm & Reopen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Submission status changed.');
    await waitFor(() => {
      expect(listCalls).toBe(callsBefore409 + 1);
    });

    // Success: pending state, trimmed reason, explicit ISO Z, refresh, and notice
    reopenMode = 'success';
    await user.click(screen.getByRole('button', { name: 'Confirm & Reopen' }));
    expect(screen.getByRole('button', { name: 'Reopening...' })).toBeDisabled();
    expect(capturedBody).toBe(
      JSON.stringify({
        reason: 'Allow final media fix',
        reopenUntil: validReopenUntil,
      }),
    );

    resolveReopen!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            submission: {
              id: 'sub_eligible',
              competitionId: 'comp_1',
              registrationId: 'reg_1',
              status: 'DRAFT',
              title: 'Eligible Submitted Entry',
              summary: 'Summary',
              description: null,
              externalLinks: [],
              currentVersion: 1,
              reopenUntil: validReopenUntil,
              submittedAt: '2026-12-25T08:00:00.000Z',
              lockedAt: null,
              createdAt: '2026-12-25T07:00:00.000Z',
              updatedAt: '2026-12-25T10:00:00.000Z',
              media: [],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText(/Submission "Eligible Submitted Entry" reopened until/),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
    });
  });
});
