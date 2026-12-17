import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RegisterPage from '@/app/register/page';

describe('Registration Page (/register)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all registration fields and toggles password visibility', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Join Talent Hunt' })).toBeInTheDocument();

    const fullNameInput = screen.getByLabelText('Full name');
    const emailInput = screen.getByLabelText('Email address');
    const passwordInput = screen.getByLabelText('Password');
    const confirmInput = screen.getByLabelText('Confirm password');

    expect(fullNameInput).toBeInTheDocument();
    expect(emailInput).toBeInTheDocument();
    expect(passwordInput).toHaveAttribute('type', 'password');
    expect(confirmInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: 'Show confirm password' }));
    expect(confirmInput).toHaveAttribute('type', 'text');
  });

  it('validates required fields, invalid email, weak password, and password mismatch', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(<RegisterPage />);

    // Empty submit
    await user.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(screen.getByText('Full name must be at least 2 characters.')).toBeInTheDocument();
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByText('Please confirm your password.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Invalid email + weak password + mismatch
    await user.type(screen.getByLabelText('Full name'), 'Aria Kapoor');
    await user.type(screen.getByLabelText('Email address'), 'invalid-email');
    await user.type(screen.getByLabelText('Password'), 'weakpass');
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Password must include uppercase, lowercase, a number, and a special character.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows loading state while submitting and displays confirmation on API success', async () => {
    const user = userEvent.setup();

    let resolveFetch: (value: Response) => void = () => {};
    const pendingPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(pendingPromise);

    render(<RegisterPage />);

    await user.type(screen.getByLabelText('Full name'), 'Aria Kapoor');
    await user.type(screen.getByLabelText('Email address'), 'Aria@Example.com');
    await user.type(screen.getByLabelText('Password'), 'TalentPass!2026');
    await user.type(screen.getByLabelText('Confirm password'), 'TalentPass!2026');

    const submitBtn = screen.getByRole('button', { name: 'Create Account' });
    await user.click(submitBtn);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchSpy.mock.calls[0]!;
    expect(requestUrl).toBe('http://localhost:4000/api/auth/register');
    expect(requestInit?.method).toBe('POST');
    expect(requestInit?.body).toBe(
      JSON.stringify({
        fullName: 'Aria Kapoor',
        email: 'aria@example.com',
        password: 'TalentPass!2026',
      }),
    );

    const loadingBtn = screen.getByRole('button', { name: /Creating account/i });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true');

    resolveFetch(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'usr_123',
            fullName: 'Aria Kapoor',
            email: 'aria@example.com',
            role: 'TALENT',
            status: 'PENDING_VERIFICATION',
            createdAt: '2026-12-16T12:00:00.000Z',
          },
          timestamp: '2026-12-16T12:00:00.000Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await waitFor(() => {
      expect(screen.getByText('Verify your email')).toBeInTheDocument();
    });
    expect(screen.getByText('aria@example.com')).toBeInTheDocument();
    expect(screen.getByText('PENDING_VERIFICATION')).toBeInTheDocument();
  });

  it('displays duplicate email and network error responses cleanly', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            statusCode: 409,
            error: 'Conflict',
            message: 'An account with this email address already exists.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockRejectedValueOnce(new Error('Network connection failed.'));

    render(<RegisterPage />);

    await user.type(screen.getByLabelText('Full name'), 'Aria Kapoor');
    await user.type(screen.getByLabelText('Email address'), 'aria@example.com');
    await user.type(screen.getByLabelText('Password'), 'TalentPass!2026');
    await user.type(screen.getByLabelText('Confirm password'), 'TalentPass!2026');

    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'An account with this email address already exists.',
      );
    });

    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network connection failed.');
    });
  });

  it('displays email verification notice after registration and handles resend verification', async () => {
    const user = userEvent.setup();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              fullName: 'Meera Nair',
              email: 'meera@example.com',
              status: 'PENDING_VERIFICATION',
              pendingVerification: true,
              expiresAt: '2026-12-18T12:00:00.000Z',
              message: 'Verification email sent. Please check your inbox to activate your account.',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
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
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            statusCode: 429,
            message: 'Too many requests. Please wait before trying again.',
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(<RegisterPage />);

    await user.type(screen.getByLabelText('Full name'), 'Meera Nair');
    await user.type(screen.getByLabelText('Email address'), 'meera@example.com');
    await user.type(screen.getByLabelText('Password'), 'TalentPass!2026');
    await user.type(screen.getByLabelText('Confirm password'), 'TalentPass!2026');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(screen.getByText('Email verification required')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Resend Verification Email' }));
    await waitFor(() => {
      expect(
        screen.getByText(
          'If an eligible account matches that email address, a verification email has been sent.',
        ),
      ).toBeInTheDocument();
    });
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('http://localhost:4000/api/auth/verify-email/request');

    await user.click(screen.getByRole('button', { name: 'Resend Verification Email' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Too many requests. Please wait before trying again.',
      );
    });
  });
});
