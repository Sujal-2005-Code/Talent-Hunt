import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/app/login/page';
import { AuthProvider } from '@/components/auth/auth-provider';
import { Navbar } from '@/components/layout/navbar';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

describe('Login Page (/login) & Authentication State', () => {
  afterEach(() => {
    pushMock.mockReset();
    vi.restoreAllMocks();
  });

  it('renders login fields, validates empty/invalid inputs, and toggles password visibility', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, statusCode: 401, message: 'Auth required' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
    });

    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email address'), 'bad-email');
    await user.type(passwordInput, 'somepass');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
  });

  it('handles loading state, authenticates via /api/auth/login, and revalidates via /api/auth/me', async () => {
    const user = userEvent.setup();

    let resolveLogin: (res: Response) => void = () => {};
    const pendingLogin = new Promise<Response>((resolve) => {
      resolveLogin = resolve;
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // Initial mount /api/auth/me -> 401 unauthenticated
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Authentication required.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      // POST /api/auth/login -> pending
      .mockReturnValueOnce(pendingLogin)
      // Revalidation GET /api/auth/me -> 200 authenticated
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'usr_1',
              fullName: 'Active Creator',
              email: 'active@example.com',
              role: 'TALENT',
              status: 'ACTIVE',
              createdAt: '2026-12-16T10:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('Email address'), 'Active@Example.com');
    await user.type(screen.getByLabelText('Password'), 'TalentPass!2026');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    const loadingBtn = screen.getByRole('button', { name: /Signing in/i });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true');

    resolveLogin(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'usr_1',
            fullName: 'Active Creator',
            email: 'active@example.com',
            role: 'TALENT',
            status: 'ACTIVE',
            createdAt: '2026-12-16T10:00:00.000Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith('/');
    });

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('http://localhost:4000/api/auth/login');
    expect(fetchSpy.mock.calls[1]?.[1]?.credentials).toBe('include');
    expect(fetchSpy.mock.calls[2]?.[0]).toBe('http://localhost:4000/api/auth/me');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('displays invalid credential error feedback on 401 login rejection', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Authentication required.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Invalid email or password.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('Email address'), 'active@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPass!1');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('retrieves /api/auth/me in Navbar, logs out cleanly, and handles expired sessions gracefully', async () => {
    const user = userEvent.setup();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // Initial /api/auth/me -> authenticated
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'usr_1',
              fullName: 'Active Creator',
              email: 'active@example.com',
              role: 'TALENT',
              status: 'ACTIVE',
              createdAt: '2026-12-16T10:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      // POST /api/auth/logout -> 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { loggedOut: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const { unmount } = render(
      <AuthProvider>
        <Navbar />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Active Creator')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Sign Out' }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument();
    });
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('http://localhost:4000/api/auth/logout');
    expect(fetchSpy.mock.calls[1]?.[1]?.method).toBe('POST');
    expect(fetchSpy.mock.calls[1]?.[1]?.credentials).toBe('include');

    unmount();

    // Expired session (401 on /api/auth/me) falls back cleanly to unauthenticated
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, message: 'Session is invalid or expired.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <Navbar />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument();
    });
    expect(screen.queryByText('Active Creator')).not.toBeInTheDocument();
  });
});
