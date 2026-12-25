import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { IndividualSubmissionManager } from '@/components/competitions/individual-submission-manager';
import * as mediaUpload from '@/lib/media-upload';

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

function makeMediaCapabilities(enabled = true): mediaUpload.MediaCapabilitiesData {
  return {
    enabled,
    provider: enabled ? 'cloudinary' : 'disabled',
    maxBytes: 50 * 1024 * 1024,
    limits: {
      PROFILE_AVATAR: { maxBytes: 2 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png'] },
      PROFILE_COVER: { maxBytes: 5 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png'] },
      PORTFOLIO_PHOTO: { maxBytes: 10 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png'] },
      PORTFOLIO_ARTWORK: { maxBytes: 10 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png'] },
      GENERAL_TALENT: { maxBytes: 10 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png'] },
      PORTFOLIO_VIDEO: {
        maxBytes: 50 * 1024 * 1024,
        maxDurationSeconds: 120,
        mimeTypes: ['video/mp4'],
      },
    },
  };
}

function makeMediaItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sm_1',
    mediaAssetId: 'ma_1',
    sortOrder: 0,
    caption: 'Stage photo',
    resourceType: 'IMAGE',
    category: 'PORTFOLIO_PHOTO',
    secureUrl: 'https://cdn.example.com/photo1.jpg',
    thumbnailUrl: 'https://cdn.example.com/photo1-thumb.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 800,
    durationSec: null,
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
  onCapabilities?: () => Response | Promise<Response>;
  onAttachMedia?: (init?: RequestInit) => Response | Promise<Response>;
  onDetachMedia?: (url: string) => Response | Promise<Response>;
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
    if (url.endsWith('/api/media/capabilities')) {
      if (options.onCapabilities) {
        return options.onCapabilities();
      }
      return new Response(JSON.stringify({ success: true, data: makeMediaCapabilities(true) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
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
    if (url.endsWith('/submission/media') && init?.method === 'POST') {
      if (!options.onAttachMedia) throw new Error('Unexpected POST submission/media');
      return options.onAttachMedia(init);
    }
    if (url.includes('/submission/media/') && init?.method === 'DELETE') {
      if (!options.onDetachMedia) throw new Error('Unexpected DELETE submission/media');
      return options.onDetachMedia(url);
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

    expect(await screen.findByText('Registered team required')).toBeInTheDocument();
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
    expect(screen.queryByRole('button', { name: 'Finalize Submission' })).not.toBeInTheDocument();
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

  it('renders attached media in sort order and keeps read-only submissions without upload or remove controls', async () => {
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
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                status: 'SUBMITTED',
                currentVersion: 1,
                media: [
                  makeMediaItem({
                    id: 'sm_2',
                    mediaAssetId: 'ma_2',
                    sortOrder: 1,
                    caption: 'Second item',
                    category: 'PORTFOLIO_ARTWORK',
                  }),
                  makeMediaItem({
                    id: 'sm_1',
                    mediaAssetId: 'ma_1',
                    sortOrder: 0,
                    caption: 'First item',
                    category: 'PORTFOLIO_PHOTO',
                  }),
                ],
              }),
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

    expect(await screen.findByText('Submission Media')).toBeInTheDocument();
    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('alt', 'First item');
    expect(images[1]).toHaveAttribute('alt', 'Second item');
    expect(screen.getByText('PORTFOLIO_PHOTO')).toBeInTheDocument();
    expect(screen.getByText('PORTFOLIO_ARTWORK')).toBeInTheDocument();
    expect(screen.queryByLabelText('Upload media file')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it('uploads to READY, attaches media, preserves unsaved text edits, and detaches without deleting the asset', async () => {
    const user = userEvent.setup();
    const deleteSpy = vi.spyOn(mediaUpload, 'deleteMediaAsset').mockResolvedValue();
    const uploadSpy = vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockResolvedValue({
      id: 'asset_ready_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      provider: 'cloudinary',
      providerAssetId: 'pub_1',
      secureUrl: 'https://cdn.example.com/new.jpg',
      thumbnailUrl: 'https://cdn.example.com/new-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 600,
      durationSec: null,
      status: 'READY',
      variants: null,
      createdAt: '2026-12-25T10:00:00.000Z',
    });

    let currentMedia: Array<Record<string, unknown>> = [];
    let attachPayload: string | undefined;
    let detachedUrl: string | undefined;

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
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { submission: makeSubmission({ media: currentMedia }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onAttachMedia: (init) => {
        attachPayload = typeof init?.body === 'string' ? init.body : undefined;
        currentMedia = [
          makeMediaItem({
            id: 'sm_new_1',
            mediaAssetId: 'asset_ready_1',
            caption: 'My live capture',
          }),
        ];
        return new Response(
          JSON.stringify({
            success: true,
            data: { submission: makeSubmission({ media: currentMedia }) },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onDetachMedia: (url) => {
        detachedUrl = url;
        currentMedia = [];
        return new Response(
          JSON.stringify({
            success: true,
            data: { submission: makeSubmission({ media: [] }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    const titleInput = await screen.findByLabelText(/Title/);
    await user.clear(titleInput);
    await user.type(titleInput, 'Unsaved Title Kept');
    await user.type(screen.getByLabelText(/Caption/), '  My live capture  ');

    const fileInput = screen.getByLabelText('Upload media file');
    const file = new File(['hello'], 'stage.jpg', { type: 'image/jpeg' });
    await user.upload(fileInput, file);

    expect(await screen.findByText('Media attached to submission draft.')).toBeInTheDocument();
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(attachPayload).toBe(
      JSON.stringify({ items: [{ mediaAssetId: 'asset_ready_1', caption: 'My live capture' }] }),
    );
    expect(screen.getByLabelText(/Title/)).toHaveValue('Unsaved Title Kept');
    expect(screen.getByText('1 of 10 attachments.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(
      await screen.findByText('Media attachment removed from submission.'),
    ).toBeInTheDocument();
    expect(detachedUrl).toContain('/submission/media/sm_new_1');
    expect(screen.getByLabelText(/Title/)).toHaveValue('Unsaved Title Kept');
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('retains uploaded asset on attach failure, blocks finalization, retries without re-upload, and dismisses without deletion', async () => {
    const user = userEvent.setup();
    const deleteSpy = vi.spyOn(mediaUpload, 'deleteMediaAsset').mockResolvedValue();
    const uploadSpy = vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockResolvedValue({
      id: 'asset_retry_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      provider: 'cloudinary',
      providerAssetId: 'pub_retry',
      secureUrl: 'https://cdn.example.com/retry.jpg',
      thumbnailUrl: 'https://cdn.example.com/retry-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 600,
      durationSec: null,
      status: 'READY',
      variants: null,
      createdAt: '2026-12-25T10:00:00.000Z',
    });

    let attachAttempt = 0;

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
      onGetSubmission: () =>
        new Response(JSON.stringify({ success: true, data: { submission: makeSubmission() } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onAttachMedia: () => {
        attachAttempt += 1;
        if (attachAttempt === 1) {
          return new Response(JSON.stringify({ message: 'Conflict attaching media.' }), {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                media: [makeMediaItem({ id: 'sm_retry', mediaAssetId: 'asset_retry_1' })],
              }),
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    const fileInput = await screen.findByLabelText('Upload media file');
    await user.upload(fileInput, new File(['img'], 'retry.jpg', { type: 'image/jpeg' }));

    expect(await screen.findByText('Conflict attaching media.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry Attach' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Retry Attach' }));
    expect(await screen.findByText('Media attached to submission draft.')).toBeInTheDocument();
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(attachAttempt).toBe(2);
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeEnabled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('reconciles ambiguous timeout on attach by refreshing submission and confirming attachment', async () => {
    const user = userEvent.setup();
    vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockResolvedValue({
      id: 'asset_timeout_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      provider: 'cloudinary',
      providerAssetId: 'pub_timeout',
      secureUrl: 'https://cdn.example.com/timeout.jpg',
      thumbnailUrl: 'https://cdn.example.com/timeout-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 600,
      durationSec: null,
      status: 'READY',
      variants: null,
      createdAt: '2026-12-25T10:00:00.000Z',
    });

    let getCount = 0;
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
        getCount += 1;
        const media =
          getCount === 1
            ? []
            : [makeMediaItem({ id: 'sm_timeout', mediaAssetId: 'asset_timeout_1' })];
        return new Response(
          JSON.stringify({ success: true, data: { submission: makeSubmission({ media }) } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onAttachMedia: () =>
        new Response(JSON.stringify({ message: 'Gateway timeout' }), {
          status: 504,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    const fileInput = await screen.findByLabelText('Upload media file');
    await user.upload(fileInput, new File(['img'], 'timeout.jpg', { type: 'image/jpeg' }));

    expect(await screen.findByText('Media attachment confirmed.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry Attach' })).not.toBeInTheDocument();
    expect(screen.getByText('1 of 10 attachments.')).toBeInTheDocument();
  });

  it('enforces 10-attachment limit, disabled storage, and blocks finalization while upload is active', async () => {
    const user = userEvent.setup();

    // 1) Disabled storage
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
      onGetSubmission: () =>
        new Response(JSON.stringify({ success: true, data: { submission: makeSubmission() } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      onCapabilities: () =>
        new Response(JSON.stringify({ success: true, data: makeMediaCapabilities(false) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    const disabledRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(
      await screen.findByText(
        'Cloud media storage is not configured in this environment. Uploading is disabled.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Upload media file')).toBeDisabled();
    disabledRender.unmount();
    vi.restoreAllMocks();

    // 2) 10-attachment limit
    const tenItems = Array.from({ length: 10 }, (_, idx) =>
      makeMediaItem({ id: `sm_${idx}`, mediaAssetId: `ma_${idx}`, sortOrder: idx }),
    );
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
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { submission: makeSubmission({ media: tenItems }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const limitRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );
    expect(await screen.findByText('10 of 10 attachments.')).toBeInTheDocument();
    expect(screen.getByLabelText('Upload media file')).toBeDisabled();
    limitRender.unmount();
    vi.restoreAllMocks();

    // 3) Active upload blocks finalization and supports cancellation
    vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockImplementation(({ onCancelHandle }) => {
      return new Promise((_, reject) => {
        onCancelHandle?.(() => reject(new Error('Upload cancelled.')));
      });
    });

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
      onGetSubmission: () =>
        new Response(JSON.stringify({ success: true, data: { submission: makeSubmission() } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    const fileInput = await screen.findByLabelText('Upload media file');
    await user.upload(fileInput, new File(['img'], 'active.jpg', { type: 'image/jpeg' }));

    expect(await screen.findByRole('button', { name: 'Cancel Upload' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Cancel Upload' }));
    expect(await screen.findByText('Upload cancelled.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeEnabled();
  });

  it('handles ambiguous attach + failed refresh, blocks dismissal/finalization, reconciles without duplicate POST, and allows safe dismissal on definitive rejection', async () => {
    const user = userEvent.setup();
    const deleteSpy = vi.spyOn(mediaUpload, 'deleteMediaAsset').mockResolvedValue();
    const uploadSpy = vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockResolvedValue({
      id: 'asset_ambig_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      provider: 'cloudinary',
      providerAssetId: 'pub_ambig',
      secureUrl: 'https://cdn.example.com/ambig.jpg',
      thumbnailUrl: 'https://cdn.example.com/ambig-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 600,
      durationSec: null,
      status: 'READY',
      variants: null,
      createdAt: '2026-12-25T10:00:00.000Z',
    });

    // 1) Ambiguous 504 + failed refresh -> Check Status reconciles when asset is present (no second POST)
    let getAttempt = 0;
    let attachAttempt = 0;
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
        getAttempt += 1;
        if (getAttempt === 1) {
          return new Response(
            JSON.stringify({ success: true, data: { submission: makeSubmission() } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (getAttempt === 2) {
          return new Response(JSON.stringify({ message: 'Refresh failed' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                media: [
                  makeMediaItem({
                    id: 'sm_ambig',
                    mediaAssetId: 'asset_ambig_1',
                    caption: 'Kept caption',
                  }),
                ],
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onAttachMedia: () => {
        attachAttempt += 1;
        return new Response(JSON.stringify({ message: 'Gateway timeout' }), {
          status: 504,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    const firstRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    const titleInput = await screen.findByLabelText(/Title/);
    await user.clear(titleInput);
    await user.type(titleInput, 'Unsaved Title Preserved');
    await user.type(screen.getByLabelText(/Caption/), 'Kept caption');
    await user.upload(
      screen.getByLabelText('Upload media file'),
      new File(['img'], 'ambig.jpg', { type: 'image/jpeg' }),
    );

    expect(
      await screen.findByText(
        'Attachment status is unknown after an error. Check status before finalizing.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Check Status' }));
    expect(await screen.findByText('Media attachment confirmed.')).toBeInTheDocument();
    expect(attachAttempt).toBe(1);
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/Title/)).toHaveValue('Unsaved Title Preserved');
    firstRender.unmount();
    vi.restoreAllMocks();

    // 2) Confirmed absence via Check Status -> retries POST and attaches; definitive 409 allows Dismiss without deleteMediaAsset
    vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockResolvedValue({
      id: 'asset_absent_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      provider: 'cloudinary',
      providerAssetId: 'pub_absent',
      secureUrl: 'https://cdn.example.com/absent.jpg',
      thumbnailUrl: 'https://cdn.example.com/absent-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 600,
      durationSec: null,
      status: 'READY',
      variants: null,
      createdAt: '2026-12-25T10:00:00.000Z',
    });

    let absentGetCount = 0;
    let absentAttachCount = 0;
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
        absentGetCount += 1;
        if (absentGetCount === 2) {
          return new Response(JSON.stringify({ message: 'Refresh failed' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ success: true, data: { submission: makeSubmission() } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onAttachMedia: () => {
        absentAttachCount += 1;
        if (absentAttachCount === 1) {
          return new Response(JSON.stringify({ message: 'Gateway timeout' }), {
            status: 504,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ message: 'Asset already used.' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    await user.upload(
      await screen.findByLabelText('Upload media file'),
      new File(['img'], 'absent.jpg', { type: 'image/jpeg' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Check Status' }));
    expect(await screen.findByText('Asset already used.')).toBeInTheDocument();
    expect(absentAttachCount).toBe(2);

    const dismissBtn = screen.getByRole('button', { name: 'Dismiss' });
    await user.click(dismissBtn);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalize Submission' })).toBeEnabled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('allows a REGISTERED team leader in TEAM mode to create, edit, detach media, and finalize', async () => {
    const user = userEvent.setup();
    let currentSubmission: Record<string, unknown> | null = null;
    let createCalls = 0;
    let updateCalls = 0;
    let detachCalls = 0;
    let submitCalls = 0;

    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'TEAM',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-02T00:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Alpha Ensemble',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () => {
        if (!currentSubmission) {
          return new Response(JSON.stringify({ message: 'Not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onCreateDraft: () => {
        createCalls += 1;
        currentSubmission = makeSubmission({
          title: 'Team Entry',
          summary: 'Team summary',
          media: [
            {
              id: 'sm_team_1',
              mediaAssetId: 'asset_team_1',
              category: 'PORTFOLIO_PHOTO',
              resourceType: 'IMAGE',
              secureUrl: 'https://cdn.example.com/team.jpg',
              thumbnailUrl: 'https://cdn.example.com/team-thumb.jpg',
              caption: 'Team photo',
              sortOrder: 0,
              createdAt: '2026-12-03T00:00:00.000Z',
            },
          ],
        });
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onUpdateDraft: () => {
        updateCalls += 1;
        currentSubmission = makeSubmission({
          ...(currentSubmission ?? {}),
          title: 'Team Entry Updated',
          summary: 'Team summary',
        });
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onDetachMedia: () => {
        detachCalls += 1;
        currentSubmission = makeSubmission({
          ...(currentSubmission ?? {}),
          media: [],
        });
        return new Response(
          JSON.stringify({ success: true, data: { submission: currentSubmission } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      onSubmit: () => {
        submitCalls += 1;
        currentSubmission = makeSubmission({
          ...(currentSubmission ?? {}),
          status: 'SUBMITTED',
          currentVersion: 1,
          submittedAt: '2026-12-04T00:00:00.000Z',
        });
        return new Response(
          JSON.stringify({
            success: true,
            data: { submission: currentSubmission, version: { id: 'ver_1', versionNumber: 1 } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('TEAM · LEADER')).toBeInTheDocument();
    expect(screen.getByText(/Team: Alpha Ensemble/)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Title/), 'Team Entry');
    await user.type(screen.getByLabelText(/Summary/), 'Team summary');
    await user.click(screen.getByRole('button', { name: 'Create Draft' }));

    expect(await screen.findByText('Submission draft created.')).toBeInTheDocument();
    expect(createCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(
      await screen.findByText('Media attachment removed from submission.'),
    ).toBeInTheDocument();
    expect(detachCalls).toBe(1);

    const titleInput = screen.getByLabelText(/Title/);
    await user.clear(titleInput);
    await user.type(titleInput, 'Team Entry Updated');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(await screen.findByText('Submission draft saved.')).toBeInTheDocument();
    expect(updateCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Finalize Submission' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm & Finalize' }));
    expect(await screen.findByText(/Submission finalized as version 1/)).toBeInTheDocument();
    expect(submitCalls).toBe(1);
  });

  it('allows an accepted non-leader team member to view draft and attach media without leader controls', async () => {
    const user = userEvent.setup();
    vi.spyOn(mediaUpload, 'fetchMediaCapabilities').mockResolvedValue(makeMediaCapabilities());
    vi.spyOn(mediaUpload, 'uploadSignedMediaAsset').mockResolvedValue({
      id: 'asset_member_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      provider: 'cloudinary',
      providerAssetId: 'pub_member_1',
      secureUrl: 'https://cdn.example.com/member.jpg',
      thumbnailUrl: 'https://cdn.example.com/member-thumb.jpg',
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 1024,
      width: 800,
      height: 600,
      durationSec: null,
      status: 'READY',
      variants: null,
      createdAt: '2026-12-25T10:00:00.000Z',
    });

    let currentMedia = [
      {
        id: 'sm_existing_1',
        mediaAssetId: 'asset_existing_1',
        category: 'PORTFOLIO_PHOTO',
        resourceType: 'IMAGE',
        secureUrl: 'https://cdn.example.com/existing.jpg',
        thumbnailUrl: 'https://cdn.example.com/existing-thumb.jpg',
        caption: 'Leader photo',
        sortOrder: 0,
        createdAt: '2026-12-03T00:00:00.000Z',
      },
    ];
    let attachCalls = 0;

    mockWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'TEAM',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-02T00:00:00.000Z',
                  team: {
                    id: 'team_1',
                    name: 'Alpha Ensemble',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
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
                title: 'Leader Draft Title',
                media: currentMedia,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onAttachMedia: () => {
        attachCalls += 1;
        currentMedia = [
          ...currentMedia,
          {
            id: 'sm_member_1',
            mediaAssetId: 'asset_member_1',
            category: 'PORTFOLIO_PHOTO',
            resourceType: 'IMAGE',
            secureUrl: 'https://cdn.example.com/member.jpg',
            thumbnailUrl: 'https://cdn.example.com/member-thumb.jpg',
            caption: 'Member upload',
            sortOrder: 1,
            createdAt: '2026-12-03T01:00:00.000Z',
          },
        ];
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                title: 'Leader Draft Title',
                media: currentMedia,
              }),
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('TEAM · MEMBER')).toBeInTheDocument();
    expect(screen.getByText('Read-Only Submission')).toBeInTheDocument();
    expect(screen.getByText('Leader Draft Title')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create Draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalize Submission' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText('Upload media file');
    await user.upload(fileInput, new File(['img'], 'member.jpg', { type: 'image/jpeg' }));

    expect(await screen.findByText('Media attached to submission draft.')).toBeInTheDocument();
    expect(attachCalls).toBe(1);
    expect(screen.getByText('2 of 10 attachments.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it('supports BOTH mode for registered teams and blocks FORMING teams without fetching /submission', async () => {
    const formingFetch = mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'BOTH',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [],
              teamMemberships: [
                {
                  id: 'tm_forming',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-02T00:00:00.000Z',
                  team: {
                    id: 'team_forming',
                    name: 'Forming Squad',
                    status: 'FORMING',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const { unmount } = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Registered team required')).toBeInTheDocument();
    expect(formingFetch.mock.calls.some(([u]) => String(u).endsWith('/submission'))).toBe(false);
    unmount();
    vi.restoreAllMocks();

    const overlappingWithdrawnFetch = mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'BOTH',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [
                {
                  id: 'tm_withdrawn',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-02T00:00:00.000Z',
                  team: {
                    id: 'team_withdrawn',
                    name: 'Withdrawn Squad',
                    status: 'WITHDRAWN',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const withdrawnRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Registered team required')).toBeInTheDocument();
    expect(
      overlappingWithdrawnFetch.mock.calls.some(([u]) => String(u).endsWith('/submission')),
    ).toBe(false);
    withdrawnRender.unmount();
    vi.restoreAllMocks();

    // Overlapping INDIVIDUAL REGISTERED + ACCEPTED REGISTERED team (MEMBER) resolves to TEAM
    mockWorkspaceFetch({
      authUser: buildTalentUser({ id: 'talent_member' }),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'BOTH',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [
                {
                  id: 'tm_both_member',
                  role: 'MEMBER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-02T00:00:00.000Z',
                  team: {
                    id: 'team_both',
                    name: 'Both Mode Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { submission: makeSubmission({ title: 'Team Precedence Draft' }) },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const memberRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('TEAM · MEMBER')).toBeInTheDocument();
    expect(screen.getByText('Team Precedence Draft')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalize Submission' })).not.toBeInTheDocument();
    memberRender.unmount();
    vi.restoreAllMocks();

    // Non-ACCEPTED (INVITED) team + REGISTERED individual resolves to INDIVIDUAL
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'BOTH',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [
                {
                  id: 'tm_invited',
                  role: 'MEMBER',
                  status: 'INVITED',
                  respondedAt: null,
                  team: {
                    id: 'team_other',
                    name: 'Other Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(JSON.stringify({ message: 'Not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    const invitedRender = render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByRole('button', { name: 'Create Draft' })).toBeInTheDocument();
    expect(screen.queryByText(/TEAM ·/)).not.toBeInTheDocument();
    invitedRender.unmount();
    vi.restoreAllMocks();

    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({
                participationMode: 'BOTH',
                minTeamSize: 2,
                maxTeamSize: 4,
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onMyRegistrations: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              individualRegistrations: [makeRegistration('REGISTERED')],
              teamMemberships: [
                {
                  id: 'tm_both_leader',
                  role: 'LEADER',
                  status: 'ACCEPTED',
                  respondedAt: '2026-12-02T00:00:00.000Z',
                  team: {
                    id: 'team_both',
                    name: 'Both Mode Squad',
                    status: 'REGISTERED',
                    competition: {
                      id: 'comp_1',
                      slug: 'winter-open',
                      title: 'Winter Open',
                    },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      onGetSubmission: () =>
        new Response(JSON.stringify({ message: 'Not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('TEAM · LEADER')).toBeInTheDocument();
    expect(screen.getByText(/Team: Both Mode Squad/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Draft' })).toBeInTheDocument();
  });

  it('renders existing submissions read-only on COMPLETED competitions and shows empty state without Create Draft when missing', async () => {
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({ status: 'COMPLETED', phase: 'COMPLETED' }),
            },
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
      onGetSubmission: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              submission: makeSubmission({
                status: 'LOCKED',
                title: 'Completed Locked Entry',
                media: [makeMediaItem()],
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

    expect(await screen.findByText('Read-Only Submission')).toBeInTheDocument();
    expect(screen.getByText('Completed Locked Entry')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create Draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalize Submission' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Upload media file')).not.toBeInTheDocument();
    lockedRender.unmount();
    vi.restoreAllMocks();

    // Missing submission on COMPLETED competition -> empty state, no Create Draft
    mockWorkspaceFetch({
      authUser: buildTalentUser(),
      onDetail: () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              competition: makeCompetition({ status: 'COMPLETED', phase: 'COMPLETED' }),
            },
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
      onGetSubmission: () =>
        new Response(JSON.stringify({ message: 'Not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    render(
      <AuthProvider>
        <IndividualSubmissionManager slug="winter-open" />
      </AuthProvider>,
    );

    expect(await screen.findByText('No submission recorded')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create Draft' })).not.toBeInTheDocument();
  });
});
