import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { AuthorizedOnly, RoleGuard } from '@/components/auth/role-guard';
import { Navbar } from '@/components/layout/navbar';
import {
  filterAuthorizedNavigation,
  getUserPermissions,
  getUserRoles,
  hasAllPermissions,
  hasAnyRole,
  hasPermission,
  hasRole,
  isAuthorized,
  type RoleAwareNavItem,
} from '@/lib/rbac';

describe('Frontend RBAC Utilities, RoleGuard, and Navigation Restrictions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('evaluates roles, multi-role combinations, permissions, and ignores untrusted values', () => {
    const multiRoleUser = {
      role: 'TALENT',
      roles: ['TALENT', 'JUDGE', 'UNKNOWN_BOGUS_ROLE'],
      permissions: ['portfolio:manage_self', 'competition:score_assigned', 'bogus:perm'],
    };

    expect(getUserRoles(multiRoleUser)).toEqual(['TALENT', 'JUDGE']);
    expect(getUserPermissions(multiRoleUser)).toEqual([
      'portfolio:manage_self',
      'competition:score_assigned',
    ]);
    expect(hasRole(multiRoleUser, 'JUDGE')).toBe(true);
    expect(hasRole(multiRoleUser, 'ADMIN')).toBe(false);
    expect(hasAnyRole(multiRoleUser, ['ADMIN', 'JUDGE'])).toBe(true);
    expect(hasPermission(multiRoleUser, 'competition:score_assigned')).toBe(true);
    expect(hasAllPermissions(multiRoleUser, ['portfolio:manage_self', 'admin:access'])).toBe(false);
    expect(isAuthorized(multiRoleUser, {})).toBe(false);
    expect(
      isAuthorized(multiRoleUser, {
        roles: ['JUDGE'],
        permissions: ['competition:score_assigned'],
      }),
    ).toBe(true);
    expect(getUserRoles(null)).toEqual([]);
  });

  it('filters navigation items strictly according to user roles and permissions', () => {
    const items: RoleAwareNavItem[] = [
      { label: 'Public Feed', href: '/' },
      { label: 'Judge Queue', href: '/judge', requiredRoles: ['JUDGE'] },
      {
        label: 'Admin Settings',
        href: '/admin',
        requiredRoles: ['ADMIN'],
        requiredPermissions: ['admin:access'],
      },
    ];

    const talentOnly = {
      role: 'TALENT',
      roles: ['TALENT'],
      permissions: ['portfolio:manage_self'],
    };
    expect(filterAuthorizedNavigation(items, null).map((i) => i.label)).toEqual(['Public Feed']);
    expect(filterAuthorizedNavigation(items, talentOnly).map((i) => i.label)).toEqual([
      'Public Feed',
    ]);

    const adminUser = {
      role: 'ADMIN',
      roles: ['ADMIN'],
      permissions: ['admin:access', 'admin:manage_roles'],
    };
    expect(filterAuthorizedNavigation(items, adminUser).map((i) => i.label)).toEqual([
      'Public Feed',
      'Admin Settings',
    ]);
  });

  it('renders RoleGuard loading state, unauthenticated gate, access-denied gate, and authorized content', async () => {
    let resolveMe: (res: Response) => void = () => {};
    const pendingMe = new Promise<Response>((resolve) => {
      resolveMe = resolve;
    });

    vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(pendingMe);

    const { unmount } = render(
      <AuthProvider>
        <RoleGuard roles={['ADMIN']} permissions={['admin:access']}>
          <div>Protected Admin Section</div>
        </RoleGuard>
      </AuthProvider>,
    );

    expect(screen.getByText('Checking permissions...')).toBeInTheDocument();

    resolveMe(
      new Response(JSON.stringify({ success: false, message: 'Authentication required.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByText('Authentication required')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login');
    expect(screen.queryByText('Protected Admin Section')).not.toBeInTheDocument();
    unmount();

    // Authenticated TALENT user lacks ADMIN -> access denied
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'usr_talent',
            fullName: 'Maya Talent',
            email: 'maya@example.com',
            role: 'TALENT',
            roles: ['TALENT'],
            permissions: ['portfolio:manage_self'],
            status: 'ACTIVE',
            createdAt: '2026-12-16T12:00:00.000Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { unmount: unmountDenied } = render(
      <AuthProvider>
        <RoleGuard roles={['ADMIN']} permissions={['admin:access']}>
          <div>Protected Admin Section</div>
        </RoleGuard>
        <AuthorizedOnly roles={['ADMIN']}>
          <a href="/admin">Admin Link</a>
        </AuthorizedOnly>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Access denied')).toBeInTheDocument();
    });
    expect(screen.queryByText('Protected Admin Section')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin Link' })).not.toBeInTheDocument();
    unmountDenied();

    // Authenticated ADMIN user renders protected children and Navbar role badge
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'usr_admin',
            fullName: 'Ravi Admin',
            email: 'ravi@example.com',
            role: 'ADMIN',
            roles: ['ADMIN'],
            permissions: ['admin:access', 'admin:manage_roles'],
            status: 'ACTIVE',
            createdAt: '2026-12-16T12:00:00.000Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <AuthProvider>
        <Navbar />
        <RoleGuard roles={['ADMIN']} permissions={['admin:access']}>
          <div>Protected Admin Section</div>
        </RoleGuard>
        <AuthorizedOnly roles={['ADMIN']}>
          <a href="/admin">Admin Link</a>
        </AuthorizedOnly>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Protected Admin Section')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Admin Link' })).toBeInTheDocument();
    expect(screen.getByText('ADMIN')).toBeInTheDocument();
  });
});
