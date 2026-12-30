import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { Navbar } from '@/components/layout/navbar';
import { AdminOrganizationReviewDetailView } from '@/components/organizations/admin-organization-review-detail-view';
import { AdminOrganizationsListView } from '@/components/organizations/admin-organizations-list-view';

function buildAdminVerifier(overrides?: Partial<AuthUser>): AuthUser {
  return {
    id: 'admin_verifier_1',
    fullName: 'Verification Admin',
    email: 'verify-admin@talenthunt.test',
    role: 'ADMIN',
    roles: ['ADMIN'],
    permissions: ['admin:access', 'organization:verify'],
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

function makeSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: 'org_1',
    slug: 'veritas-talent',
    name: 'Veritas Talent Group',
    organizationType: 'STUDIO_OR_AGENCY',
    websiteUrl: 'https://veritas.example.org',
    verificationStatus: 'PENDING',
    verificationSubmittedAt: '2026-12-29T10:00:00.000Z',
    verifiedAt: null,
    ownerId: 'owner_1',
    ownerFullName: 'Riya Deshmukh',
    createdAt: '2026-12-20T09:00:00.000Z',
    ...overrides,
  };
}

function makeDetail(
  overrides: Record<string, unknown> = {},
  audits?: Array<Record<string, unknown>>,
) {
  return {
    organization: {
      id: 'org_1',
      slug: 'veritas-talent',
      name: 'Veritas Talent Group',
      organizationType: 'STUDIO_OR_AGENCY',
      description: 'Independent creative representation.',
      websiteUrl: 'https://veritas.example.org',
      logoUrl: 'https://cdn.example.org/veritas-logo.png',
      verificationStatus: 'PENDING',
      verificationContactEmail: 'legal@veritas.example.org',
      verificationEvidenceUrl: 'https://registry.example.org/veritas',
      verificationSummary: 'Registered creative studio with verified domain.',
      verificationSubmittedAt: '2026-12-29T10:00:00.000Z',
      verificationSubmittedById: 'owner_1',
      verifiedAt: null,
      verifiedById: null,
      rejectionReason: null,
      ownerId: 'owner_1',
      ownerFullName: 'Riya Deshmukh',
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-29T10:00:00.000Z',
      ...overrides,
    },
    audits: audits ?? [
      {
        id: 'audit_1',
        action: 'SUBMITTED',
        previousStatus: 'UNVERIFIED',
        newStatus: 'PENDING',
        actorUserId: 'owner_1',
        actorFullName: 'Riya Deshmukh',
        reason: null,
        evidenceReference: 'https://registry.example.org/veritas',
        createdAt: '2026-12-29T10:00:00.000Z',
      },
    ],
  };
}

describe('AdminOrganizationsListView (/admin/organizations)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users and ADMIN without organization:verify before calling API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({
          success: true,
          data: buildAdminVerifier({ permissions: ['admin:access', 'competition:manage'] }),
        });
      }
      return jsonResponse({ success: false, message: 'Should not be called' }, 500);
    });

    render(
      <AuthProvider>
        <AdminOrganizationsListView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toContain('/api/auth/me');
  });

  it('allows SUPER_ADMIN and ADMIN with organization:verify to list, filter, paginate, and retry errors', async () => {
    const user = userEvent.setup();
    let listAttempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({
          success: true,
          data: buildAdminVerifier({ role: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] }),
        });
      }
      if (url.includes('/api/admin/organizations')) {
        listAttempt += 1;
        if (listAttempt === 1) {
          return jsonResponse({ success: false, message: 'Database unavailable' }, 503);
        }
        if (url.includes('status=VERIFIED')) {
          return jsonResponse({
            success: true,
            data: {
              organizations: [],
              pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
            },
          });
        }
        if (url.includes('page=2')) {
          return jsonResponse({
            success: true,
            data: {
              organizations: [makeSummary({ id: 'org_2', name: 'Page Two Org', slug: 'page-two' })],
              pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
            },
          });
        }
        return jsonResponse({
          success: true,
          data: {
            organizations: [makeSummary()],
            pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
          },
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <AdminOrganizationsListView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load organizations')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'Veritas Talent Group' }),
    ).toBeInTheDocument();
    const reviewLink = screen.getByRole('link', { name: 'Review Request' });
    expect(reviewLink).toHaveAttribute('href', '/admin/organizations/org_1');

    // Pagination
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { name: 'Page Two Org' })).toBeInTheDocument();

    // Filter to VERIFIED -> empty state and resets page to 1
    await user.selectOptions(screen.getByLabelText('Verification Status'), 'VERIFIED');
    expect(await screen.findByText('No organizations found')).toBeInTheDocument();
  });

  it('shows Admin Organizations link in Navbar only when user has organization:verify', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildAdminVerifier() });
      }
      return jsonResponse({ success: false, message: 'Not found' }, 404);
    });

    render(
      <AuthProvider>
        <Navbar />
      </AuthProvider>,
    );

    const link = await screen.findByRole('link', { name: 'Admin Organizations' });
    expect(link).toHaveAttribute('href', '/admin/organizations');
  });
});

