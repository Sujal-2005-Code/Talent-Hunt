import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { Navbar } from '@/components/layout/navbar';
import { RecruiterOpportunitiesManager } from '@/components/recruiter/recruiter-opportunities-manager';

function buildRecruiterUser(overrides?: Partial<AuthUser>): AuthUser {
  return {
    id: 'recruiter_1',
    fullName: 'Riya Deshmukh',
    email: 'riya@studio.test',
    role: 'RECRUITER',
    roles: ['RECRUITER'],
    permissions: ['recruiter:manage_org', 'talent:discover', 'opportunity:manage_self'],
    onboardingComplete: true,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeOrganization(overrides: Record<string, unknown> = {}) {
  return {
    id: 'org_1',
    slug: 'prism-acoustic',
    name: 'Prism Acoustic Studio',
    organizationType: 'STUDIO_OR_AGENCY',
    description: 'Independent acoustic production house.',
    logoMediaId: null,
    logoUrl: null,
    websiteUrl: 'https://prism.example.org',
    verificationStatus: 'VERIFIED',
    verifiedAt: '2026-12-28T10:00:00.000Z',
    verificationSubmittedAt: '2026-12-27T10:00:00.000Z',
    rejectionReason: null,
    ownerId: 'recruiter_1',
    membershipRole: 'OWNER',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
    ...overrides,
  };
}

function makeOpportunity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'opp_1',
    organizationId: 'org_1',
    organizationName: 'Prism Acoustic Studio',
    organizationSlug: 'prism-acoustic',
    organizationVerificationStatus: 'VERIFIED',
    createdById: 'recruiter_1',
    createdByFullName: 'Riya Deshmukh',
    type: 'JOB',
    title: 'Lead Acoustic Vocalist',
    description: 'Auditioning lead acoustic vocalists for upcoming studio session.',
    requirements: '2+ years live or studio vocal experience.',
    category: null,
    location: 'Mumbai, IN',
    isRemote: false,
    compensationText: 'Paid per session',
    deadlineAt: null,
    status: 'DRAFT',
    publishedAt: null,
    closedAt: null,
    version: 1,
    createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T10:00:00.000Z',
    ...overrides,
  };
}

