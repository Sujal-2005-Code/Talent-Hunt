'use client';

import * as React from 'react';
import Link from 'next/link';
import { Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingIndicator } from '@/components/ui/spinner';
import { isAuthorized, type PermissionKey, type PlatformRole } from '@/lib/rbac';

interface RoleGuardProps {
  roles?: readonly PlatformRole[];
  permissions?: readonly PermissionKey[];
  requireOnboarding?: boolean;
  children: React.ReactNode;
  loadingFallback?: React.ReactNode;
}

export function RoleGuard({
  roles,
  permissions,
  requireOnboarding = false,
  children,
  loadingFallback,
}: RoleGuardProps) {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return (
      loadingFallback ?? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <LoadingIndicator showLabel label="Checking permissions..." />
          </CardContent>
        </Card>
      )
    );
  }

  if (status === 'unauthenticated' || !user) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Authentication required</CardTitle>
              <CardDescription>
                Sign in with an authorized Talent Hunt account to view this section.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="alert"
            className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
          >
            You must be signed in to access this protected resource.
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/">Return Home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!isAuthorized(user, { roles, permissions })) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Access denied</CardTitle>
              <CardDescription>
                Your account does not have permission to access this area.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="alert"
            className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
          >
            Authorization checks are enforced by the backend server. Contact an administrator if you
            believe you need additional access.
          </div>
          <Button variant="outline" asChild>
            <Link href="/">Return Home</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (requireOnboarding && user.onboardingComplete === false) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Complete onboarding to continue</CardTitle>
              <CardDescription>
                Finish your required Talent Hunt profile setup before accessing this area.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/onboarding">Continue Onboarding</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">Return Home</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}

interface AuthorizedOnlyProps {
  roles?: readonly PlatformRole[];
  permissions?: readonly PermissionKey[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function AuthorizedOnly({
  roles,
  permissions,
  children,
  fallback = null,
}: AuthorizedOnlyProps) {
  const { status, user } = useAuth();

  if (status !== 'authenticated' || !user || !isAuthorized(user, { roles, permissions })) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
