import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, type AuthUser } from '@/components/auth/auth-provider';
import { MyCertificatesView } from '@/components/certificates/my-certificates-view';

function buildTalentUser(overrides?: Partial<AuthUser>): AuthUser {
  return {
    id: 'talent_1',
    fullName: 'Aarav Kulkarni',
    email: 'aarav@talenthunt.test',
    role: 'TALENT',
    roles: ['TALENT'],
    permissions: ['competition:participate'],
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
    status: 'ISSUED',
    competitionId: 'comp_1',
    competitionTitle: 'National Acoustic Showcase 2026',
    competitionSlug: 'national-acoustic-showcase-2026',
    participantType: 'INDIVIDUAL',
    teamName: null,
    rank: 1,
    awardTitle: 'Grand Prize',
    issuedAt: '2026-12-27T12:00:00.000Z',
    revokedAt: null,
    revokedReason: null,
    ...overrides,
  };
}

function mockMyCertificatesFetch(options: {
  authUser: AuthUser | null;
  onList: (url: string, init?: RequestInit) => Response | Promise<Response>;
  onDownload?: (url: string, init?: RequestInit) => Response | Promise<Response>;
}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/auth/me')) {
      if (!options.authUser) {
        return jsonResponse({ message: 'Unauthorized' }, 401);
      }
      return jsonResponse({ success: true, data: options.authUser });
    }
    if (url.endsWith('/api/competitions/me/certificates')) {
      return options.onList(url, init);
    }
    if (url.includes('/api/competitions/me/certificates/') && url.endsWith('/pdf')) {
      if (options.onDownload) {
        return options.onDownload(url, init);
      }
      return jsonResponse({ message: 'Not mocked' }, 500);
    }
    return jsonResponse({ message: `Unhandled URL: ${url}` }, 404);
  });
}