describe('RecruiterOpportunitiesManager (/recruiter/opportunities)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks non-recruiter users before making API calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({
          success: true,
          data: buildRecruiterUser({
            role: 'TALENT',
            roles: ['TALENT'],
            permissions: ['profile:manage_self'],
          }),
        });
      }
      return jsonResponse({ success: false, message: 'Should not be called' }, 500);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toContain('/api/auth/me');
  });

  it('shows loading, empty state, and retryable error recovery', async () => {
    const user = userEvent.setup();
    let listAttempt = 0;
    let resolveList: ((res: Response) => void) | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [makeOrganization()] } });
      }
      if (url.includes('/api/recruiter/opportunities')) {
        listAttempt += 1;
        if (listAttempt === 1) {
          return new Promise<Response>((resolve) => {
            resolveList = resolve;
          });
        }
        return jsonResponse({
          success: true,
          data: {
            opportunities: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByText('Loading opportunities...')).toBeInTheDocument();
    await waitFor(() => expect(resolveList).toBeTypeOf('function'));
    resolveList!(jsonResponse({ success: false, message: 'Temporary database error' }, 503));

    expect(await screen.findByText('Unable to load opportunities')).toBeInTheDocument();
    expect(screen.getByText('Temporary database error')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();
  });

  it('validates and creates a draft opportunity, views details, and runs publish, pause, and close lifecycle', async () => {
    const user = userEvent.setup();
    let currentOpps: Array<Record<string, unknown>> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [makeOrganization()] } });
      }
      if (url.includes('/api/recruiter/opportunities?') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: currentOpps,
            pagination: { page: 1, limit: 20, total: currentOpps.length, totalPages: 1 },
          },
        });
      }
      if (url.endsWith('/api/recruiter/opportunities') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body.organizationId).toBe('org_1');
        expect(body.title).toBe('Session Violinist');
        const created = makeOpportunity({
          id: 'opp_new',
          type: body.type,
          title: body.title,
          description: body.description,
          isRemote: body.isRemote,
        });
        currentOpps = [created];
        return jsonResponse({ success: true, data: { opportunity: created } }, 201);
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_new') && method === 'GET') {
        return jsonResponse({ success: true, data: { opportunity: currentOpps[0] } });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_new/publish') && method === 'POST') {
        const published = {
          ...currentOpps[0],
          status: 'OPEN',
          publishedAt: '2026-12-31T10:00:00.000Z',
          version: 2,
        };
        currentOpps = [published];
        return jsonResponse({ success: true, data: { opportunity: published } });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_new/pause') && method === 'POST') {
        const paused = { ...currentOpps[0], status: 'PAUSED', version: 3 };
        currentOpps = [paused];
        return jsonResponse({ success: true, data: { opportunity: paused } });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_new/close') && method === 'POST') {
        const closed = {
          ...currentOpps[0],
          status: 'CLOSED',
          closedAt: '2026-12-31T11:00:00.000Z',
          version: 4,
        };
        currentOpps = [closed];
        return jsonResponse({ success: true, data: { opportunity: closed } });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();

    // Open create form & trigger validation error first
    await user.click(screen.getByRole('button', { name: 'New Opportunity' }));
    await user.click(screen.getByRole('button', { name: 'Create Draft Opportunity' }));
    expect(
      await screen.findByText('Opportunity title must be between 2 and 140 characters.'),
    ).toBeInTheDocument();

    // Fill valid fields
    await user.type(screen.getByLabelText('Title'), 'Session Violinist');
    await user.selectOptions(screen.getByLabelText('Opportunity Type'), 'FREELANCE');
    await user.type(
      screen.getByLabelText('Description'),
      'Seeking an experienced session violinist for studio recording.',
    );
    await user.click(screen.getByRole('checkbox', { name: 'Remote-friendly opportunity' }));
    await user.click(screen.getByRole('button', { name: 'Create Draft Opportunity' }));

    expect(
      await screen.findByText('Created draft opportunity "Session Violinist".'),
    ).toBeInTheDocument();

    // View Details
    await user.click(screen.getByRole('button', { name: 'View Details' }));
    expect(await screen.findByText('Close Details')).toBeInTheDocument();

    // Publish -> OPEN
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Published "Session Violinist".')).toBeInTheDocument();

    // Pause -> PAUSED
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(await screen.findByText('Paused "Session Violinist".')).toBeInTheDocument();

    // Close -> cancel then confirm
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const cancelDialog = await screen.findByRole('dialog');
    await user.click(within(cancelDialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Confirm Close' }));
    expect(await screen.findByText('Closed "Session Violinist".')).toBeInTheDocument();
  });

  it('sends expectedVersion on edit, preserves inputs and syncs latest version on 409 conflict so retry succeeds', async () => {
    const user = userEvent.setup();
    let patchCount = 0;
    let currentOpp = makeOpportunity({ version: 2 });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [makeOrganization()] } });
      }
      if (url.includes('/api/recruiter/opportunities?') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [currentOpp],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_1') && method === 'GET') {
        return jsonResponse({ success: true, data: { opportunity: currentOpp } });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_1') && method === 'PATCH') {
        patchCount += 1;
        const body = JSON.parse(String(init?.body ?? '{}'));
        if (patchCount === 1) {
          expect(body.expectedVersion).toBe(2);
          currentOpp = makeOpportunity({ version: 3, title: 'Newer Server Title' });
          return jsonResponse(
            {
              success: false,
              message:
                'Opportunity has been modified by another request. Please refresh and try again.',
            },
            409,
          );
        }
        expect(body.expectedVersion).toBe(3);
        expect(body.title).toBe('My Edited Title');
        currentOpp = makeOpportunity({ version: 4, title: body.title });
        return jsonResponse({ success: true, data: { opportunity: currentOpp } });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Lead Acoustic Vocalist' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const titleInput = screen.getByLabelText('Title');
    await user.clear(titleInput);
    await user.type(titleInput, 'My Edited Title');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(
      await screen.findByText(
        'Opportunity has been modified by another request. Please refresh and try again.',
      ),
    ).toBeInTheDocument();
    // User input is preserved while version synced to 3
    expect(screen.getByLabelText('Title')).toHaveValue('My Edited Title');
    expect(await screen.findByText('Edit Opportunity (Version 3)')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Newer Server Title' })).toBeInTheDocument();

    // Retry Save Changes directly without Cancel and re-Edit -> sends expectedVersion: 3 and succeeds
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "My Edited Title" (v4).')).toBeInTheDocument();
    expect(patchCount).toBe(2);
  });

  it('enforces MEMBER read-only view, unverified publish notice, and organization switching', async () => {
    const user = userEvent.setup();
    const orgMember = makeOrganization({
      id: 'org_member',
      name: 'ReadOnly Org',
      membershipRole: 'MEMBER',
      verificationStatus: 'UNVERIFIED',
    });
    const orgAdmin = makeOrganization({
      id: 'org_admin',
      name: 'Verified Admin Org',
      membershipRole: 'ADMIN',
      verificationStatus: 'VERIFIED',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [orgMember, orgAdmin] } });
      }
      if (url.includes('organizationId=org_member')) {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [makeOpportunity({ id: 'opp_m', title: 'Member Visible Role' })],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        });
      }
      if (url.includes('organizationId=org_admin')) {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [makeOpportunity({ id: 'opp_a', title: 'Admin Manageable Role' })],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Member Visible Role' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New Opportunity' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(screen.getByText(/You have read-only/)).toBeInTheDocument();
    expect(screen.getByText(/can publish opportunities/)).toBeInTheDocument();

    // Switch to ADMIN organization -> management buttons appear and new list loads
    await user.click(screen.getByRole('button', { name: /Verified Admin Org/ }));
    expect(
      await screen.findByRole('heading', { name: 'Admin Manageable Role' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Opportunity' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument();
  });

  it('shows Opportunities link in Navbar for RECRUITER with opportunity:manage_self', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      return jsonResponse({ success: false, message: 'Not found' }, 404);
    });

    render(
      <AuthProvider>
        <Navbar />
      </AuthProvider>,
    );

    const link = await screen.findByRole('link', { name: 'Manage Opportunities' });
    expect(link).toHaveAttribute('href', '/recruiter/opportunities');
  });

  it('clears create-form draft inputs when switching organizations', async () => {
    const user = userEvent.setup();
    const orgA = makeOrganization({ id: 'org_a', name: 'Org Alpha', membershipRole: 'OWNER' });
    const orgB = makeOrganization({ id: 'org_b', name: 'Org Beta', membershipRole: 'OWNER' });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [orgA, orgB] } });
      }
      if (url.includes('/api/recruiter/opportunities?')) {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();

    // Open create form on Org Alpha and enter draft values
    await user.click(screen.getByRole('button', { name: 'New Opportunity' }));
    await user.type(screen.getByLabelText('Title'), 'Alpha Draft Title');
    await user.selectOptions(screen.getByLabelText('Opportunity Type'), 'AUDITION');
    await user.type(screen.getByLabelText('Description'), 'Draft description for Org Alpha.');
    await user.type(screen.getByLabelText('Requirements (optional)'), 'Alpha requirements.');
    await user.type(screen.getByLabelText('Location (optional)'), 'Delhi, IN');
    await user.type(screen.getByLabelText('Compensation (optional)'), 'INR 25,000');
    await user.type(screen.getByLabelText('Application Deadline (optional)'), '2027-06-01T12:00');
    await user.type(screen.getByLabelText('Category ID (optional)'), 'cat_alpha_123');
    await user.click(screen.getByRole('checkbox', { name: 'Remote-friendly opportunity' }));

    // Switch to Org Beta and re-open create form
    fireEvent.click(screen.getByRole('button', { name: /Org Beta/, hidden: true }));
    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New Opportunity' }));

    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(screen.getByLabelText('Opportunity Type')).toHaveValue('JOB');
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.getByLabelText('Requirements (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Location (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Compensation (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Application Deadline (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Category ID (optional)')).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'Remote-friendly opportunity' })).not.toBeChecked();
  });

  it('ignores stale create response when switching organizations before creation resolves', async () => {
    const user = userEvent.setup();
    const orgA = makeOrganization({ id: 'org_a', name: 'Org Alpha', membershipRole: 'OWNER' });
    const orgB = makeOrganization({ id: 'org_b', name: 'Org Beta', membershipRole: 'OWNER' });
    let resolveCreate: ((res: Response) => void) | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [orgA, orgB] } });
      }
      if (url.includes('/api/recruiter/opportunities?') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        });
      }
      if (url.endsWith('/api/recruiter/opportunities') && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New Opportunity' }));
    await user.type(screen.getByLabelText('Title'), 'Stale Alpha Role');
    await user.type(
      screen.getByLabelText('Description'),
      'Description for stale create request on Org Alpha.',
    );
    await user.click(screen.getByRole('button', { name: 'Create Draft Opportunity' }));

    await waitFor(() => expect(resolveCreate).toBeTypeOf('function'));

    // Switch to Org Beta while create is still pending
    fireEvent.click(screen.getByRole('button', { name: /Org Beta/, hidden: true }));
    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();

    // Resolve stale create response from Org Alpha
    resolveCreate!(
      jsonResponse(
        {
          success: true,
          data: {
            opportunity: makeOpportunity({
              id: 'opp_stale_create',
              organizationId: 'org_a',
              title: 'Stale Alpha Role',
            }),
          },
        },
        201,
      ),
    );

    await waitFor(() => {
      expect(
        screen.queryByText('Created draft opportunity "Stale Alpha Role".'),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Stale Alpha Role' })).not.toBeInTheDocument();
    });
  });

  it('ignores stale lifecycle mutation response after switching organizations', async () => {
    const user = userEvent.setup();
    const orgA = makeOrganization({ id: 'org_a', name: 'Org Alpha', membershipRole: 'OWNER' });
    const orgB = makeOrganization({ id: 'org_b', name: 'Org Beta', membershipRole: 'OWNER' });
    let resolvePublish: ((res: Response) => void) | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [orgA, orgB] } });
      }
      if (url.includes('organizationId=org_a') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [
              makeOpportunity({
                id: 'opp_a1',
                organizationId: 'org_a',
                title: 'Alpha Publish Role',
                status: 'DRAFT',
              }),
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        });
      }
      if (url.includes('organizationId=org_b') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_a1/publish') && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolvePublish = resolve;
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Alpha Publish Role' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(resolvePublish).toBeTypeOf('function'));

    fireEvent.click(screen.getByRole('button', { name: /Org Beta/, hidden: true }));
    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();

    resolvePublish!(
      jsonResponse({
        success: true,
        data: {
          opportunity: makeOpportunity({
            id: 'opp_a1',
            organizationId: 'org_a',
            title: 'Alpha Publish Role',
            status: 'OPEN',
          }),
        },
      }),
    );

    await waitFor(() => {
      expect(screen.queryByText('Published "Alpha Publish Role".')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Alpha Publish Role' })).not.toBeInTheDocument();
    });
  });

  it('ignores stale close confirmation response after switching organizations', async () => {
    const user = userEvent.setup();
    const orgA = makeOrganization({ id: 'org_a', name: 'Org Alpha', membershipRole: 'OWNER' });
    const orgB = makeOrganization({ id: 'org_b', name: 'Org Beta', membershipRole: 'OWNER' });
    let resolveClose: ((res: Response) => void) | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me')) {
        return jsonResponse({ success: true, data: { organizations: [orgA, orgB] } });
      }
      if (url.includes('organizationId=org_a') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [
              makeOpportunity({
                id: 'opp_a2',
                organizationId: 'org_a',
                title: 'Alpha Close Role',
                status: 'OPEN',
              }),
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        });
      }
      if (url.includes('organizationId=org_b') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            opportunities: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        });
      }
      if (url.endsWith('/api/recruiter/opportunities/opp_a2/close') && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveClose = resolve;
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterOpportunitiesManager />
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Alpha Close Role' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm Close' }));
    await waitFor(() => expect(resolveClose).toBeTypeOf('function'));

    fireEvent.click(screen.getByRole('button', { name: /Org Beta/, hidden: true }));
    expect(await screen.findByText('No opportunities found')).toBeInTheDocument();

    resolveClose!(
      jsonResponse({
        success: true,
        data: {
          opportunity: makeOpportunity({
            id: 'opp_a2',
            organizationId: 'org_a',
            title: 'Alpha Close Role',
            status: 'CLOSED',
          }),
        },
      }),
    );

    await waitFor(() => {
      expect(screen.queryByText('Closed "Alpha Close Role".')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Alpha Close Role' })).not.toBeInTheDocument();
    });
  });
});
