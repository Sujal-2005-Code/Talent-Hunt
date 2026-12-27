import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { JudgeWorkspaceManager } from '@/components/competitions/judge-workspace-manager';

function buildJudgeUser(overrides?: Partial<AuthUser>): AuthUser {
  return {
    id: 'judge_1',
    fullName: 'Ada Lovelace',
    email: 'ada@judges.test',
    role: 'JUDGE',
    roles: ['JUDGE'],
    permissions: ['competition:view_assigned', 'competition:score_assigned'],
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCompetitionSummary() {
  return {
    id: 'comp_1',
    slug: 'winter-open',
    title: 'Winter Open',
    judgingStart: '2026-12-20T00:00:00.000Z',
    judgingEnd: '2026-12-30T00:00:00.000Z',
  };
}

function makeCriteria() {
  return [
    {
      id: 'crit_1',
      name: 'Originality',
      description: 'Creative originality',
      maxScore: 10,
      weightBps: 6000,
      sortOrder: 1,
      isRequired: true,
    },
    {
      id: 'crit_2',
      name: 'Execution',
      description: 'Technical craft',
      maxScore: 20,
      weightBps: 4000,
      sortOrder: 2,
      isRequired: true,
    },
  ];
}

function makeAssignedSubmission(
  submissionId: string,
  title: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    submissionId,
    assignmentId: `asgn_${submissionId}`,
    assignmentStatus: 'ASSIGNED',
    lockedVersion: {
      id: `ver_${submissionId}`,
      versionNumber: 2,
      title,
      summary: `${title} summary`,
      description: `${title} detailed notes`,
      externalLinks: ['https://example.com/demo'],
      media: [],
      submittedAt: '2026-12-19T10:00:00.000Z',
    },
    scoreStatus: 'NONE',
    hasDraft: false,
    isFinalized: false,
    score: null,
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

function mockJudgingFetch(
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
    if (url.includes('/api/competitions/')) {
      return handler(url, init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe('Judge Workspace (/competitions/[slug]/judging)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling judging APIs', async () => {
    const fetchSpy = mockJudgingFetch(
      buildJudgeUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      () => {
        throw new Error('Should not call judging APIs');
      },
    );

    render(
      <AuthProvider>
        <JudgeWorkspaceManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/judging/'))).toBe(false);
  });

  it('loads assigned locked submissions, validates draft bounds, prevents duplicate saves, and preserves inputs on failure', async () => {
    const user = userEvent.setup();
    let putCount = 0;
    let resolveSave!: (res: Response) => void;
    let failNextSave = true;

    const initialSub = makeAssignedSubmission('sub_1', 'Acoustic Piece');
    const savedSub = makeAssignedSubmission('sub_1', 'Acoustic Piece', {
      assignmentStatus: 'IN_PROGRESS',
      scoreStatus: 'DRAFT',
      hasDraft: true,
      score: {
        id: 'score_1',
        status: 'DRAFT',
        hasDraft: true,
        isFinalized: false,
        weightedScore: null,
        revisionNumber: null,
        finalizedAt: null,
        overallComment: 'Strong opening',
        items: [{ criterionId: 'crit_1', rawScore: 8.5, comment: 'Original motif' }],
        updatedAt: '2026-12-25T11:00:00.000Z',
      },
    });

    mockJudgingFetch(buildJudgeUser(), (url, init) => {
      if (url.endsWith('/api/competitions/winter-open/judging/submissions')) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submissions: [initialSub],
        });
      }
      if (url.endsWith('/api/competitions/winter-open/judging/submissions/sub_1')) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submission: initialSub,
        });
      }
      if (
        url.endsWith('/api/competitions/winter-open/judging/submissions/sub_1/score') &&
        init?.method === 'PUT'
      ) {
        putCount += 1;
        if (failNextSave) {
          failNextSave = false;
          return errorResponse('Temporary save error', 500);
        }
        return new Promise<Response>((resolve) => {
          resolveSave = resolve;
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <JudgeWorkspaceManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Acoustic Piece summary', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Originality')).toBeInTheDocument();
    expect(screen.getByText('Execution')).toBeInTheDocument();

    const crit1Score = screen.getByLabelText('Score (0–10)');
    await user.type(crit1Score, '11');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(
      await screen.findByText('Score for "Originality" must be between 0 and 10.'),
    ).toBeInTheDocument();
    expect(putCount).toBe(0);

    await user.clear(crit1Score);
    await user.type(crit1Score, '8.555');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(
      await screen.findByText(
        'Score for "Originality" must be a non-negative number with at most 2 decimal places.',
      ),
    ).toBeInTheDocument();

    await user.clear(crit1Score);
    await user.type(crit1Score, '8.5');
    await user.type(
      screen.getByLabelText('Overall comment (optional, max 2000 characters)'),
      'Strong opening',
    );

    // First PUT fails -> inputs preserved
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(await screen.findByText('Temporary save error')).toBeInTheDocument();
    expect(screen.getByLabelText('Score (0–10)')).toHaveValue('8.5');
    expect(screen.getByLabelText('Overall comment (optional, max 2000 characters)')).toHaveValue(
      'Strong opening',
    );

    // Second PUT stays pending -> duplicate click ignored
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(screen.getByRole('button', { name: 'Saving Draft...' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Saving Draft...' }));
    expect(putCount).toBe(2);

    resolveSave(
      jsonResponse({
        competition: makeCompetitionSummary(),
        criteria: makeCriteria(),
        submission: savedSub,
      }),
    );

    expect(
      await screen.findByText('Saved draft score for "Acoustic Piece".', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Score' })).toBeDisabled();
    expect(
      screen.getByText(
        'All active rubric criteria must be scored in your saved draft before finalizing.',
      ),
    ).toBeInTheDocument();
  });

  it('requires confirmation to finalize when all criteria are scored, displays weightedScore, and locks editing', async () => {
    const user = userEvent.setup();
    const draftComplete = makeAssignedSubmission('sub_1', 'Acoustic Piece', {
      assignmentStatus: 'IN_PROGRESS',
      scoreStatus: 'DRAFT',
      hasDraft: true,
      score: {
        id: 'score_1',
        status: 'DRAFT',
        hasDraft: true,
        isFinalized: false,
        weightedScore: null,
        revisionNumber: null,
        finalizedAt: null,
        overallComment: 'Well done',
        items: [
          { criterionId: 'crit_1', rawScore: 9, comment: null },
          { criterionId: 'crit_2', rawScore: 18, comment: null },
        ],
        updatedAt: '2026-12-25T11:00:00.000Z',
      },
    });
    const finalizedSub = makeAssignedSubmission('sub_1', 'Acoustic Piece', {
      assignmentStatus: 'COMPLETED',
      scoreStatus: 'FINALIZED',
      hasDraft: false,
      isFinalized: true,
      score: {
        id: 'score_1',
        status: 'FINALIZED',
        hasDraft: false,
        isFinalized: true,
        weightedScore: '90.0000',
        revisionNumber: 1,
        finalizedAt: '2026-12-25T12:00:00.000Z',
        overallComment: 'Well done',
        items: [
          { criterionId: 'crit_1', rawScore: 9, comment: null },
          { criterionId: 'crit_2', rawScore: 18, comment: null },
        ],
        updatedAt: '2026-12-25T12:00:00.000Z',
      },
    });

    mockJudgingFetch(buildJudgeUser(), (url, init) => {
      if (url.endsWith('/api/competitions/winter-open/judging/submissions')) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submissions: [draftComplete],
        });
      }
      if (url.endsWith('/api/competitions/winter-open/judging/submissions/sub_1')) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submission: draftComplete,
        });
      }
      if (
        url.endsWith('/api/competitions/winter-open/judging/submissions/sub_1/score/finalize') &&
        init?.method === 'POST'
      ) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submission: finalizedSub,
          finalizedRevision: {
            id: 'rev_1',
            submissionScoreId: 'score_1',
            revisionNumber: 1,
            revisionType: 'INITIAL',
            status: 'FINALIZED',
            weightedScore: '90.0000',
            overallComment: 'Well done',
            createdAt: '2026-12-25T12:00:00.000Z',
          },
        });
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <JudgeWorkspaceManager slug="winter-open" />
      </AuthProvider>,
    );

    const finalizeButton = await screen.findByRole(
      'button',
      { name: 'Finalize Score' },
      { timeout: 5000 },
    );
    expect(finalizeButton).toBeEnabled();
    await user.click(finalizeButton);

    expect(await screen.findByText('Confirm Score Finalization')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm & Finalize' }));

    expect(
      await screen.findByText(
        'Finalized score for "Acoustic Piece" (weighted score: 90.0000).',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Finalized (Locked)')).toBeInTheDocument();
    expect(screen.getByLabelText('Score (0–10)')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save Draft' })).not.toBeInTheDocument();
  });

  it('declares conflict of interest and refreshes queue after success', async () => {
    const user = userEvent.setup();
    let conflictSubmitted = false;
    const sub1 = makeAssignedSubmission('sub_1', 'Acoustic Piece');

    mockJudgingFetch(buildJudgeUser(), (url, init) => {
      if (url.endsWith('/api/competitions/winter-open/judging/submissions')) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submissions: conflictSubmitted ? [] : [sub1],
        });
      }
      if (url.endsWith('/api/competitions/winter-open/judging/submissions/sub_1')) {
        return jsonResponse({
          competition: makeCompetitionSummary(),
          criteria: makeCriteria(),
          submission: sub1,
        });
      }
      if (
        url.endsWith('/api/competitions/winter-open/judging/conflicts') &&
        init?.method === 'POST'
      ) {
        conflictSubmitted = true;
        return jsonResponse(
          {
            conflict: {
              id: 'conf_1',
              competitionId: 'comp_1',
              submissionId: 'sub_1',
              assignmentId: 'asgn_sub_1',
              judgeId: 'cj_1',
              judgeUserId: 'judge_1',
              reason: 'Worked on this project',
              status: 'PENDING_REVIEW',
              reviewedById: null,
              resolutionNote: null,
              reviewedAt: null,
              createdAt: '2026-12-25T12:00:00.000Z',
              updatedAt: '2026-12-25T12:00:00.000Z',
            },
          },
          201,
        );
      }
      throw new Error(`Unhandled URL: ${url}`);
    });

    render(
      <AuthProvider>
        <JudgeWorkspaceManager slug="winter-open" />
      </AuthProvider>,
    );

    const declareBtn = await screen.findByRole(
      'button',
      { name: 'Declare Conflict' },
      { timeout: 5000 },
    );
    await user.click(declareBtn);
    await user.type(
      screen.getByLabelText('Reason (required, 1–1000 characters)'),
      'Worked on this project',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm Conflict' }));

    expect(
      await screen.findByText(
        'Conflict of interest declared for "Acoustic Piece". The submission has been removed from your active queue.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('No assigned submissions')).toBeInTheDocument();
  });

  it('handles closed judging window (409), forbidden (403), not found (404), and retry', async () => {
    const user = userEvent.setup();
    let step = 0;

    mockJudgingFetch(buildJudgeUser(), () => {
      step += 1;
      if (step === 1) {
        return errorResponse('Judging window has closed.', 409);
      }
      if (step === 2) {
        return errorResponse('You are not an active eligible judge for this competition.', 403);
      }
      return errorResponse('Competition not found.', 404);
    });

    const { unmount } = render(
      <AuthProvider>
        <JudgeWorkspaceManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Judging window unavailable', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('Judging access unavailable', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    unmount();

    render(
      <AuthProvider>
        <JudgeWorkspaceManager slug="winter-open" />
      </AuthProvider>,
    );
    await waitFor(
      () => {
        expect(screen.getByText('Competition not found')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });
});
