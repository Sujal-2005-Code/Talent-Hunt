import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { AdminCertificatesManager } from '@/components/competitions/admin-certificates-manager';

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

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeCertificate(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cert_1',
    verificationCode: 'TH-A1B2C3D4E5F6',
    competitionId: 'comp_1',
    resultId: 'res_1',
    recipientUserId: 'talent_1',
    recipientFullName: 'Aarav Kulkarni',
    recipientUsername: 'aaravk',
    participantType: 'INDIVIDUAL',
    teamId: null,
    teamName: null,
    competitionTitle: 'National Acoustic Showcase 2026',
    competitionSlug: 'national-acoustic-showcase-2026',
    rank: 1,
    awardTitle: 'Grand Prize',
    status: 'ISSUED',
    issuedById: 'admin_1',
    issuedAt: '2026-12-27T12:00:00.000Z',
    revokedAt: null,
    revokedById: null,
    revokedReason: null,
    ...overrides,
  };
}

function mockCertificatesFetch(options: {
  authUser: AuthUser | null;
  onList: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onIssue?: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onRevoke?: (url: string, init?: RequestInit) => Response | Promise<Response>;
}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      if (!options.authUser) {
        return jsonResponse({ message: 'Unauthorized' }, 401);
      }
      return jsonResponse({ success: true, data: options.authUser });
    }
    if (url.endsWith('/api/auth/csrf')) {
      return jsonResponse({ success: true, data: { csrfToken: 'csrf_test_token' } });
    }
    if (url.endsWith('/certificates/issue')) {
      if (options.onIssue) {
        return options.onIssue(url, init);
      }
      return jsonResponse({ message: 'Not mocked' }, 500);
    }
    if (url.includes('/certificates/') && url.endsWith('/revoke')) {
      if (options.onRevoke) {
        return options.onRevoke(url, init);
      }
      return jsonResponse({ message: 'Not mocked' }, 500);
    }
    if (url.endsWith('/certificates')) {
      return options.onList(url, init);
    }
    return jsonResponse({ message: `Unhandled URL: ${url}` }, 404);
  });
}