describe('MyCertificatesView (/competitions/certificates)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthenticated guests via RoleGuard without calling certificates API', async () => {
    const fetchSpy = mockMyCertificatesFetch({
      authUser: null,
      onList: () => jsonResponse({ success: true, data: { certificates: [] } }),
    });

    render(
      <AuthProvider>
        <MyCertificatesView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Authentication required')).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(([url]) =>
        String(url).includes('/api/competitions/me/certificates'),
      ),
    ).toBe(false);
  });

  it('renders loading state, personal certificates, public verification link, and revoked state', async () => {
    let resolveList: ((res: Response) => void) | undefined;

    mockMyCertificatesFetch({
      authUser: buildTalentUser(),
      onList: () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
    });

    render(
      <AuthProvider>
        <MyCertificatesView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Loading your certificates...')).toBeInTheDocument();
    await waitFor(() => {
      expect(typeof resolveList).toBe('function');
    });

    resolveList!(
      jsonResponse({
        success: true,
        data: {
          certificates: [
            makeCertificate(),
            makeCertificate({
              id: 'cert_2',
              verificationCode: 'TH-REVOKED12345',
              status: 'REVOKED',
              competitionTitle: 'Winter Finals',
              participantType: 'TEAM',
              teamName: 'Echo Collective',
              rank: 2,
              awardTitle: null,
              revokedAt: '2026-12-28T09:00:00.000Z',
              revokedReason: 'Eligibility review',
            }),
          ],
        },
      }),
    );

    expect(await screen.findByText('National Acoustic Showcase 2026')).toBeInTheDocument();
    expect(screen.getByText('Grand Prize · Rank #1')).toBeInTheDocument();
    expect(screen.getByText('TH-A1B2C3D4E5F6')).toBeInTheDocument();
    expect(screen.getByText('Winter Finals')).toBeInTheDocument();
    expect(screen.getByText('Rank #2 Recognition')).toBeInTheDocument();
    expect(screen.getByText('Team: Echo Collective')).toBeInTheDocument();
    expect(screen.getByText('Revoked certificates cannot be downloaded.')).toBeInTheDocument();
    expect(screen.getByText('Reason: Eligibility review')).toBeInTheDocument();

    const verifyLinks = screen.getAllByRole('link', { name: /Verify Publicly/i });
    expect(verifyLinks).toHaveLength(2);
    expect(verifyLinks[0]).toHaveAttribute('href', '/certificates/TH-A1B2C3D4E5F6');
    expect(verifyLinks[1]).toHaveAttribute('href', '/certificates/TH-REVOKED12345');

    // Only ISSUED certificate has Download PDF button
    expect(screen.getAllByRole('button', { name: /Download PDF/i })).toHaveLength(1);
  });

  it('renders empty state when user has no certificates', async () => {
    mockMyCertificatesFetch({
      authUser: buildTalentUser(),
      onList: () => jsonResponse({ success: true, data: { certificates: [] } }),
    });

    render(
      <AuthProvider>
        <MyCertificatesView />
      </AuthProvider>,
    );

    expect(await screen.findByText('No certificates yet')).toBeInTheDocument();
  });

  it('shows error state on list failure and recovers on retry', async () => {
    const user = userEvent.setup();
    let listCalls = 0;

    mockMyCertificatesFetch({
      authUser: buildTalentUser(),
      onList: () => {
        listCalls += 1;
        if (listCalls === 1) {
          return jsonResponse({ message: 'Service unavailable' }, 503);
        }
        return jsonResponse({
          success: true,
          data: { certificates: [makeCertificate()] },
        });
      },
    });

    render(
      <AuthProvider>
        <MyCertificatesView />
      </AuthProvider>,
    );

    expect(await screen.findByText('Unable to load certificates')).toBeInTheDocument();
    expect(screen.getByText('Service unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Try Again/i }));

    expect(await screen.findByText('National Acoustic Showcase 2026')).toBeInTheDocument();
    expect(listCalls).toBe(2);
  });

  it('downloads PDF with filename from API and prevents duplicate simultaneous downloads', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:https://talenthunt.test/cert-1');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    let resolveDownload: ((res: Response) => void) | undefined;
    let downloadCalls = 0;

    mockMyCertificatesFetch({
      authUser: buildTalentUser(),
      onList: () =>
        jsonResponse({
          success: true,
          data: { certificates: [makeCertificate()] },
        }),
      onDownload: (url) => {
        downloadCalls += 1;
        expect(url).toContain('/api/competitions/me/certificates/cert_1/pdf');
        return new Promise<Response>((resolve) => {
          resolveDownload = resolve;
        });
      },
    });

    render(
      <AuthProvider>
        <MyCertificatesView />
      </AuthProvider>,
    );

    const downloadBtn = await screen.findByRole('button', { name: /Download PDF/i });
    await user.click(downloadBtn);

    expect(screen.getByRole('button', { name: /Downloading PDF.../i })).toBeDisabled();
    expect(downloadCalls).toBe(1);

    // Attempt duplicate click while pending
    await user.click(screen.getByRole('button', { name: /Downloading PDF.../i }));
    expect(downloadCalls).toBe(1);

    resolveDownload!(
      new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition':
            'attachment; filename="talent-hunt-certificate-th-a1b2c3d4e5f6.pdf"',
        },
      }),
    );

    expect(
      await screen.findByText('Downloaded talent-hunt-certificate-th-a1b2c3d4e5f6.pdf.'),
    ).toBeInTheDocument();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:https://talenthunt.test/cert-1');
  });

  it('displays download failure message without claiming success', async () => {
    const user = userEvent.setup();

    mockMyCertificatesFetch({
      authUser: buildTalentUser(),
      onList: () =>
        jsonResponse({
          success: true,
          data: { certificates: [makeCertificate()] },
        }),
      onDownload: () =>
        jsonResponse({ message: 'Revoked certificates cannot be downloaded.' }, 409),
    });

    render(
      <AuthProvider>
        <MyCertificatesView />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /Download PDF/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Revoked certificates cannot be downloaded.',
      );
    });
    expect(screen.queryByText(/Downloaded /)).not.toBeInTheDocument();
  });
});