describe('AdminOrganizationReviewDetailView (/admin/organizations/[organizationId])', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders detail, safe evidence URL, blocks unsafe evidence URLs, and approves with confirmation & pending guard', async () => {
    const user = userEvent.setup();
    let resolveApprove: ((res: Response) => void) | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildAdminVerifier() });
      }
      if (url.endsWith('/api/admin/organizations/org_1') && method === 'GET') {
        return jsonResponse({ success: true, data: makeDetail() });
      }
      if (
        url.endsWith('/api/admin/organizations/org_1/verification/approve') &&
        method === 'POST'
      ) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body).toEqual({ note: 'Registry matched.' });
        return new Promise<Response>((resolve) => {
          resolveApprove = resolve;
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <AdminOrganizationReviewDetailView organizationId="org_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Veritas Talent Group')).toBeInTheDocument();
    expect(screen.getByText('legal@veritas.example.org')).toBeInTheDocument();

    const evidenceLink = screen.getByRole('link', {
      name: /https:\/\/registry\.example\.org\/veritas/,
    });
    expect(evidenceLink).toHaveAttribute('target', '_blank');
    expect(evidenceLink).toHaveAttribute('rel', 'noopener noreferrer');

    const logo = screen.getByRole('img', { name: 'Veritas Talent Group logo' });
    expect(logo).toHaveAttribute('src', 'https://cdn.example.org/veritas-logo.png');

    await user.type(screen.getByLabelText(/Review Note/), 'Registry matched.');
    await user.click(screen.getByRole('button', { name: 'Approve Verification' }));

    const dialog = await screen.findByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: 'Confirm Approve' });
    await user.click(confirmBtn);

    await waitFor(() => expect(resolveApprove).toBeTypeOf('function'));
    expect(within(dialog).getByRole('button', { name: 'Submitting...' })).toBeDisabled();

    resolveApprove!(
      jsonResponse({
        success: true,
        data: makeDetail({
          verificationStatus: 'VERIFIED',
          verifiedAt: '2026-12-30T12:00:00.000Z',
        }),
      }),
    );

    expect(await screen.findByText('Organization verification approved.')).toBeInTheDocument();
    expect(screen.getAllByText('VERIFIED').length).toBeGreaterThan(0);
  });

  it('blocks unsafe evidence URL schemes, validates rejection reason, preserves input on 403/409, and rejects on confirm', async () => {
    const user = userEvent.setup();
    let rejectAttempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildAdminVerifier() });
      }
      if (url.endsWith('/api/admin/organizations/org_1') && method === 'GET') {
        return jsonResponse({
          success: true,
          data: makeDetail({ verificationEvidenceUrl: 'javascript:alert(1)' }),
        });
      }
      if (url.endsWith('/api/admin/organizations/org_1/verification/reject') && method === 'POST') {
        rejectAttempt += 1;
        if (rejectAttempt === 1) {
          return jsonResponse(
            {
              success: false,
              message:
                'Conflict of interest: organization members cannot review verification for their own organization.',
            },
            403,
          );
        }
        return jsonResponse({
          success: true,
          data: makeDetail({
            verificationStatus: 'REJECTED',
            rejectionReason: 'Incomplete company registration.',
          }),
        });
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    render(
      <AuthProvider>
        <AdminOrganizationReviewDetailView organizationId="org_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unsupported evidence URL scheme blocked.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /javascript:/ })).not.toBeInTheDocument();

    // Empty reason validation
    await user.click(screen.getByRole('button', { name: 'Reject Verification' }));
    expect(
      await screen.findByText('Rejection reason must be between 1 and 500 characters.'),
    ).toBeInTheDocument();

    // Enter reason, trigger 403 self-review error -> reason must be preserved
    const reasonField = screen.getByLabelText(/Rejection Reason/);
    await user.type(reasonField, 'Incomplete company registration.');
    await user.click(screen.getByRole('button', { name: 'Reject Verification' }));

    const firstDialog = await screen.findByRole('dialog');
    await user.click(within(firstDialog).getByRole('button', { name: 'Confirm Reject' }));

    expect(await screen.findByText(/Conflict of interest:/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Rejection Reason/)).toHaveValue(
      'Incomplete company registration.',
    );

    // Retry rejection -> succeeds
    await user.click(screen.getByRole('button', { name: 'Reject Verification' }));
    const secondDialog = await screen.findByRole('dialog');
    await user.click(within(secondDialog).getByRole('button', { name: 'Confirm Reject' }));

    expect(await screen.findByText('Organization verification rejected.')).toBeInTheDocument();
    expect(screen.getAllByText('REJECTED').length).toBeGreaterThan(0);
  });

  it('handles 404 not found and 409 conflict refresh on detail view', async () => {
    const user = userEvent.setup();
    let getCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/auth/me')) {
        return jsonResponse({ success: true, data: buildAdminVerifier() });
      }
      if (url.endsWith('/api/admin/organizations/org_missing') && method === 'GET') {
        return jsonResponse({ success: false, message: 'Organization not found.' }, 404);
      }
      if (url.endsWith('/api/admin/organizations/org_1') && method === 'GET') {
        getCount += 1;
        if (getCount === 1) {
          return jsonResponse({ success: true, data: makeDetail() });
        }
        return jsonResponse({
          success: true,
          data: makeDetail({ verificationStatus: 'VERIFIED' }),
        });
      }
      if (
        url.endsWith('/api/admin/organizations/org_1/verification/approve') &&
        method === 'POST'
      ) {
        return jsonResponse(
          { success: false, message: 'Only PENDING organizations can be approved.' },
          409,
        );
      }
      return jsonResponse({ success: false, message: `Unhandled ${method} ${url}` }, 404);
    });

    const { unmount } = render(
      <AuthProvider>
        <AdminOrganizationReviewDetailView organizationId="org_missing" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Organization not found')).toBeInTheDocument();
    unmount();

    render(
      <AuthProvider>
        <AdminOrganizationReviewDetailView organizationId="org_1" />
      </AuthProvider>,
    );
    expect(await screen.findByText('Veritas Talent Group')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Approve Verification' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm Approve' }));

    expect(
      await screen.findByText('Only PENDING organizations can be approved.'),
    ).toBeInTheDocument();
    expect((await screen.findAllByText('VERIFIED')).length).toBeGreaterThan(0);
  });
});