describe('AdminCertificatesManager (/admin/competitions/[competitionId]/certificates)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthorized users via RoleGuard without calling the certificates API', async () => {
    const fetchSpy = mockCertificatesFetch({
      authUser: buildAdminUser({
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['competition:participate'],
      }),
      onList: () => jsonResponse({ success: true, data: {} }),
    });

    render(
      <AuthProvider>
        <AdminCertificatesManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(([url]) =>
        String(url).includes('/admin/competitions/comp_1/certificates'),
      ),
    ).toBe(false);
  });

  it('shows empty state and disables issuance when competition is not COMPLETED', async () => {
    mockCertificatesFetch({
      authUser: buildAdminUser(),
      onList: () =>
        jsonResponse({
          success: true,
          data: {
            competitionId: 'comp_1',
            competitionTitle: 'Draft Showcase',
            competitionStatus: 'PUBLISHED',
            certificates: [],
          },
        }),
    });

    render(
      <AuthProvider>
        <AdminCertificatesManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Draft Showcase')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Certificates can only be issued for COMPLETED competitions (current status: PUBLISHED).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Recipient Scope')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Issue Certificates' })).toBeDisabled();
    expect(screen.getByText('No certificates issued yet')).toBeInTheDocument();
  });

  it('selects issuance scope, confirms issuance, prevents duplicate submits, and displays summary', async () => {
    const user = userEvent.setup();
    let certificatesList: Array<ReturnType<typeof makeCertificate>> = [];
    let resolveIssue: ((res: Response) => void) | undefined;
    let issueCalls = 0;

    mockCertificatesFetch({
      authUser: buildAdminUser(),
      onList: () =>
        jsonResponse({
          success: true,
          data: {
            competitionId: 'comp_1',
            competitionTitle: 'National Acoustic Showcase 2026',
            competitionStatus: 'COMPLETED',
            certificates: certificatesList,
          },
        }),
      onIssue: (_url, init) => {
        issueCalls += 1;
        expect(JSON.parse(String(init?.body))).toEqual({ scope: 'AWARDED' });
        return new Promise<Response>((resolve) => {
          resolveIssue = resolve;
        });
      },
    });

    render(
      <AuthProvider>
        <AdminCertificatesManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('National Acoustic Showcase 2026')).toBeInTheDocument();

    const scopeSelect = screen.getByLabelText('Recipient Scope');
    await user.selectOptions(scopeSelect, 'AWARDED');
    await user.click(screen.getByRole('button', { name: 'Issue Certificates' }));

    expect(screen.getByText('Confirm Certificate Issuance')).toBeInTheDocument();
    const confirmButton = screen.getByRole('button', { name: 'Confirm Issuance' });
    await user.click(confirmButton);
    expect(confirmButton).toBeDisabled();
    expect(issueCalls).toBe(1);

    const issuedCert = makeCertificate();
    certificatesList = [issuedCert];
    resolveIssue!(
      jsonResponse({
        success: true,
        data: {
          competitionId: 'comp_1',
          scope: 'AWARDED',
          issuedCount: 1,
          alreadyIssuedCount: 0,
          skippedCount: 2,
          certificates: certificatesList,
        },
      }),
    );

    expect(
      await screen.findByText(
        'Issuance complete (AWARDED): 1 issued, 0 already issued, 2 skipped.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Aarav Kulkarni')).toBeInTheDocument();
    expect(screen.getByText('TH-A1B2C3D4E5F6')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Public Verification' })).toHaveAttribute(
      'href',
      '/certificates/TH-A1B2C3D4E5F6',
    );
  });

  it('handles failed issuance without claiming success and refreshes on 409', async () => {
    const user = userEvent.setup();
    let listCalls = 0;

    mockCertificatesFetch({
      authUser: buildAdminUser(),
      onList: () => {
        listCalls += 1;
        return jsonResponse({
          success: true,
          data: {
            competitionId: 'comp_1',
            competitionTitle: 'National Acoustic Showcase 2026',
            competitionStatus: 'COMPLETED',
            certificates: [],
          },
        });
      },
      onIssue: () =>
        jsonResponse(
          { message: 'No officially published competition results exist to issue certificates.' },
          409,
        ),
    });

    render(
      <AuthProvider>
        <AdminCertificatesManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('National Acoustic Showcase 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Issue Certificates' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Issuance' }));

    expect(
      await screen.findByText(
        'No officially published competition results exist to issue certificates.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Issuance complete/)).not.toBeInTheDocument();
    expect(listCalls).toBe(2);
  });

  it('validates revocation reason, revokes certificate, and refreshes into REVOKED state', async () => {
    const user = userEvent.setup();
    let certificatesList = [makeCertificate()];

    mockCertificatesFetch({
      authUser: buildAdminUser(),
      onList: () =>
        jsonResponse({
          success: true,
          data: {
            competitionId: 'comp_1',
            competitionTitle: 'National Acoustic Showcase 2026',
            competitionStatus: 'COMPLETED',
            certificates: certificatesList,
          },
        }),
      onRevoke: (_url, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ reason: 'Eligibility review' });
        const revoked = makeCertificate({
          status: 'REVOKED',
          revokedAt: '2026-12-28T09:00:00.000Z',
          revokedReason: 'Eligibility review',
        });
        certificatesList = [revoked];
        return jsonResponse({ success: true, data: { certificate: revoked } });
      },
    });

    render(
      <AuthProvider>
        <AdminCertificatesManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Aarav Kulkarni')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(screen.getByText('Revoke Certificate')).toBeInTheDocument();

    // Blank reason is blocked client-side
    await user.click(screen.getByRole('button', { name: 'Confirm Revocation' }));
    expect(screen.getByText('A revocation reason is required.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Revocation Reason'), '  Eligibility review  ');
    await user.click(screen.getByRole('button', { name: 'Confirm Revocation' }));

    await waitFor(() => {
      expect(screen.getByText('Reason: Eligibility review')).toBeInTheDocument();
    });
    expect(screen.getByText('REVOKED')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
  });

  it('handles failed revocation preserving user input and handles API load errors with retry', async () => {
    const user = userEvent.setup();
    let listCalls = 0;

    mockCertificatesFetch({
      authUser: buildAdminUser(),
      onList: () => {
        listCalls += 1;
        if (listCalls === 1) {
          return jsonResponse({ message: 'Temporary failure' }, 500);
        }
        return jsonResponse({
          success: true,
          data: {
            competitionId: 'comp_1',
            competitionTitle: 'National Acoustic Showcase 2026',
            competitionStatus: 'COMPLETED',
            certificates: [makeCertificate()],
          },
        });
      },
      onRevoke: () => jsonResponse({ message: 'Unable to revoke right now' }, 500),
    });

    render(
      <AuthProvider>
        <AdminCertificatesManager competitionId="comp_1" />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load certificates')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Try Again/i }));

    expect(await screen.findByText('Aarav Kulkarni')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    const reasonBox = screen.getByLabelText('Revocation Reason');
    await user.type(reasonBox, 'Clerical correction');
    await user.click(screen.getByRole('button', { name: 'Confirm Revocation' }));

    expect(await screen.findByText('Unable to revoke right now')).toBeInTheDocument();
    expect(screen.getByLabelText('Revocation Reason')).toHaveValue('Clerical correction');
  });
});
