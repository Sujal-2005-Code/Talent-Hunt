import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminSubmissionJudgesManager } from '@/components/competitions/admin-submission-judges-manager';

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

function makeCompetition(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: 'comp_1',
    slug: 'winter-open',
    title: 'Winter Open',
    description: 'Desc',
    status: 'PUBLISHED',
    participationMode: 'INDIVIDUAL',
    minTeamSize: 1,
    maxTeamSize: 1,
    maxParticipants: null,
    registrationStart: new Date(now - 20 * 86400000).toISOString(),
    registrationEnd: new Date(now - 10 * 86400000).toISOString(),
    competitionStart: new Date(now - 15 * 86400000).toISOString(),
    submissionEnd: new Date(now - 2 * 86400000).toISOString(),
    competitionEnd: new Date(now + 10 * 86400000).toISOString(),
    judgingStart: new Date(now - 86400000).toISOString(),
    judgingEnd: new Date(now + 5 * 86400000).toISOString(),
    publishedAt: new Date(now - 20 * 86400000).toISOString(),
    cancelledAt: null,
    cancellationReason: null,
    archivedAt: null,
    createdAt: new Date(now - 25 * 86400000).toISOString(),
    updatedAt: new Date(now - 20 * 86400000).toISOString(),
    category: null,
    ...overrides,
  };
}

function makeSubmission(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_1',
    title: 'Final Performance',
    status: 'LOCKED',
    currentVersion: 2,
    submittedAt: '2026-12-20T09:00:00.000Z',
    reopenUntil: null,
    registration: {
      id: 'reg_1',
      registrationType: 'INDIVIDUAL',
      status: 'REGISTERED',
      participant: {
        userId: 'talent_1',
        username: 'performer1',
        displayName: 'Performer One',
      },
      team: null,
    },
    ...overrides,
  };
}

function makePoolJudge(userId: string, fullName: string, status: 'ACTIVE' | 'REMOVED' = 'ACTIVE') {
  return {
    id: `cj_${userId}`,
    competitionId: 'comp_1',
    userId,
    fullName,
    email: `${userId}@judges.test`,
    status,
    assignedById: 'admin_1',
    removedAt: status === 'REMOVED' ? '2026-12-21T00:00:00.000Z' : null,
    removedById: status === 'REMOVED' ? 'admin_1' : null,
    removedReason: status === 'REMOVED' ? 'Left panel' : null,
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
  };
}

