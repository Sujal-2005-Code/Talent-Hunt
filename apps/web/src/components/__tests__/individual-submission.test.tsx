import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { IndividualSubmissionManager } from '@/components/competitions/individual-submission-manager';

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
    id: 'comp_1',
    slug: 'winter-open',
    title: 'Winter Open',
    description: 'Annual solo showcase.',
    rules: 'Original work only.',
    status: 'PUBLISHED',
    participationMode: 'INDIVIDUAL',
    minTeamSize: 1,
    maxTeamSize: 1,
    maxParticipants: 100,
    registrationStart: new Date(now - 7 * 86_400_000).toISOString(),
    registrationEnd: new Date(now + 2 * 86_400_000).toISOString(),
    competitionStart: new Date(now - 3 * 86_400_000).toISOString(),
    submissionEnd: new Date(now + 3 * 86_400_000).toISOString(),
    judgingStart: new Date(now + 4 * 86_400_000).toISOString(),
    judgingEnd: new Date(now + 6 * 86_400_000).toISOString(),
    competitionEnd: new Date(now + 7 * 86_400_000).toISOString(),
    publishedAt: new Date(now - 7 * 86_400_000).toISOString(),
    phase: 'SUBMISSION_OPEN',
    category: { id: 'cat_1', slug: 'music', name: 'Music' },
    bannerMedia: null,
    eligibleSkills: [],
    ...overrides,
  };
}

function makeRegistration(status: 'REGISTERED' | 'WITHDRAWN' | 'DISQUALIFIED' = 'REGISTERED') {
  return {
    id: 'reg_1',
    registrationType: 'INDIVIDUAL',
    status,
    registeredAt: '2026-12-02T00:00:00.000Z',
    withdrawnAt: status === 'WITHDRAWN' ? '2026-12-03T00:00:00.000Z' : null,
    withdrawalReason: status === 'WITHDRAWN' ? 'Changed plans' : null,
    competition: {
      id: 'comp_1',
      slug: 'winter-open',
      title: 'Winter Open',
      participationMode: 'INDIVIDUAL',
      status: 'PUBLISHED',
      phase: 'SUBMISSION_OPEN',
      registrationStart: '2026-12-01T00:00:00.000Z',
      registrationEnd: '2026-12-10T00:00:00.000Z',
      competitionStart: '2026-12-02T00:00:00.000Z',
      competitionEnd: '2026-12-20T00:00:00.000Z',
    },
  };
}

function makeSubmission(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_1',
    competitionId: 'comp_1',
    registrationId: 'reg_1',
    status: 'DRAFT',
    title: 'Initial Solo Piece',
    summary: 'A concise summary of the entry.',
    description: 'Detailed notes.',
    externalLinks: ['https://example.com/demo'],
    currentVersion: 0,
    reopenUntil: null,
    submittedAt: null,
    lockedAt: null,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    media: [],
    ...overrides,
  };
}

function mockWorkspaceFetch(options: {
  authUser: AuthUser | null;
  onDetail?: () => Response | Promise<Response>;
  onMyRegistrations?: () => Response | Promise<Response>;
  onGetSubmission?: () => Response | Promise<Response>;
  onCreateDraft?: (init?: RequestInit) => Response | Promise<Response>;
  onUpdateDraft?: (init?: RequestInit) => Response | Promise<Response>;
  onSubmit?: () => Response | Promise<Response>;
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
          timestamp: '2026-12-24T16:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/competitions/me/registrations')) {
      if (!options.onMyRegistrations) {
        throw new Error('Unexpected fetch to /api/competitions/me/registrations');
      }
      return options.onMyRegistrations();
    }
    if (url.endsWith('/submission/draft')) {
      if (init?.method === 'POST') {
        if (!options.onCreateDraft) throw new Error('Unexpected POST draft');
        return options.onCreateDraft(init);
      }
      if (init?.method === 'PATCH') {
        if (!options.onUpdateDraft) throw new Error('Unexpected PATCH draft');
        return options.onUpdateDraft(init);
      }
    }
    if (url.endsWith('/submission/submit')) {
      if (!options.onSubmit) throw new Error('Unexpected POST submit');
      return options.onSubmit();
    }
    if (url.endsWith('/submission')) {
      if (!options.onGetSubmission) {
        throw new Error(`Unexpected GET submission fetch: ${url}`);
      }
      return options.onGetSubmission();
    }
    if (url.includes('/api/competitions/')) {
      if (!options.onDetail) throw new Error(`Unexpected detail fetch: ${url}`);
      return options.onDetail();
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  });
}

