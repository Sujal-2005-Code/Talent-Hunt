import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { AdminResultsManager } from '@/components/competitions/admin-results-manager';

function mockAdminSessionAndResults(
  userOverrides: Record<string, unknown> | null,
  handlers: {
    preview?: () => Response | Promise<Response>;
    publish?: (init?: RequestInit) => Response | Promise<Response>;
  },
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      if (!userOverrides) {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true, data: userOverrides }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/results/preview') && handlers.preview) {
      return handlers.preview();
    }
    if (url.includes('/results/publish') && handlers.publish) {
      return handlers.publish(init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

const ADMIN_USER = {
  id: 'adm_1',
  email: 'admin@example.test',
  fullName: 'Admin One',
  role: 'ADMIN',
  roles: ['ADMIN'],
  permissions: ['admin:access', 'competition:manage'],
  status: 'ACTIVE',
  emailVerified: true,
};

describe('Admin Results Preview & Publishing UI (/admin/competitions/[competitionId]/results)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling preview API', async () => {
    const fetchMock = mockAdminSessionAndResults(
      {
        ...ADMIN_USER,
        role: 'JUDGE',
        roles: ['JUDGE'],
        permissions: ['competition:view_assigned'],
      },
      {},
    );

    render(
      <AuthProvider>
        <AdminResultsManager competitionId="comp_1234" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('displays publication blockers and keeps publish disabled when blocked', async () => {
    mockAdminSessionAndResults(ADMIN_USER, {
      preview: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competitionId: 'comp_1234',
              status: 'PUBLISHED',
              judgingEnd: '2026-12-24T10:00:00.000Z',
              canPublish: false,
              blockers: [
                {
                  code: 'UNFINISHED_ASSIGNMENTS',
                  message: 'Submission sub_1234 has unfinished active judge assignments.',
                  submissionId: 'sub_1234',
                },
              ],
              results: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <AdminResultsManager competitionId="comp_1234" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Publication Blockers')).toBeInTheDocument();
    expect(screen.getByText('UNFINISHED_ASSIGNMENTS')).toBeInTheDocument();
    expect(
      screen.getByText('Submission sub_1234 has unfinished active judge assignments.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish Official Results' })).toBeNull();
  });

  it('validates awards, requires confirmation, prevents duplicate submit, and transitions to COMPLETED on publish', async () => {
    const user = userEvent.setup();
    let publishCalls = 0;
    let lastPublishBody = '';

    mockAdminSessionAndResults(ADMIN_USER, {
      preview: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competitionId: 'comp_1234',
              status: 'PUBLISHED',
              judgingEnd: '2026-12-24T10:00:00.000Z',
              canPublish: true,
              blockers: [],
              results: [
                {
                  submissionId: 'sub_alpha_1',
                  registrationId: 'reg_1',
                  lockedVersionId: 'ver_1',
                  rank: 1,
                  aggregatedScore: '85.1235',
                  judgeCount: 2,
                  awardTitle: null,
                },
                {
                  submissionId: 'sub_beta_2',
                  registrationId: 'reg_2',
                  lockedVersionId: 'ver_2',
                  rank: 1,
                  aggregatedScore: '85.1235',
                  judgeCount: 2,
                  awardTitle: null,
                },
                {
                  submissionId: 'sub_gamma_3',
                  registrationId: 'reg_3',
                  lockedVersionId: 'ver_3',
                  rank: 3,
                  aggregatedScore: '72.5000',
                  judgeCount: 2,
                  awardTitle: null,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      publish: async (init) => {
        publishCalls += 1;
        lastPublishBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              competitionId: 'comp_1234',
              status: 'COMPLETED',
              publishedAt: '2026-12-24T12:00:00.000Z',
              resultCount: 3,
              results: [
                {
                  submissionId: 'sub_alpha_1',
                  registrationId: 'reg_1',
                  lockedVersionId: 'ver_1',
                  rank: 1,
                  aggregatedScore: '85.1235',
                  judgeCount: 2,
                  awardTitle: 'Grand Champion',
                },
                {
                  submissionId: 'sub_beta_2',
                  registrationId: 'reg_2',
                  lockedVersionId: 'ver_2',
                  rank: 1,
                  aggregatedScore: '85.1235',
                  judgeCount: 2,
                  awardTitle: null,
                },
                {
                  submissionId: 'sub_gamma_3',
                  registrationId: 'reg_3',
                  lockedVersionId: 'ver_3',
                  rank: 3,
                  aggregatedScore: '72.5000',
                  judgeCount: 2,
                  awardTitle: null,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <AdminResultsManager competitionId="comp_1234" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Ranked Results Preview')).toBeInTheDocument();
    expect(screen.getAllByText('#1')).toHaveLength(2);
    expect(screen.getByText('#3')).toBeInTheDocument();
    expect(screen.getAllByText('85.1235')).toHaveLength(2);
    expect(screen.getByText('72.5000')).toBeInTheDocument();

    const awardInput = screen.getByLabelText('Award title for sub_alpha_1');
    await user.type(awardInput, 'x'.repeat(121));
    expect(
      screen.getByText('Award title for sub_alpha_1 must not exceed 120 characters.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish Official Results' })).toBeDisabled();

    await user.clear(awardInput);
    await user.type(awardInput, '  Grand Champion  ');

    await user.click(screen.getByRole('button', { name: 'Publish Official Results' }));
    expect(await screen.findByText('Confirm Official Results Publication')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm & Publish' }));
    await waitFor(() => {
      expect(screen.getByText('Published Official Standings')).toBeInTheDocument();
    });
    expect(publishCalls).toBe(1);
    expect(JSON.parse(lastPublishBody)).toEqual({
      awards: [{ submissionId: 'sub_alpha_1', awardTitle: 'Grand Champion' }],
    });
    expect(screen.getByText('Grand Champion')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish Official Results' })).toBeNull();
  });

  it('refreshes preview on 409 conflict and requires fresh confirmation', async () => {
    const user = userEvent.setup();
    let previewCalls = 0;

    mockAdminSessionAndResults(ADMIN_USER, {
      preview: () => {
        previewCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              competitionId: 'comp_1234',
              status: previewCalls === 1 ? 'PUBLISHED' : 'COMPLETED',
              judgingEnd: '2026-12-24T10:00:00.000Z',
              canPublish: previewCalls === 1,
              blockers:
                previewCalls === 1
                  ? []
                  : [
                      {
                        code: 'COMPETITION_ALREADY_COMPLETED',
                        message: 'Competition results have already been published.',
                      },
                    ],
              results: [
                {
                  submissionId: 'sub_alpha_1',
                  registrationId: 'reg_1',
                  lockedVersionId: 'ver_1',
                  rank: 1,
                  aggregatedScore: '90.0000',
                  judgeCount: 2,
                  awardTitle: null,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      publish: () =>
        new Response(
          JSON.stringify({
            statusCode: 409,
            message: 'Official results can only be published for PUBLISHED competitions.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <AdminResultsManager competitionId="comp_1234" />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Publish Official Results' }));
    await user.click(screen.getByRole('button', { name: 'Confirm & Publish' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Publication conflict:/);
      expect(screen.getByText('Published Official Standings')).toBeInTheDocument();
    });
    expect(previewCalls).toBe(2);
    expect(screen.queryByText('Confirm Official Results Publication')).toBeNull();
  });
});
