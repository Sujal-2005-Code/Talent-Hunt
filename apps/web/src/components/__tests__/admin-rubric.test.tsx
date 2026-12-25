import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminRubricManager } from '@/components/competitions/admin-rubric-manager';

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

function makeCriterion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'crit_1',
    competitionId: 'comp_1',
    name: 'Technical Execution',
    description: 'Precision and control.',
    maxScore: 100,
    weightBps: 5000,
    sortOrder: 0,
    isRequired: true,
    isActive: true,
    createdAt: '2026-12-25T08:00:00.000Z',
    updatedAt: '2026-12-25T08:00:00.000Z',
    ...overrides,
  };
}

function mockAdminRubricFetch(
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

describe('Admin Evaluation Rubric (/admin/competitions/[competitionId]/criteria)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling the criteria API', async () => {
    const fetchSpy = mockAdminRubricFetch(
      buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call criteria API');
      },
    );

    render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/criteria'))).toBe(false);
  });

  it('shows loading, empty, frozen, and active criteria states cleanly', async () => {
    let resolveList: ((res: Response) => void) | null = null;
    mockAdminRubricFetch(
      buildAdminUser(),
      () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
    );

    const loadingRender = render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Loading rubric criteria...')).toBeInTheDocument();
    resolveList!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            competitionId: 'comp_1',
            criteria: [],
            totalActiveWeightBps: 0,
            isFrozen: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    expect(await screen.findByText('No rubric criteria yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Criterion' })).toBeEnabled();
    loadingRender.unmount();

    mockAdminRubricFetch(
      buildAdminUser(),
      () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competitionId: 'comp_1',
              criteria: [makeCriterion()],
              totalActiveWeightBps: 5000,
              isFrozen: true,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('FROZEN')).toBeInTheDocument();
    expect(screen.getByText('5000 bps (50.00%)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Criterion' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
  });

  it('supports create, edit, and deactivate with validation, pending guard, and refresh', async () => {
    const user = userEvent.setup();
    let criteriaList: Array<ReturnType<typeof makeCriterion>> = [];
    let createCalls = 0;
    let updateCalls = 0;
    let deactivateCalls = 0;
    let resolveCreate: ((res: Response) => void) | null = null;
    let resolveDeactivate: ((res: Response) => void) | null = null;

    mockAdminRubricFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/criteria') && init?.method === 'POST') {
        createCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }
      if (url.includes('/criteria/crit_1') && init?.method === 'PATCH') {
        updateCalls += 1;
        const body = JSON.parse(String(init.body));
        const updated = makeCriterion({
          id: 'crit_1',
          name: body.name,
          maxScore: body.maxScore,
          weightBps: body.weightBps,
        });
        criteriaList = [updated];
        return new Response(
          JSON.stringify({
            success: true,
            data: { criterion: updated, totalActiveWeightBps: updated.weightBps },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/criteria/crit_1') && init?.method === 'DELETE') {
        deactivateCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveDeactivate = resolve;
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competitionId: 'comp_1',
            criteria: criteriaList,
            totalActiveWeightBps: criteriaList
              .filter((c) => c.isActive)
              .reduce((sum, c) => sum + c.weightBps, 0),
            isFrozen: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_1" />
      </AuthProvider>,
    );

    const addBtn = await screen.findByRole('button', { name: 'Add Criterion' });
    await user.click(addBtn);

    // Validation failure preserves inputs
    await user.type(screen.getByLabelText(/Name/), '   ');
    await user.click(screen.getByRole('button', { name: 'Create Criterion' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Criterion name is required.');
    expect(createCalls).toBe(0);

    await user.clear(screen.getByLabelText(/Name/));
    await user.type(screen.getByLabelText(/Name/), 'Originality');
    await user.click(screen.getByRole('button', { name: 'Create Criterion' }));
    expect(createCalls).toBe(1);
    expect(screen.getByRole('button', { name: 'Creating...' })).toBeDisabled();

    const createdCriterion = makeCriterion({
      id: 'crit_1',
      name: 'Originality',
      weightBps: 2500,
    });
    criteriaList = [createdCriterion];
    resolveCreate!(
      new Response(
        JSON.stringify({
          success: true,
          data: { criterion: createdCriterion, totalActiveWeightBps: 2500 },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(await screen.findByText('Criterion "Originality" created.')).toBeInTheDocument();
    expect(await screen.findByText('Originality')).toBeInTheDocument();

    // Edit criterion
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const nameInput = screen.getByLabelText(/Name/);
    expect(nameInput).toHaveValue('Originality');
    await user.clear(nameInput);
    await user.type(nameInput, 'Originality & Impact');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(updateCalls).toBe(1);
    expect(
      await screen.findByText('Criterion "Originality & Impact" updated.'),
    ).toBeInTheDocument();

    // Deactivate cancel + confirm
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(screen.getByText('Confirm Criterion Deactivation')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deactivateCalls).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Deactivation' }));
    expect(deactivateCalls).toBe(1);
    expect(screen.getByRole('button', { name: 'Deactivating...' })).toBeDisabled();

    const deactivated = makeCriterion({
      id: 'crit_1',
      name: 'Originality & Impact',
      weightBps: 2500,
      isActive: false,
    });
    criteriaList = [deactivated];
    resolveDeactivate!(
      new Response(
        JSON.stringify({
          success: true,
          data: { criterion: deactivated, totalActiveWeightBps: 0 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText('Criterion "Originality & Impact" deactivated.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('INACTIVE')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    });
  });

  it('handles 403, 404, 409 conflict refresh preserving inputs, and retryable errors', async () => {
    const user = userEvent.setup();
    let listCalls = 0;
    let listMode: '403' | '404' | '500' | 'ok' = '403';
    const post409 = true;
    let isFrozenNow = false;

    mockAdminRubricFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/criteria') && init?.method === 'POST') {
        if (post409) {
          isFrozenNow = true;
          return new Response(
            JSON.stringify({
              message: 'Evaluation rubric is frozen after the first judge assignment.',
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }

      listCalls += 1;
      if (listMode === '403') {
        return new Response(JSON.stringify({ message: 'Forbidden rubric' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (listMode === '404') {
        return new Response(JSON.stringify({ message: 'Competition not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (listMode === '500') {
        return new Response(JSON.stringify({ message: 'Server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            competitionId: 'comp_1',
            criteria: [],
            totalActiveWeightBps: 0,
            isFrozen: isFrozenNow,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const first = render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    first.unmount();

    listMode = '404';
    const second = render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_missing" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Competition not found')).toBeInTheDocument();
    second.unmount();

    listMode = '500';
    render(
      <AuthProvider>
        <AdminRubricManager competitionId="comp_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Unable to load rubric')).toBeInTheDocument();

    listMode = 'ok';
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    const addBtn = await screen.findByRole('button', { name: 'Add Criterion' });
    const callsBefore409 = listCalls;

    await user.click(addBtn);
    await user.type(screen.getByLabelText(/Name/), 'Preserved Name');
    await user.click(screen.getByRole('button', { name: 'Create Criterion' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Evaluation rubric is frozen after the first judge assignment.',
    );
    expect(screen.getByLabelText(/Name/)).toHaveValue('Preserved Name');
    await waitFor(() => {
      expect(listCalls).toBe(callsBefore409 + 1);
      expect(screen.getByText('FROZEN')).toBeInTheDocument();
    });
  });
});