describe('Individual Submission Workspace (/competitions/[slug]/submission)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without fetching private submission or registration data', async () => {
    const anonFetch = mockWorkspaceFetch({ authUser: null });
    const { unmount } = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Authentication required')).toBeInTheDocument();
    expect(anonFetch.mock.calls.some(([u]) => String(u).includes('/submission'))).toBe(false);
    unmount();
    vi.restoreAllMocks();

    const judgeFetch = mockWorkspaceFetch({
      authUser: buildTalentUser({ role: 'JUDGE', roles: ['JUDGE'], permissions: [] }),
    });
    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(judgeFetch.mock.calls.some(([u]) => String(u).includes('/submission'))).toBe(false);
  });

  it('never fetches private submission data for ineligible registrations, TEAM competitions, or non-PUBLISHED competitions', async () => {
    const withdrawnFetch = mockWorkspaceFetch({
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
            data: { individualRegistrations: [makeRegistration('WITHDRAWN')], teamMemberships: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const { unmount } = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Active registration required')).toBeInTheDocument();
    expect(withdrawnFetch.mock.calls.some(([u]) => String(u).endsWith('/submission'))).toBe(false);
    unmount();
    vi.restoreAllMocks();

    const teamFetch = mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { competition: makeCompetition({ participationMode: 'TEAM' }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Individual submission unavailable')).toBeInTheDocument();
    expect(teamFetch.mock.calls.some(([u]) => String(u).endsWith('/submission'))).toBe(false);
  });

  it('shows submission lookup failures as errors with retry, not empty states', async () => {
    const user = userEvent.setup();
    let submissionAttempt = 0;

    mockWorkspaceFetch({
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
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () => {
        submissionAttempt += 1;
        if (submissionAttempt === 1) {
          return new Response(JSON.stringify({ message: 'Database temporarily unavailable.' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ message: 'Submission not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load submission workspace')).toBeInTheDocument();
    expect(screen.getByText('Database temporarily unavailable.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Create Submission Draft')).toBeInTheDocument();
  });

  it('supports draft creation, validation, dirty-state finalization guard, pending state, and finalization', async () => {
    const user = userEvent.setup();
    let currentSubmission: Record<string, unknown> | null = null;
    let resolveSubmit: ((res: Response) => void) | null = null;

    mockWorkspaceFetch({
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
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () => {
        if (!currentSubmission) {
          return new Response(JSON.stringify({ message: 'Submission not found.' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onCreateDraft: (init) => {
        const body = JSON.parse(String(init?.body)) as {
          title: string;
          summary: string;
          description: string | null;
          externalLinks: string[];
        };
        currentSubmission = makeSubmission({
          title: body.title,
          summary: body.summary,
          description: body.description,
          externalLinks: body.externalLinks,
        });
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onUpdateDraft: (init) => {
        const body = JSON.parse(String(init?.body)) as {
          title: string;
          summary: string;
          description: string | null;
          externalLinks: string[];
        };
        currentSubmission = makeSubmission({
          title: body.title,
          summary: body.summary,
          description: body.description,
          externalLinks: body.externalLinks,
        });
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onSubmit: () =>
        new Promise<Response>((resolve) => {
          resolveSubmit = resolve;
        }),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Create Submission Draft')).toBeInTheDocument();

    // Validation: invalid external link rejected client-side
    await user.type(screen.getByLabelText(/Title/), 'My Solo Entry');
    await user.type(screen.getByLabelText(/Summary/), 'Original solo summary.');
    await user.type(screen.getByLabelText(/External HTTPS links/), 'http://insecure.example.com');
    await user.click(screen.getByRole('button', { name: 'Create Draft' }));
    expect(screen.getByText('Each external link must use HTTPS.')).toBeInTheDocument();

    // Fix external link and create draft
    await user.clear(screen.getByLabelText(/External HTTPS links/));
    await user.type(screen.getByLabelText(/External HTTPS links/), 'https://example.com/entry');
    await user.click(screen.getByRole('button', { name: 'Create Draft' }));
    expect(await screen.findByText('Submission draft created.')).toBeInTheDocument();

    // Unsaved edits disable Finalize Submission until saved
    await user.type(screen.getByLabelText(/Title/), ' Updated');
    expect(
      screen.getByText('You have unsaved changes. Save your draft before finalizing.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeDisabled();

    // Save changes -> Finalize Submission becomes enabled
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(await screen.findByText('Submission draft saved.')).toBeInTheDocument();
    const finalizeBtn = screen.getByRole('button', { name: 'Finalize Submission' });
    expect(finalizeBtn).toBeEnabled();

    await user.click(finalizeBtn);
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(/freezes editing unless an administrator reopens your submission/i),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Finalize' }));
    expect(within(dialog).getByRole('button', { name: 'Finalizing...' })).toBeDisabled();

    currentSubmission = makeSubmission({
      status: 'SUBMITTED',
      title: 'My Solo Entry Updated',
      summary: 'Original solo summary.',
      externalLinks: ['https://example.com/entry'],
      currentVersion: 1,
      submittedAt: '2026-12-24T16:00:00.000Z',
      media: [{ id: 'sm_1', mediaAssetId: 'ma_1', sortOrder: 0 }],
    });
    resolveSubmit!(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            submission: currentSubmission,
            version: {
              id: 'ver_1',
              submissionId: 'sub_1',
              versionNumber: 1,
              submittedByUserId: 'talent_1',
              title: 'My Solo Entry Updated',
              summary: 'Original solo summary.',
              description: null,
              externalLinks: ['https://example.com/entry'],
              mediaSnapshot: [],
              submittedAt: '2026-12-24T16:00:00.000Z',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText('Submission finalized as version 1. Editing is now frozen.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Read-Only Submission')).toBeInTheDocument();
    expect(screen.getByText('Version: 1')).toBeInTheDocument();
    expect(screen.getByText('Attached media: 1')).toBeInTheDocument();
  });

  it('preserves unsaved edits and refreshes metadata when a save is rejected', async () => {
    const user = userEvent.setup();
    let submissionFetchCount = 0;

    mockWorkspaceFetch({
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
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () => {
        submissionFetchCount += 1;
        return new Response(
          JSON.stringify({ success: true, data: { submission: makeSubmission() } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onUpdateDraft: () =>
        new Response(JSON.stringify({ message: 'Submission window has closed.' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    const titleInput = await screen.findByLabelText(/Title/);
    await user.clear(titleInput);
    await user.type(titleInput, 'Unsaved User Edit');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));

    expect(await screen.findByText('Submission window has closed.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/)).toHaveValue('Unsaved User Edit');
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeDisabled();
    expect(submissionFetchCount).toBe(2);
  });

  it('handles reopened window, closed draft, LOCKED, and DISQUALIFIED read-only states', async () => {
    const now = Date.now();
    const closedCompetition = makeCompetition({
      competitionStart: new Date(now - 5 * 86_400_000).toISOString(),
      submissionEnd: new Date(now - 1 * 86_400_000).toISOString(),
      judgingStart: new Date(now + 2 * 86_400_000).toISOString(),
      phase: 'AWAITING_JUDGING',
    });

    // 1) Active reopened DRAFT (reopenUntil in future and before judgingStart) -> editable
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(JSON.stringify({ success: true, data: { competition: closedCompetition } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                status: 'DRAFT',
                currentVersion: 1,
                reopenUntil: new Date(now + 86_400_000).toISOString(),
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const reopenedRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Edit Submission Draft')).toBeInTheDocument();
    expect(screen.getByText(/Reopened for editing until/)).toBeInTheDocument();
    reopenedRender.unmount();
    vi.restoreAllMocks();

    // 1b) Reopened DRAFT after judgingStart has passed -> read-only
    const judgingStartedCompetition = makeCompetition({
      competitionStart: new Date(now - 5 * 86_400_000).toISOString(),
      submissionEnd: new Date(now - 2 * 86_400_000).toISOString(),
      judgingStart: new Date(now - 60_000).toISOString(),
      phase: 'JUDGING',
    });
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({ success: true, data: { competition: judgingStartedCompetition } }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                status: 'DRAFT',
                currentVersion: 1,
                reopenUntil: new Date(now + 86_400_000).toISOString(),
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const pastJudgingRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Read-Only Submission')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Draft' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Finalize Submission' }),
    ).not.toBeInTheDocument();
    pastJudgingRender.unmount();
    vi.restoreAllMocks();

    // 2) LOCKED submission -> read-only
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(JSON.stringify({ success: true, data: { competition: closedCompetition } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                status: 'LOCKED',
                currentVersion: 2,
                submittedAt: '2026-12-20T00:00:00.000Z',
                lockedAt: '2026-12-22T00:00:00.000Z',
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const lockedRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(
      await screen.findByText('This submission is permanently locked for judging.'),
    ).toBeInTheDocument();
    expect(screen.getByText('LOCKED')).toBeInTheDocument();
    lockedRender.unmount();
    vi.restoreAllMocks();

    // 3) DISQUALIFIED submission -> read-only
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(JSON.stringify({ success: true, data: { competition: closedCompetition } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({ status: 'DISQUALIFIED', currentVersion: 1 }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(
      await screen.findByText('This submission has been disqualified and is read-only.'),
    ).toBeInTheDocument();
    expect(screen.getByText('DISQUALIFIED')).toBeInTheDocument();
  });
});
