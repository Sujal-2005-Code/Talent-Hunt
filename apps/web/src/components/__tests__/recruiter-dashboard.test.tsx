import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { Navbar } from '@/components/layout/navbar';
import { RecruiterDashboardView } from '@/components/recruiter/recruiter-dashboard-view';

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
    verificationStatus: 'UNVERIFIED',
    verifiedAt: null,
    verificationSubmittedAt: null,
    rejectionReason: null,
    ownerId: 'recruiter_1',
    membershipRole: 'OWNER',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function makeMembers(overrides?: Array<Record<string, unknown>>) {
  return (
    overrides ?? [
      {
        id: 'mem_owner',
        organizationId: 'org_1',
        userId: 'recruiter_1',
        role: 'OWNER',
        fullName: 'Riya Deshmukh',
      },
      {
        id: 'mem_admin',
        organizationId: 'org_1',
        userId: 'recruiter_2',
        role: 'ADMIN',
        fullName: 'Kabir Mehta',
      },
      {
        id: 'mem_plain',
        organizationId: 'org_1',
        userId: 'recruiter_3',
        role: 'MEMBER',
        fullName: 'Ananya Rao',
      },
    ]
  );
}

function mockRecruiterFetch(options: {
  authUser: AuthUser | null;
  onListOrgs: () => Response | Promise<Response>;
  onCreateOrg?: (init?: RequestInit) => Response | Promise<Response>;
  onUpdateOrg?: (init?: RequestInit) => Response | Promise<Response>;
  onListMembers?: () => Response | Promise<Response>;
  onAddMember?: (init?: RequestInit) => Response | Promise<Response>;
  onRemoveMember?: (url: string) => Response | Promise<Response>;
  onSubmitVerification?: (init?: RequestInit) => Response | Promise<Response>;
}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.endsWith('/api/auth/me')) {
      if (!options.authUser) {
        return jsonResponse({ success: false, message: 'Unauthorized' }, 401);
      }
      return jsonResponse({ success: true, data: options.authUser });
    }

    if (url.endsWith('/api/organizations/me') && method === 'GET') {
      return options.onListOrgs();
    }

    if (url.endsWith('/api/organizations') && method === 'POST') {
      return options.onCreateOrg
        ? options.onCreateOrg(init)
        : jsonResponse({ success: false, message: 'Unexpected create' }, 500);
    }

    if (/\/api\/organizations\/[^/]+\/members\/[^/]+$/.test(url) && method === 'DELETE') {
      return options.onRemoveMember
        ? options.onRemoveMember(url)
        : jsonResponse({ success: false, message: 'Unexpected remove' }, 500);
    }

    if (/\/api\/organizations\/[^/]+\/members$/.test(url) && method === 'GET') {
      return options.onListMembers
        ? options.onListMembers()
        : jsonResponse({ success: true, data: { members: makeMembers() } });
    }

    if (/\/api\/organizations\/[^/]+\/members$/.test(url) && method === 'POST') {
      return options.onAddMember
        ? options.onAddMember(init)
        : jsonResponse({ success: false, message: 'Unexpected add member' }, 500);
    }

    if (/\/api\/organizations\/[^/]+\/verification\/submit$/.test(url) && method === 'POST') {
      return options.onSubmitVerification
        ? options.onSubmitVerification(init)
        : jsonResponse({ success: false, message: 'Unexpected verification submit' }, 500);
    }

    if (/\/api\/organizations\/[^/]+$/.test(url) && method === 'PATCH') {
      return options.onUpdateOrg
        ? options.onUpdateOrg(init)
        : jsonResponse({ success: false, message: 'Unexpected update' }, 500);
    }

    return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
  });
}