function makeAssignment(
  judgeUserId: string,
  judgeFullName: string,
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'RECUSED' | 'REMOVED',
  overrides: Record<string, unknown> = {},
) {
  const isHistorical = status === 'REMOVED' || status === 'RECUSED';
  return {
    id: `asgn_${judgeUserId}`,
    competitionId: 'comp_1',
    submissionId: 'sub_1',
    competitionJudgeId: `cj_${judgeUserId}`,
    judgeUserId,
    judgeFullName,
    judgeEmail: `${judgeUserId}@judges.test`,
    status,
    assignedById: 'admin_1',
    removedAt: isHistorical ? '2026-12-24T12:00:00.000Z' : null,
    removedById: isHistorical ? 'admin_1' : null,
    removedReason: isHistorical ? 'Prior conflict' : null,
    createdAt: '2026-12-24T08:00:00.000Z',
    updatedAt: '2026-12-24T08:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      timestamp: '2026-12-25T10:00:00.000Z',
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

function errorResponse(message: string, status: number) {
  return new Response(
    JSON.stringify({
      success: false,
      message,
      statusCode: status,
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

function mockSubmissionJudgesFetch(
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
      return jsonResponse(authUser);
    }
    if (url.includes('/api/admin/competitions/')) {
      return handler(url, init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Admin Submission Judge Assignments (/admin/competitions/[competitionId]/submissions/[submissionId]/judges)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling assignment APIs', async () => {
    const fetchSpy = mockSubmissionJudgesFetch(
      buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call admin APIs');
      },
    );

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/admin/competitions/')),
    ).toBe(false);
  });

  it('shows active and historical counts, minimum-2 indicator, and excludes prior-assigned and removed pool judges', async () => {
    mockSubmissionJudgesFetch(buildAdminUser(), (url) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges')) {
        return jsonResponse({
          submissionId: 'sub_1',
          assignments: [
            makeAssignment('judge_1', 'Ada Lovelace', 'COMPLETED'),
            makeAssignment('judge_2', 'Alan Turing', 'RECUSED'),
            makeAssignment('judge_3', 'Grace Hopper', 'REMOVED'),
          ],
          activeJudgeCount: 1,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: false,
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return jsonResponse({
          judges: [
            makePoolJudge('judge_1', 'Ada Lovelace', 'ACTIVE'),
            makePoolJudge('judge_2', 'Alan Turing', 'ACTIVE'),
            makePoolJudge('judge_3', 'Grace Hopper', 'ACTIVE'),
            makePoolJudge('judge_4', 'Katherine Johnson', 'ACTIVE'),
            makePoolJudge('judge_5', 'Old Judge', 'REMOVED'),
          ],
        });
      }
      if (url.includes('/api/admin/competitions/comp_1/submissions?')) {
        return jsonResponse({
          competition: {
            id: 'comp_1',
            status: 'PUBLISHED',
            judgingStart: makeCompetition().judgingStart,
          },
          submissions: [makeSubmission()],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Below minimum (1/2)', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Current Assignments (1)')).toBeInTheDocument();
    expect(screen.getByText('Historical Assignments (2)')).toBeInTheDocument();
    expect(screen.getByText('Assign from Active Judge Pool (1)')).toBeInTheDocument();
    expect(screen.getByText('Katherine Johnson')).toBeInTheDocument();
    expect(screen.queryByText('Old Judge')).not.toBeInTheDocument();
  });

  it('prevents duplicate assign requests while pending and refreshes assignments and candidates on success', async () => {
    const user = userEvent.setup();
    let assigned = false;
    let postCount = 0;
    let resolveAssign!: (res: Response) => void;

    mockSubmissionJudgesFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (
        url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges') &&
        init?.method === 'POST'
      ) {
        postCount += 1;
        return new Promise<Response>((resolve) => {
          resolveAssign = resolve;
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges')) {
        return jsonResponse({
          submissionId: 'sub_1',
          assignments: assigned
            ? [
                makeAssignment('judge_1', 'Ada Lovelace', 'ASSIGNED'),
                makeAssignment('judge_2', 'Katherine Johnson', 'ASSIGNED'),
              ]
            : [makeAssignment('judge_1', 'Ada Lovelace', 'ASSIGNED')],
          activeJudgeCount: assigned ? 2 : 1,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: assigned,
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return jsonResponse({
          judges: [
            makePoolJudge('judge_1', 'Ada Lovelace', 'ACTIVE'),
            makePoolJudge('judge_2', 'Katherine Johnson', 'ACTIVE'),
          ],
        });
      }
      if (url.includes('/api/admin/competitions/comp_1/submissions?')) {
        return jsonResponse({
          competition: {
            id: 'comp_1',
            status: 'PUBLISHED',
            judgingStart: makeCompetition().judgingStart,
          },
          submissions: [makeSubmission()],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    const assignButton = await screen.findByRole('button', { name: 'Assign' }, { timeout: 5000 });
    await user.click(assignButton);
    expect(screen.getByRole('button', { name: 'Assigning...' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Assigning...' }));
    expect(postCount).toBe(1);

    assigned = true;
    resolveAssign(
      jsonResponse(
        {
          assignment: makeAssignment('judge_2', 'Katherine Johnson', 'ASSIGNED'),
          activeJudgeCount: 2,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: true,
        },
        201,
      ),
    );

    expect(
      await screen.findByText(
        'Assigned Katherine Johnson to this submission (2 active judges).',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Minimum met (2/2+)')).toBeInTheDocument();
    expect(screen.getByText('Current Assignments (2)')).toBeInTheDocument();
    expect(screen.getByText('Assign from Active Judge Pool (0)')).toBeInTheDocument();
  });

  it('handles COI 409 conflict on assign without claiming success and refreshes workspace', async () => {
    const user = userEvent.setup();
    let listCalls = 0;

    mockSubmissionJudgesFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (
        url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges') &&
        init?.method === 'POST'
      ) {
        return errorResponse(
          'Judge has a confirmed conflict of interest for this submission.',
          409,
        );
      }
      if (url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges')) {
        listCalls += 1;
        return jsonResponse({
          submissionId: 'sub_1',
          assignments: [makeAssignment('judge_1', 'Ada Lovelace', 'ASSIGNED')],
          activeJudgeCount: 1,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: false,
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return jsonResponse({
          judges: [
            makePoolJudge('judge_1', 'Ada Lovelace', 'ACTIVE'),
            makePoolJudge('judge_2', 'Katherine Johnson', 'ACTIVE'),
          ],
        });
      }
      if (url.includes('/api/admin/competitions/comp_1/submissions?')) {
        return jsonResponse({
          competition: {
            id: 'comp_1',
            status: 'PUBLISHED',
            judgingStart: makeCompetition().judgingStart,
          },
          submissions: [makeSubmission()],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    const assignButton = await screen.findByRole('button', { name: 'Assign' }, { timeout: 5000 });
    await user.click(assignButton);

    expect(
      await screen.findByText(
        'Judge has a confirmed conflict of interest for this submission.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Assigned Katherine Johnson/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
  });

  it('disables assignment when submission is not LOCKED or judging window is closed', async () => {
    const now = Date.now();
    mockSubmissionJudgesFetch(buildAdminUser(), (url) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({
          competition: makeCompetition({
            judgingStart: new Date(now + 86400000).toISOString(),
            judgingEnd: new Date(now + 5 * 86400000).toISOString(),
          }),
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges')) {
        return jsonResponse({
          submissionId: 'sub_1',
          assignments: [],
          activeJudgeCount: 0,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: false,
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return jsonResponse({
          judges: [makePoolJudge('judge_1', 'Ada Lovelace', 'ACTIVE')],
        });
      }
      if (url.includes('/api/admin/competitions/comp_1/submissions?')) {
        return jsonResponse({
          competition: {
            id: 'comp_1',
            status: 'PUBLISHED',
            judgingStart: new Date(now + 86400000).toISOString(),
          },
          submissions: [makeSubmission({ status: 'SUBMITTED' })],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText(
        'Judge assignment is disabled because the submission is SUBMITTED (must be LOCKED).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign' })).toBeDisabled();
  });

  it('supports atomic removal with replacementJudgeUserId and reason, and preserves inputs on minimum-count 409 conflict', async () => {
    const user = userEvent.setup();
    const deleteBodies: Array<Record<string, unknown>> = [];
    let replaced = false;
    let listCalls = 0;

    mockSubmissionJudgesFetch(buildAdminUser(), async (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (
        url.includes('/api/admin/competitions/comp_1/submissions/sub_1/judges/') &&
        init?.method === 'DELETE'
      ) {
        const parsedBody = init.body
          ? (JSON.parse(String(init.body)) as Record<string, unknown>)
          : {};
        deleteBodies.push(parsedBody);
        if (!parsedBody.replacementJudgeUserId) {
          return errorResponse(
            'Cannot remove judge: submission must retain at least 2 active judges unless a replacementJudgeUserId is provided.',
            409,
          );
        }
        replaced = true;
        return jsonResponse({
          assignment: makeAssignment('judge_1', 'Ada Lovelace', 'REMOVED'),
          replacementAssignment: makeAssignment('judge_3', 'Grace Hopper', 'ASSIGNED'),
          activeJudgeCount: 2,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: true,
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges')) {
        listCalls += 1;
        return jsonResponse({
          submissionId: 'sub_1',
          assignments: replaced
            ? [
                makeAssignment('judge_1', 'Ada Lovelace', 'REMOVED', {
                  removedReason: 'Conflict discovered',
                }),
                makeAssignment('judge_2', 'Alan Turing', 'ASSIGNED'),
                makeAssignment('judge_3', 'Grace Hopper', 'ASSIGNED'),
              ]
            : [
                makeAssignment('judge_1', 'Ada Lovelace', 'ASSIGNED'),
                makeAssignment('judge_2', 'Alan Turing', 'ASSIGNED'),
              ],
          activeJudgeCount: 2,
          minimumRequiredJudges: 2,
          meetsMinimumJudges: true,
        });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return jsonResponse({
          judges: [
            makePoolJudge('judge_1', 'Ada Lovelace', 'ACTIVE'),
            makePoolJudge('judge_2', 'Alan Turing', 'ACTIVE'),
            makePoolJudge('judge_3', 'Grace Hopper', 'ACTIVE'),
          ],
        });
      }
      if (url.includes('/api/admin/competitions/comp_1/submissions?')) {
        return jsonResponse({
          competition: {
            id: 'comp_1',
            status: 'PUBLISHED',
            judgingStart: makeCompetition().judgingStart,
          },
          submissions: [makeSubmission()],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    const removeButtons = await screen.findAllByRole(
      'button',
      { name: 'Remove' },
      { timeout: 5000 },
    );
    await user.click(removeButtons[0]!);

    expect(
      await screen.findByText(
        /excludes any scores they submitted for this entry from official results/,
      ),
    ).toBeInTheDocument();

    const reasonInput = screen.getByLabelText('Removal reason (optional, max 500 characters)');
    await user.type(reasonInput, 'Conflict discovered');
    await user.click(screen.getByRole('button', { name: 'Confirm & Remove' }));

    expect(
      await screen.findByText(
        'Cannot remove judge: submission must retain at least 2 active judges unless a replacementJudgeUserId is provided.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Removal reason (optional, max 500 characters)')).toHaveValue(
      'Conflict discovered',
    );
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });

    const select = screen.getByLabelText('Replacement judge (optional, atomic)');
    await user.selectOptions(select, 'judge_3');
    await user.click(screen.getByRole('button', { name: 'Confirm & Replace' }));

    expect(
      await screen.findByText('Removed Ada Lovelace and assigned Grace Hopper as replacement.'),
    ).toBeInTheDocument();
    expect(deleteBodies[1]).toEqual({
      reason: 'Conflict discovered',
      replacementJudgeUserId: 'judge_3',
    });
    expect(screen.getByText('Historical Assignments (1)')).toBeInTheDocument();
  });

  it('handles 404 and retryable error states', async () => {
    const user = userEvent.setup();
    let attempt = 0;

    mockSubmissionJudgesFetch(buildAdminUser(), (url) => {
      attempt += 1;
      if (attempt === 1) {
        return errorResponse('Temporary network issue', 500);
      }
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/submissions/sub_1/judges')) {
        return errorResponse('Submission not found.', 404);
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judges')) {
        return jsonResponse({ judges: [] });
      }
      if (url.includes('/api/admin/competitions/comp_1/submissions?')) {
        return jsonResponse({
          competition: {
            id: 'comp_1',
            status: 'PUBLISHED',
            judgingStart: makeCompetition().judgingStart,
          },
          submissions: [],
          pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionJudgesManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Unable to load judge assignments', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('Submission or competition not found', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});
