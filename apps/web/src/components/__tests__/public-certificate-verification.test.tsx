import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicCertificateVerificationView } from '@/components/certificates/public-certificate-verification-view';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeVerificationPayload(overrides: Record<string, unknown> = {}) {
  return {
    verificationStatus: 'VALID',
    verificationCode: 'TH-A1B2C3D4E5F6',
    competitionTitle: 'National Acoustic Showcase 2026',
    competitionSlug: 'national-acoustic-showcase-2026',
    rank: 1,
    awardTitle: 'Grand Prize',
    participantType: 'INDIVIDUAL',
    teamName: null,
    recipientDisplayName: 'Aria Public',
    recipientUsername: 'ariapublic',
    issuedAt: '2026-12-27T12:00:00.000Z',
    revokedAt: null,
    revokedReason: null,
    ...overrides,
  };
}

describe('PublicCertificateVerificationView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a loading state while verifying the certificate', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));

    const { container } = render(<PublicCertificateVerificationView code="TH-A1B2C3D4E5F6" />);

    expect(screen.getByText('Verifying certificate...')).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders a valid certificate with print-friendly layout and triggers window.print', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({
        success: true,
        data: makeVerificationPayload({
          participantType: 'TEAM',
          teamName: 'Echo Collective',
          recipientDisplayName: 'Private Participant',
          recipientUsername: null,
        }),
      }),
    );

    const { container } = render(<PublicCertificateVerificationView code="TH-A1B2C3D4E5F6" />);

    expect(await screen.findByRole('heading', { name: 'Private Participant' })).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/certificates/TH-A1B2C3D4E5F6'),
      expect.objectContaining({ method: 'GET' }),
    );
    expect(screen.getByText('National Acoustic Showcase 2026')).toBeInTheDocument();
    expect(screen.getByText('Grand Prize')).toBeInTheDocument();
    expect(screen.getByText('Grand Prize (Rank #1)')).toBeInTheDocument();
    expect(screen.getByText('Team: Echo Collective')).toBeInTheDocument();
    expect(screen.getByText('December 27, 2026')).toBeInTheDocument();
    expect(screen.getByText('TH-A1B2C3D4E5F6')).toBeInTheDocument();
    expect(screen.getAllByText('Valid & Issued').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();

    const printButton = screen.getByRole('button', { name: /Print Certificate/i });
    expect(printButton.closest('.print\\:hidden')).toBeInTheDocument();
    expect(
      container.querySelector('article[aria-label="Official Talent Hunt Certificate"]'),
    ).toBeInTheDocument();

    await user.click(printButton);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('renders a revoked certificate state without a print certificate action', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({
        success: true,
        data: makeVerificationPayload({
          verificationStatus: 'REVOKED',
          revokedAt: '2026-12-28T09:00:00.000Z',
          revokedReason: 'Eligibility review',
        }),
      }),
    );

    render(<PublicCertificateVerificationView code="TH-A1B2C3D4E5F6" />);

    expect(await screen.findByText('This certificate has been revoked')).toBeInTheDocument();
    expect(screen.getByText('Aria Public')).toBeInTheDocument();
    expect(screen.getByText('@ariapublic')).toBeInTheDocument();
    expect(screen.getByText('December 28, 2026')).toBeInTheDocument();
    expect(screen.getByText('Eligibility review')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Print Certificate/i })).not.toBeInTheDocument();
  });

  it('renders an invalid or unknown certificate state on 404', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ message: 'Certificate not found.', statusCode: 404 }, 404),
    );

    render(<PublicCertificateVerificationView code="TH-000000000000" />);

    expect(await screen.findByText('Certificate not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Competitions' })).toHaveAttribute(
      'href',
      '/competitions',
    );
  });

  it('handles blank verification codes without requesting the API', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(<PublicCertificateVerificationView code="   " />);

    expect(screen.getByText('Certificate not found')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows an error state on API failure and recovers on retry', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: makeVerificationPayload({
            awardTitle: null,
            rank: 2,
          }),
        }),
      );

    render(<PublicCertificateVerificationView code="TH-A1B2C3D4E5F6" />);

    expect(await screen.findByText('Unable to verify certificate')).toBeInTheDocument();
    expect(screen.getByText('Network unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Try Again/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Aria Public' })).toBeInTheDocument();
    });
    expect(screen.getByText('Rank #2 Recognition')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
