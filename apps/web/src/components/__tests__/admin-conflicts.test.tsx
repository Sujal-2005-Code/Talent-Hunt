import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminConflictsManager } from '@/components/competitions/admin-conflicts-manager';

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
    judgingEnd: '2026-12-29T18:30:00.000Z',
    publishedAt: '2026-12-01T00:00:00.000Z',
    cancelledAt: null,
    cancellationReason: null,
    archivedAt: null,
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    category: null,
  };
}

function makeConflict(
  id: string,
  status: 'PENDING_REVIEW' | 'CONFIRMED_CONFLICT' | 'CLEARED',
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    competitionId: 'comp_1',
    submissionId: `sub_${id}`,
    assignmentId: `asgn_${id}`,
    judgeId: `cj_${id}`,
    judgeUserId: `judge_${id}`,
    reason: `Declared conflict ${id}`,
    status,
    reviewedById: status === 'PENDING_REVIEW' ? null : 'admin_1',
    resolutionNote: status === 'PENDING_REVIEW' ? null : 'Verified and resolved',
    reviewedAt: status === 'PENDING_REVIEW' ? null : '2026-12-25T11:00:00.000Z',
    createdAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-25T09:00:00.000Z',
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

function mockConflictsFetch(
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

describe('Admin Judging Conflicts (/admin/competitions/[competitionId]/conflicts)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling conflict APIs', async () => {
    const fetchSpy = mockConflictsFetch(
      buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call admin conflict APIs');
      },
    );

    render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/judging/conflicts'))).toBe(
      false,
    );
  });

  it('renders loading, empty, and pending/resolved conflict states without exposing scores', async () => {
    let resolveList!: (res: Response) => void;
    let emptyMode = true;

    mockConflictsFetch(buildAdminUser(), (url) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judging/conflicts')) {
        if (emptyMode) {
          return new Promise<Response>((resolve) => {
            resolveList = resolve;
          });
        }
        return jsonResponse({
          conflicts: [
            makeConflict('c1', 'PENDING_REVIEW'),
            makeConflict('c2', 'CONFIRMED_CONFLICT'),
            makeConflict('c3', 'CLEARED'),
          ],
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    const { unmount } = render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Loading judging conflicts...', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    resolveList(jsonResponse({ conflicts: [] }));
    expect(
      await screen.findByText('No conflict declarations', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    unmount();

    emptyMode = false;
    render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Pending Review (1)', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Resolved Declarations (2)')).toBeInTheDocument();
    expect(screen.getByText('Declared conflict c1')).toBeInTheDocument();
    expect(screen.getByText('CONFIRMED_CONFLICT')).toBeInTheDocument();
    expect(screen.getByText('CLEARED')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Resolve' })).toHaveLength(1);
    expect(screen.queryByText(/rawScore|weightedScore/i)).not.toBeInTheDocument();
  });

  it('validates decision, trimmed note, and confirmation, prevents duplicate submits, and resolves with exact backend values', async () => {
    const user = userEvent.setup();
    let patchCount = 0;
    let resolvePatch!: (res: Response) => void;
    let resolved = false;
    let sentBody: Record<string, unknown> | null = null;

    mockConflictsFetch(buildAdminUser(), async (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judging/conflicts')) {
        return jsonResponse({
          conflicts: [
            resolved
              ? makeConflict('c1', 'CONFIRMED_CONFLICT', {
                  resolutionNote: 'Confirmed team overlap',
                })
              : makeConflict('c1', 'PENDING_REVIEW'),
          ],
        });
      }
      if (
        url.endsWith('/api/admin/competitions/comp_1/judging/conflicts/c1') &&
        init?.method === 'PATCH'
      ) {
        patchCount += 1;
        sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    const resolveBtn = await screen.findByRole('button', { name: 'Resolve' }, { timeout: 5000 });
    await user.click(resolveBtn);

    // Validation: missing decision
    await user.click(screen.getByRole('button', { name: 'Confirm Resolution' }));
    expect(
      await screen.findByText('Select a resolution decision (CONFIRMED_CONFLICT or CLEARED).'),
    ).toBeInTheDocument();

    // Validation: blank note
    await user.selectOptions(screen.getByLabelText('Decision (required)'), 'CONFIRMED_CONFLICT');
    await user.type(screen.getByLabelText('Resolution note (required, 1–1000 characters)'), '   ');
    await user.click(screen.getByRole('button', { name: 'Confirm Resolution' }));
    expect(
      await screen.findByText('Resolution note is required (1–1000 characters).'),
    ).toBeInTheDocument();

    // Validation: missing confirmation checkbox
    const noteInput = screen.getByLabelText('Resolution note (required, 1–1000 characters)');
    await user.clear(noteInput);
    await user.type(noteInput, '  Confirmed team overlap  ');
    await user.click(screen.getByRole('button', { name: 'Confirm Resolution' }));
    expect(
      await screen.findByText('Confirm the resolution decision before submitting.'),
    ).toBeInTheDocument();

    // Confirm and submit -> pending prevents duplicate click
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Confirm Resolution' }));
    expect(screen.getByRole('button', { name: 'Resolving...' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Resolving...' }));
    expect(patchCount).toBe(1);
    expect(sentBody).toEqual({
      decision: 'CONFIRMED_CONFLICT',
      resolutionNote: 'Confirmed team overlap',
    });

    resolved = true;
    resolvePatch(
      jsonResponse({
        conflict: makeConflict('c1', 'CONFIRMED_CONFLICT', {
          resolutionNote: 'Confirmed team overlap',
        }),
        assignmentStatus: 'RECUSED',
        accessRestored: false,
      }),
    );

    expect(
      await screen.findByText(
        'Resolved conflict c1 as CONFIRMED_CONFLICT (assignment status: RECUSED).',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Pending Review (0)')).toBeInTheDocument();
    expect(screen.getByText('Resolved Declarations (1)')).toBeInTheDocument();
  });

  it('preserves dialog inputs on error and refreshes on 409 conflict', async () => {
    const user = userEvent.setup();
    let listCalls = 0;

    mockConflictsFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      if (url.endsWith('/api/admin/competitions/comp_1/judging/conflicts')) {
        listCalls += 1;
        return jsonResponse({
          conflicts: [makeConflict('c1', 'PENDING_REVIEW')],
        });
      }
      if (
        url.endsWith('/api/admin/competitions/comp_1/judging/conflicts/c1') &&
        init?.method === 'PATCH'
      ) {
        return errorResponse('Conflict declaration has already been resolved.', 409);
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    const resolveBtn = await screen.findByRole('button', { name: 'Resolve' }, { timeout: 5000 });
    await user.click(resolveBtn);

    await user.selectOptions(screen.getByLabelText('Decision (required)'), 'CLEARED');
    await user.type(
      screen.getByLabelText('Resolution note (required, 1–1000 characters)'),
      'No overlap found',
    );
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Confirm Resolution' }));

    expect(
      await screen.findByText(
        'Conflict declaration has already been resolved.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Decision (required)')).toHaveValue('CLEARED');
    expect(screen.getByLabelText('Resolution note (required, 1–1000 characters)')).toHaveValue(
      'No overlap found',
    );
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
  });

  it('handles 403, 404, and retryable server errors', async () => {
    const user = userEvent.setup();
    let step = 0;

    mockConflictsFetch(buildAdminUser(), (url) => {
      if (url.endsWith('/api/admin/competitions/comp_1')) {
        return jsonResponse({ competition: makeCompetition() });
      }
      step += 1;
      if (step === 1) {
        return errorResponse('Temporary conflict fetch failure', 500);
      }
      if (step === 2) {
        return errorResponse('Forbidden competition access', 403);
      }
      return errorResponse('Competition not found.', 404);
    });

    const { unmount } = render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Unable to load judging conflicts', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Access denied', {}, { timeout: 5000 })).toBeInTheDocument();
    unmount();

    render(
      <AuthProvider>
        <AdminConflictsManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(
      await screen.findByText('Competition not found', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});
