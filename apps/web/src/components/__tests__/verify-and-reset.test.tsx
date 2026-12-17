import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ForgotPasswordPage from '@/app/forgot-password/page';
import ResetPasswordPage from '@/app/reset-password/page';
import VerifyEmailPage from '@/app/verify-email/page';
import { clearVerificationConfirmCacheForTests } from '@/components/auth/verify-email-client';

let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

describe('Email Verification (/verify-email) & Password Recovery (/forgot-password, /reset-password)', () => {
  afterEach(() => {
    mockSearchParams = new URLSearchParams();
    clearVerificationConfirmCacheForTests();
    vi.restoreAllMocks();
  });

  it('validates and sends verification email requests on /verify-email without token', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            sent: true,
            message:
              'If an eligible account matches that email address, a verification email has been sent.',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<VerifyEmailPage />);

    await user.click(screen.getByRole('button', { name: 'Send Verification Email' }));
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email address'), 'creator@example.com');
    await user.click(screen.getByRole('button', { name: 'Send Verification Email' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'If an eligible account matches that email address, a verification email has been sent.',
      );
    });
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://localhost:4000/api/auth/verify-email/request');
  });

  it('confirms email verification on /verify-email?token=... and handles invalid/expired tokens', async () => {
    mockSearchParams = new URLSearchParams('token=valid_verify_token_123456');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              verified: true,
              message: 'Your email has been verified. You can now sign in.',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            statusCode: 400,
            message: 'Verification token is invalid or has expired.',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const { unmount } = render(<VerifyEmailPage />);

    await waitFor(() => {
      expect(screen.getByText('Email verified')).toBeInTheDocument();
    });
    const signInLinks = screen.getAllByRole('link', { name: 'Sign In' });
    expect(signInLinks[0]).toHaveAttribute('href', '/login');
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://localhost:4000/api/auth/verify-email/confirm');
    unmount();

    mockSearchParams = new URLSearchParams('token=expired_verify_token_123456');
    render(<VerifyEmailPage />);

    await waitFor(() => {
      expect(screen.getByText('Verification failed')).toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Verification token is invalid or has expired.',
    );
    expect(screen.getByRole('button', { name: 'Send Verification Email' })).toBeInTheDocument();
  });

  it('validates and submits /forgot-password showing generic confirmation response', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            sent: true,
            message:
              'If an active account matches that email address, password reset instructions have been sent.',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<ForgotPasswordPage />);

    await user.click(screen.getByRole('button', { name: 'Send Reset Link' }));
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email address'), 'Aria@Example.com');
    await user.click(screen.getByRole('button', { name: 'Send Reset Link' }));

    await waitFor(() => {
      expect(screen.getByText('Check your email')).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'If an active account matches that email address, password reset instructions have been sent.',
    );
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      'http://localhost:4000/api/auth/password-reset/request',
    );
  });

  it('handles missing token, validation, success, and invalid/expired API errors on /reset-password', async () => {
    const user = userEvent.setup();

    const { unmount } = render(<ResetPasswordPage />);
    expect(screen.getByText('Invalid reset link')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request New Reset Link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    unmount();

    mockSearchParams = new URLSearchParams('token=reset_token_1234567890');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            statusCode: 400,
            message: 'Password reset token is invalid or has expired.',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              reset: true,
              message: 'Your password has been updated. Please sign in with your new password.',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(<ResetPasswordPage />);

    const newPasswordInput = screen.getByLabelText('New password');
    const confirmInput = screen.getByLabelText('Confirm new password');
    expect(newPasswordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show new password' }));
    expect(newPasswordInput).toHaveAttribute('type', 'text');

    await user.type(newPasswordInput, 'weak');
    await user.type(confirmInput, 'different');
    await user.click(screen.getByRole('button', { name: 'Update Password' }));
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.clear(newPasswordInput);
    await user.clear(confirmInput);
    await user.type(newPasswordInput, 'StrongReset!2026');
    await user.type(confirmInput, 'StrongReset!2026');

    await user.click(screen.getByRole('button', { name: 'Update Password' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Password reset token is invalid or has expired.',
      );
    });

    await user.click(screen.getByRole('button', { name: 'Update Password' }));
    await waitFor(() => {
      expect(screen.getByText('Password updated')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Sign In with New Password' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