describe('RecruiterDashboardView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks non-recruiter users before calling organization endpoints', async () => {
    const onListOrgs = vi.fn(() => jsonResponse({ success: true, data: { organizations: [] } }));
    mockRecruiterFetch({
      authUser: buildRecruiterUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['profile:manage_self'],
      }),
      onListOrgs,
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(onListOrgs).not.toHaveBeenCalled();
  });

  it('shows loading state, empty state, and creates a new organization', async () => {
    const user = userEvent.setup();
    let resolveList: ((res: Response) => void) | undefined;
    const createdOrg = makeOrganization({
      name: 'Nova Sound Collective',
      slug: 'nova-sound-collective',
    });

    const onCreateOrg = vi.fn(async (init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      expect(body).toEqual({
        name: 'Nova Sound Collective',
        slug: 'nova-sound-collective',
        organizationType: 'BRAND_OR_COMPANY',
        description: 'Music and audio production.',
        websiteUrl: 'https://novasound.example.org',
      });
      return jsonResponse({ success: true, data: { organization: createdOrg } }, 201);
    });

    mockRecruiterFetch({
      authUser: buildRecruiterUser(),
      onListOrgs: () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
      onCreateOrg,
      onListMembers: () => jsonResponse({ success: true, data: { members: [makeMembers()[0]] } }),
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Loading your organizations...')).toBeInTheDocument();

    await waitFor(() => expect(resolveList).toBeTypeOf('function'));
    resolveList!(jsonResponse({ success: true, data: { organizations: [] } }));

    expect(await screen.findByText('No organization yet')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Organization Name'), 'Nova Sound Collective');
    await user.selectOptions(screen.getByLabelText('Organization Type'), 'BRAND_OR_COMPANY');
    await user.type(
      screen.getByLabelText('Website URL (optional)'),
      'https://novasound.example.org',
    );
    await user.type(screen.getByLabelText('Description (optional)'), 'Music and audio production.');
    await user.click(screen.getByRole('button', { name: 'Create Organization' }));

    expect(
      await screen.findByRole('heading', { name: 'Nova Sound Collective' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Organization "Nova Sound Collective" created.')).toBeInTheDocument();
    expect(onCreateOrg).toHaveBeenCalledTimes(1);
  });

  it('allows OWNER to edit organization, add/remove members with confirmation, and hides member emails', async () => {
    const user = userEvent.setup();
    let currentOrg = makeOrganization();
    let currentMembers = makeMembers();

    const onUpdateOrg = vi.fn(async (init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      currentOrg = makeOrganization({
        ...currentOrg,
        name: body.name,
        description: body.description,
      });
      return jsonResponse({ success: true, data: { organization: currentOrg } });
    });

    const onAddMember = vi.fn(async (init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      expect(body).toEqual({ email: 'newmember@studio.test', role: 'ADMIN' });
      const added = {
        id: 'mem_new',
        organizationId: 'org_1',
        userId: 'recruiter_4',
        role: 'ADMIN',
        fullName: 'Devika Nair',
        email: 'newmember@studio.test',
        createdAt: '2026-12-29T10:00:00.000Z',
        updatedAt: '2026-12-29T10:00:00.000Z',
      };
      currentMembers = [
        ...currentMembers,
        {
          id: 'mem_new',
          organizationId: 'org_1',
          userId: 'recruiter_4',
          role: 'ADMIN',
          fullName: 'Devika Nair',
        },
      ];
      return jsonResponse({ success: true, data: { member: added } }, 201);
    });

    const onRemoveMember = vi.fn(async () => {
      currentMembers = currentMembers.filter((m) => m.id !== 'mem_plain');
      return jsonResponse({ success: true, data: { removedMemberId: 'mem_plain' } });
    });

    mockRecruiterFetch({
      authUser: buildRecruiterUser(),
      onListOrgs: () => jsonResponse({ success: true, data: { organizations: [currentOrg] } }),
      onUpdateOrg,
      onListMembers: () => jsonResponse({ success: true, data: { members: currentMembers } }),
      onAddMember,
      onRemoveMember,
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Prism Acoustic Studio' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Kabir Mehta')).toBeInTheDocument();
    expect(screen.getByText('Ananya Rao')).toBeInTheDocument();

    // Edit organization
    await user.click(screen.getByRole('button', { name: 'Edit Organization' }));
    const nameInput = screen.getByLabelText('Organization Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Prism Acoustic Group');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(
      await screen.findByRole('heading', { name: 'Prism Acoustic Group' }),
    ).toBeInTheDocument();
    expect(onUpdateOrg).toHaveBeenCalledTimes(1);

    // Add member by email — email must NOT be rendered in member list or notice
    await user.type(screen.getByLabelText('User Email'), 'newmember@studio.test');
    await user.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
    await user.click(screen.getByRole('button', { name: 'Add Member' }));

    expect(await screen.findByText('Devika Nair')).toBeInTheDocument();
    expect(screen.getByText('Added Devika Nair as Admin.')).toBeInTheDocument();
    expect(screen.queryByText(/newmember@studio\.test/)).not.toBeInTheDocument();

    // Cancel removal first, then confirm removal
    await user.click(screen.getByRole('button', { name: 'Remove Ananya Rao' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Remove Ananya Rao \(MEMBER\)/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onRemoveMember).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Remove Ananya Rao' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Confirm Remove' }));

    await waitFor(() => expect(screen.queryByText('Ananya Rao')).not.toBeInTheDocument());
    expect(onRemoveMember).toHaveBeenCalledTimes(1);
  });

  it('enforces ADMIN permissions: can edit & view/resubmit verification, cannot add/remove members', async () => {
    const user = userEvent.setup();
    let currentOrg = makeOrganization({
      membershipRole: 'ADMIN',
      verificationStatus: 'REJECTED',
      rejectionReason: 'Registry link returned 404.',
      verificationSubmittedAt: '2026-12-28T09:00:00.000Z',
    });

    const onSubmitVerification = vi.fn(async (init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      expect(body).toEqual({
        contactEmail: 'legal@prism.example.org',
        evidenceUrl: 'https://registry.example.org/prism',
        summary: 'Updated official company registry entry and domain contact.',
      });
      currentOrg = makeOrganization({
        ...currentOrg,
        verificationStatus: 'PENDING',
        rejectionReason: null,
        verificationSubmittedAt: '2026-12-29T12:00:00.000Z',
      });
      return jsonResponse({
        success: true,
        data: {
          organization: currentOrg,
          verification: {
            contactEmail: body.contactEmail,
            evidenceUrl: body.evidenceUrl,
            summary: body.summary,
            submittedAt: '2026-12-29T12:00:00.000Z',
            submittedById: 'recruiter_2',
          },
        },
      });
    });

    mockRecruiterFetch({
      authUser: buildRecruiterUser({ id: 'recruiter_2', fullName: 'Kabir Mehta' }),
      onListOrgs: () => jsonResponse({ success: true, data: { organizations: [currentOrg] } }),
      onListMembers: () => jsonResponse({ success: true, data: { members: makeMembers() } }),
      onSubmitVerification,
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Registry link returned 404.')).toBeInTheDocument();
    expect(screen.getByText(/Last submitted: 2026-12-28 09:00 UTC/)).toBeInTheDocument();

    // ADMIN can edit org, cannot add/remove members
    expect(screen.getByRole('button', { name: 'Edit Organization' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove / })).not.toBeInTheDocument();
    expect(
      screen.getByText('Only organization owners can add or remove members.'),
    ).toBeInTheDocument();

    // Resubmit verification
    await user.type(screen.getByLabelText('Official Contact Email'), 'legal@prism.example.org');
    await user.type(
      screen.getByLabelText('Supporting Evidence URL'),
      'https://registry.example.org/prism',
    );
    await user.type(
      screen.getByLabelText('Verification Summary'),
      'Updated official company registry entry and domain contact.',
    );
    await user.click(screen.getByRole('button', { name: 'Resubmit Verification' }));

    expect(
      await screen.findByText('Verification request submitted and is now pending review.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Verification is pending review.')).toBeInTheDocument();
    // Private evidence URL / contact email from verification payload must NOT be displayed
    expect(screen.queryByText(/registry\.example\.org\/prism/)).not.toBeInTheDocument();
    expect(screen.queryByText(/legal@prism\.example\.org/)).not.toBeInTheDocument();
  });

  it('enforces MEMBER restrictions: read-only org & members, hides rejection details and verification form', async () => {
    const memberOrg = makeOrganization({
      membershipRole: 'MEMBER',
      verificationStatus: 'REJECTED',
      rejectionReason: null,
      verificationSubmittedAt: null,
    });

    mockRecruiterFetch({
      authUser: buildRecruiterUser({ id: 'recruiter_3', fullName: 'Ananya Rao' }),
      onListOrgs: () => jsonResponse({ success: true, data: { organizations: [memberOrg] } }),
      onListMembers: () => jsonResponse({ success: true, data: { members: makeMembers() } }),
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Prism Acoustic Studio' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Riya Deshmukh')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Organization' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove / })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Official Contact Email')).not.toBeInTheDocument();
    expect(screen.queryByText(/Last submitted:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reason:/)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Only organization owners and admins can submit verification requests or view review details.',
      ),
    ).toBeInTheDocument();
  });

  it('handles retryable API errors on initial load', async () => {
    const user = userEvent.setup();
    let attempt = 0;

    mockRecruiterFetch({
      authUser: buildRecruiterUser(),
      onListOrgs: () => {
        attempt += 1;
        if (attempt === 1) {
          return jsonResponse({ success: false, message: 'Service temporarily unavailable' }, 503);
        }
        return jsonResponse({ success: true, data: { organizations: [makeOrganization()] } });
      },
      onListMembers: () => jsonResponse({ success: true, data: { members: makeMembers() } }),
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load organizations')).toBeInTheDocument();
    expect(screen.getByText('Service temporarily unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Prism Acoustic Studio' }),
    ).toBeInTheDocument();
  });

  it('shows Recruiter Dashboard link in Navbar only for RECRUITER with recruiter:manage_org', async () => {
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

    const link = await screen.findByRole('link', { name: 'Recruiter Dashboard' });
    expect(link).toHaveAttribute('href', '/recruiter');
  });

  it('resets member and verification draft inputs when switching organizations', async () => {
    const user = userEvent.setup();
    const orgA = makeOrganization({
      id: 'org_a',
      slug: 'alpha-studio',
      name: 'Alpha Studio',
      membershipRole: 'OWNER',
      verificationStatus: 'UNVERIFIED',
    });
    const orgB = makeOrganization({
      id: 'org_b',
      slug: 'beta-agency',
      name: 'Beta Agency',
      description: 'Second organization profile.',
      membershipRole: 'OWNER',
      verificationStatus: 'UNVERIFIED',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildRecruiterUser() });
      }
      if (url.endsWith('/api/organizations/me') && method === 'GET') {
        return jsonResponse({ success: true, data: { organizations: [orgA, orgB] } });
      }
      if (url.endsWith('/api/organizations/org_a/members') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            members: [
              {
                id: 'mem_a1',
                organizationId: 'org_a',
                userId: 'recruiter_1',
                role: 'OWNER',
                fullName: 'Alpha Owner',
              },
            ],
          },
        });
      }
      if (url.endsWith('/api/organizations/org_b/members') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            members: [
              {
                id: 'mem_b1',
                organizationId: 'org_b',
                userId: 'recruiter_1',
                role: 'OWNER',
                fullName: 'Beta Owner',
              },
            ],
          },
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <RecruiterDashboardView />
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Alpha Studio' })).toBeInTheDocument();
    expect(await screen.findByText('Alpha Owner')).toBeInTheDocument();

    // Enter draft values for Organization A
    await user.type(screen.getByLabelText('User Email'), 'draft-member@alpha.test');
    await user.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
    await user.type(screen.getByLabelText('Official Contact Email'), 'verify@alpha.test');
    await user.type(
      screen.getByLabelText('Supporting Evidence URL'),
      'https://alpha.test/registry',
    );
    await user.type(screen.getByLabelText('Verification Summary'), 'Draft summary for Alpha.');

    // Switch to Organization B
    await user.click(screen.getByRole('button', { name: /Beta Agency/ }));

    expect(await screen.findByRole('heading', { name: 'Beta Agency' })).toBeInTheDocument();
    expect(await screen.findByText('Beta Owner')).toBeInTheDocument();
    expect(screen.getByText('Second organization profile.')).toBeInTheDocument();

    // Confirm all organization-specific draft inputs reset to defaults
    expect(screen.getByLabelText('User Email')).toHaveValue('');
    expect(screen.getByLabelText('Role')).toHaveValue('MEMBER');
    expect(screen.getByLabelText('Official Contact Email')).toHaveValue('');
    expect(screen.getByLabelText('Supporting Evidence URL')).toHaveValue('');
    expect(screen.getByLabelText('Verification Summary')).toHaveValue('');
  });
});
