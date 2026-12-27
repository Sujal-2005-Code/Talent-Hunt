import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminSubmissionScoresManager } from '@/components/competitions/admin-submission-scores-manager';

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

function makeScoresResponse(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    competitionId: 'comp_1',
    submissionId: 'sub_1',
    competitionStatus: 'PUBLISHED',
    judgingStart: new Date(now - 86_400_000).toISOString(),
    submissionStatus: 'LOCKED',
    scores: [
      {
        submissionScoreId: 'score_1',
        assignmentId: 'asgn_1',
        assignmentStatus: 'COMPLETED',
        judgeLabel: 'Judge #1',
        currentRevision: {
          id: 'rev_1',
          revisionNumber: 1,
          revisionType: 'JUDGE_FINALIZATION',
          status: 'FINALIZED',
          previousRevisionId: null,
          weightedScore: '80.0000',
          overallComment: 'Strong entry',
          correctionReason: null,
          createdAt: '2026-12-25T10:00:00.000Z',
        },
        criterionScores: [
          {
            id: 'cs_1',
            criterionId: 'crit_1',
            criterionName: 'Craft',
            criterionMaxScore: 10,
            criterionWeightBps: 10000,
            rawScore: '8.00',
            comment: 'Clean execution',
          },
        ],
      },
    ],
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

function mockScoresFetch(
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

describe('Admin Submission Finalized Scores (/admin/competitions/[competitionId]/submissions/[submissionId]/scores)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling the scores API', async () => {
    const fetchSpy = mockScoresFetch(
      buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call scores API');
      },
    );

    render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/scores'))).toBe(false);
  });

  it('displays pseudonymous judge labels, revisions, criterion scores, and gates corrections on lifecycle', async () => {
    let completedMode = false;
    mockScoresFetch(buildAdminUser(), () =>
      jsonResponse(
        completedMode
          ? makeScoresResponse({ competitionStatus: 'COMPLETED' })
          : makeScoresResponse(),
      ),
    );

    const { unmount } = render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Judge #1', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Revision #1')).toBeInTheDocument();
    expect(screen.getByText('Weighted: 80.0000')).toBeInTheDocument();
    expect(screen.getByText('Craft')).toBeInTheDocument();
    expect(screen.getByText('8.00 / 10')).toBeInTheDocument();
    expect(screen.getByText('Strong entry')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Correct Score' })).toBeEnabled();
    unmount();

    completedMode = true;
    render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText(
        'Score corrections are disabled because the competition is COMPLETED (must be PUBLISHED).',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Correct Score' })).toBeDisabled();
  });

  it('validates correction inputs, prevents duplicate submit, and refreshes into Revision #2 with session history', async () => {
    const user = userEvent.setup();
    let postCount = 0;
    let resolvePost!: (res: Response) => void;
    let corrected = false;
    let sentBody: Record<string, unknown> | null = null;

    mockScoresFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/scores')) {
        return jsonResponse(
          corrected
            ? makeScoresResponse({
                scores: [
                  {
                    submissionScoreId: 'score_1',
                    assignmentId: 'asgn_1',
                    assignmentStatus: 'COMPLETED',
                    judgeLabel: 'Judge #1',
                    currentRevision: {
                      id: 'rev_2',
                      revisionNumber: 2,
                      revisionType: 'ADMIN_CORRECTION',
                      status: 'FINALIZED',
                      previousRevisionId: 'rev_1',
                      weightedScore: '95.0000',
                      overallComment: 'Strong entry',
                      correctionReason: 'Recounted craft score',
                      createdAt: '2026-12-25T12:00:00.000Z',
                    },
                    criterionScores: [
                      {
                        id: 'cs_2',
                        criterionId: 'crit_1',
                        criterionName: 'Craft',
                        criterionMaxScore: 10,
                        criterionWeightBps: 10000,
                        rawScore: '9.50',
                        comment: 'Clean execution',
                      },
                    ],
                  },
                ],
              })
            : makeScoresResponse(),
        );
      }
      if (url.endsWith('/scores/score_1/corrections') && init?.method === 'POST') {
        postCount += 1;
        sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Promise<Response>((resolve) => {
          resolvePost = resolve;
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    const openBtn = await screen.findByRole('button', { name: 'Correct Score' }, { timeout: 5000 });
    await user.click(openBtn);

    // Blank reason rejected
    await user.click(screen.getByRole('button', { name: 'Confirm & Apply Correction' }));
    expect(
      await screen.findByText('Correction reason is required (1–500 characters).'),
    ).toBeInTheDocument();

    // No-op change rejected
    await user.type(
      screen.getByLabelText('Correction reason (required, 1–500 characters)'),
      '  Recounted craft score  ',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm & Apply Correction' }));
    expect(
      await screen.findByText(
        'Correction must change at least one criterion score, criterion comment, or overall comment.',
      ),
    ).toBeInTheDocument();

    // Out-of-range score rejected
    const scoreInput = screen.getByLabelText('Score (0–10)');
    await user.clear(scoreInput);
    await user.type(scoreInput, '12');
    await user.click(screen.getByRole('button', { name: 'Confirm & Apply Correction' }));
    expect(
      await screen.findByText('Score for "Craft" must be between 0 and 10.'),
    ).toBeInTheDocument();

    // Missing confirmation checkbox rejected
    await user.clear(scoreInput);
    await user.type(scoreInput, '9.5');
    await user.click(screen.getByRole('button', { name: 'Confirm & Apply Correction' }));
    expect(
      await screen.findByText('Confirm the score correction before submitting.'),
    ).toBeInTheDocument();

    // Confirm and submit -> pending disables duplicate click
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Confirm & Apply Correction' }));
    expect(screen.getByRole('button', { name: 'Applying...' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Applying...' }));
    expect(postCount).toBe(1);
    expect(sentBody).toEqual({
      expectedRevisionNumber: 1,
      reason: 'Recounted craft score',
      items: [{ criterionId: 'crit_1', rawScore: '9.50', comment: 'Clean execution' }],
    });

    corrected = true;
    resolvePost(
      jsonResponse(
        {
          competitionId: 'comp_1',
          submissionId: 'sub_1',
          submissionScoreId: 'score_1',
          previousRevision: {
            id: 'rev_1',
            revisionNumber: 1,
            revisionType: 'JUDGE_FINALIZATION',
            status: 'SUPERSEDED',
            previousRevisionId: null,
            weightedScore: '80.0000',
            overallComment: 'Strong entry',
            correctionReason: null,
            createdById: 'judge_1',
            createdAt: '2026-12-25T10:00:00.000Z',
          },
          currentRevision: {
            id: 'rev_2',
            revisionNumber: 2,
            revisionType: 'ADMIN_CORRECTION',
            status: 'FINALIZED',
            previousRevisionId: 'rev_1',
            weightedScore: '95.0000',
            overallComment: 'Strong entry',
            correctionReason: 'Recounted craft score',
            createdById: 'admin_1',
            createdAt: '2026-12-25T12:00:00.000Z',
          },
          criterionScores: [],
        },
        201,
      ),
    );

    expect(
      await screen.findByText(
        'Corrected Judge #1 score to Revision #2 (weighted score: 95.0000).',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Revision #2')).toBeInTheDocument();
    expect(screen.getByText('Superseded Revisions (this session)')).toBeInTheDocument();
  });

  it('refreshes latest revision on 409 conflict, preserves user input, and requires fresh confirmation', async () => {
    const user = userEvent.setup();
    let listCalls = 0;

    mockScoresFetch(buildAdminUser(), (url, init) => {
      if (url.endsWith('/scores')) {
        listCalls += 1;
        return jsonResponse(
          makeScoresResponse({
            scores: [
              {
                submissionScoreId: 'score_1',
                assignmentId: 'asgn_1',
                assignmentStatus: 'COMPLETED',
                judgeLabel: 'Judge #1',
                currentRevision: {
                  id: listCalls > 1 ? 'rev_2' : 'rev_1',
                  revisionNumber: listCalls > 1 ? 2 : 1,
                  revisionType: listCalls > 1 ? 'ADMIN_CORRECTION' : 'JUDGE_FINALIZATION',
                  status: 'FINALIZED',
                  previousRevisionId: listCalls > 1 ? 'rev_1' : null,
                  weightedScore: listCalls > 1 ? '85.0000' : '80.0000',
                  overallComment: 'Strong entry',
                  correctionReason: listCalls > 1 ? 'Prior edit' : null,
                  createdAt: '2026-12-25T10:00:00.000Z',
                },
                criterionScores: [
                  {
                    id: 'cs_1',
                    criterionId: 'crit_1',
                    criterionName: 'Craft',
                    criterionMaxScore: 10,
                    criterionWeightBps: 10000,
                    rawScore: listCalls > 1 ? '8.50' : '8.00',
                    comment: 'Clean execution',
                  },
                ],
              },
            ],
          }),
        );
      }
      if (url.endsWith('/scores/score_1/corrections') && init?.method === 'POST') {
        return errorResponse(
          'Score revision conflict: expected revision 1, but current revision is 2.',
          409,
        );
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    const openBtn = await screen.findByRole('button', { name: 'Correct Score' }, { timeout: 5000 });
    await user.click(openBtn);

    const scoreInput = screen.getByLabelText('Score (0–10)');
    await user.clear(scoreInput);
    await user.type(scoreInput, '9.25');
    await user.type(
      screen.getByLabelText('Correction reason (required, 1–500 characters)'),
      'Second check',
    );
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Confirm & Apply Correction' }));

    expect(
      await screen.findByText(/The latest revision has been loaded/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Score (0–10)')).toHaveValue('9.25');
    expect(screen.getByLabelText('Correction reason (required, 1–500 characters)')).toHaveValue(
      'Second check',
    );
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await waitFor(() => {
      expect(listCalls).toBe(2);
    });
  });

  it('handles 403, 404, 409 COI, and retryable load errors', async () => {
    const user = userEvent.setup();
    let step = 0;

    mockScoresFetch(buildAdminUser(), () => {
      step += 1;
      if (step === 1) {
        return errorResponse('Temporary server error', 500);
      }
      if (step === 2) {
        return errorResponse('Conflict of interest: judge created this entry.', 409);
      }
      if (step === 3) {
        return errorResponse('Forbidden', 403);
      }
      return errorResponse('Submission not found.', 404);
    });

    const { unmount } = render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Unable to load finalized scores', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('Score governance unavailable', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Access denied', {}, { timeout: 5000 })).toBeInTheDocument();
    unmount();

    render(
      <AuthProvider>
        <AdminSubmissionScoresManager competitionId="comp_1" submissionId="sub_1" />
      </AuthProvider>,
    );
    expect(
      await screen.findByText('Submission or competition not found', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});
