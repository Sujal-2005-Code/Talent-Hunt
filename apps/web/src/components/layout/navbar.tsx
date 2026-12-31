'use client';

import * as React from 'react';
import Link from 'next/link';
import { LogOut, Menu } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '@/components/layout/nav-items';
import {
  filterAuthorizedNavigation,
  getUserRoles,
  hasPermission,
  hasRole,
  isAuthorized,
} from '@/lib/rbac';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

export function Navbar() {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const { status, user, isLoggingOut, logout } = useAuth();
  const visiblePrimaryNav = React.useMemo(
    () => filterAuthorizedNavigation(PRIMARY_NAV_ITEMS, user),
    [user],
  );
  const visibleSecondaryNav = React.useMemo(
    () => filterAuthorizedNavigation(SECONDARY_NAV_ITEMS, user),
    [user],
  );
  const userRoles = React.useMemo(() => getUserRoles(user), [user]);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-sm bg-primary text-xs font-semibold tracking-tight text-primary-foreground"
          >
            TH
          </span>
          <span className="text-base font-semibold tracking-tight text-foreground">
            Talent Hunt
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
          {visiblePrimaryNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/design-system">Design System</Link>
          </Button>
          {status === 'authenticated' && user ? (
            <>
              <Badge variant="outline">{user.fullName}</Badge>
              {userRoles.length > 0 ? (
                <Badge variant="secondary">{userRoles.join(' · ')}</Badge>
              ) : null}
              {hasPermission(user, 'content:engage') ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/saved">Saved</Link>
                </Button>
              ) : null}
              {isAuthorized(user, {
                roles: ['RECRUITER'],
                permissions: ['recruiter:manage_org'],
              }) ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/recruiter">Recruiter Dashboard</Link>
                </Button>
              ) : null}
              {isAuthorized(user, {
                roles: ['RECRUITER'],
                permissions: ['opportunity:manage_self'],
              }) ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/recruiter/opportunities">Manage Opportunities</Link>
                </Button>
              ) : null}
              {isAuthorized(user, {
                roles: ['ADMIN', 'SUPER_ADMIN'],
                permissions: ['admin:access', 'competition:manage'],
              }) ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/admin/competitions">Admin Competitions</Link>
                </Button>
              ) : null}
              {isAuthorized(user, {
                roles: ['ADMIN', 'SUPER_ADMIN'],
                permissions: ['admin:access', 'organization:verify'],
              }) ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/admin/organizations">Admin Organizations</Link>
                </Button>
              ) : null}
              {user.onboardingComplete === false ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/onboarding">Complete Setup</Link>
                </Button>
              ) : hasRole(user, 'TALENT') ? (
                <>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/settings/profile">Profile Settings</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/settings/portfolio">Portfolio</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/settings/posts">Posts</Link>
                  </Button>
                  {isAuthorized(user, {
                    roles: ['TALENT'],
                    permissions: ['opportunity:apply'],
                  }) ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href="/applications">Applications</Link>
                    </Button>
                  ) : null}
                </>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoggingOut}
                onClick={() => void logout()}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {isLoggingOut ? 'Signing out...' : 'Sign Out'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" asChild>
                <Link href="/login">Sign In</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/register">Create Account</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center md:hidden">
          <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" size="icon" aria-label="Open navigation menu">
                <Menu className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Talent Hunt</DialogTitle>
                <DialogDescription>Discover. Showcase. Get Recognized.</DialogDescription>
              </DialogHeader>
              <nav aria-label="Mobile menu navigation" className="flex flex-col gap-1 pt-2">
                {[...visiblePrimaryNav, ...visibleSecondaryNav].map((item) => (
                  <DialogClose key={item.href} asChild>
                    <Link
                      href={item.href}
                      className="rounded-md px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {item.label}
                    </Link>
                  </DialogClose>
                ))}
              </nav>
              <div className="space-y-2 border-t border-border pt-4">
                {status === 'authenticated' && user ? (
                  <>
                    <div className="space-y-1 rounded-md border border-border bg-card px-3 py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium text-foreground">{user.fullName}</p>
                        {userRoles.length > 0 ? (
                          <Badge variant="secondary">{userRoles.join(' · ')}</Badge>
                        ) : null}
                      </div>
                      <p className="th-caption">{user.email}</p>
                    </div>
                    <div className="flex flex-col gap-2">
                      {hasPermission(user, 'content:engage') ? (
                        <DialogClose asChild>
                          <Button variant="outline" className="w-full" asChild>
                            <Link href="/saved">Saved</Link>
                          </Button>
                        </DialogClose>
                      ) : null}
                      {isAuthorized(user, {
                        roles: ['RECRUITER'],
                        permissions: ['recruiter:manage_org'],
                      }) ? (
                        <DialogClose asChild>
                          <Button variant="outline" className="w-full" asChild>
                            <Link href="/recruiter">Recruiter Dashboard</Link>
                          </Button>
                        </DialogClose>
                      ) : null}
                      {isAuthorized(user, {
                        roles: ['RECRUITER'],
                        permissions: ['opportunity:manage_self'],
                      }) ? (
                        <DialogClose asChild>
                          <Button variant="outline" className="w-full" asChild>
                            <Link href="/recruiter/opportunities">Manage Opportunities</Link>
                          </Button>
                        </DialogClose>
                      ) : null}
                      {isAuthorized(user, {
                        roles: ['ADMIN', 'SUPER_ADMIN'],
                        permissions: ['admin:access', 'competition:manage'],
                      }) ? (
                        <DialogClose asChild>
                          <Button variant="outline" className="w-full" asChild>
                            <Link href="/admin/competitions">Admin Competitions</Link>
                          </Button>
                        </DialogClose>
                      ) : null}
                      {isAuthorized(user, {
                        roles: ['ADMIN', 'SUPER_ADMIN'],
                        permissions: ['admin:access', 'organization:verify'],
                      }) ? (
                        <DialogClose asChild>
                          <Button variant="outline" className="w-full" asChild>
                            <Link href="/admin/organizations">Admin Organizations</Link>
                          </Button>
                        </DialogClose>
                      ) : null}
                      {user.onboardingComplete === false ? (
                        <DialogClose asChild>
                          <Button className="w-full" asChild>
                            <Link href="/onboarding">Complete Setup</Link>
                          </Button>
                        </DialogClose>
                      ) : hasRole(user, 'TALENT') ? (
                        <>
                          <DialogClose asChild>
                            <Button variant="outline" className="w-full" asChild>
                              <Link href="/settings/profile">Profile Settings</Link>
                            </Button>
                          </DialogClose>
                          <DialogClose asChild>
                            <Button variant="outline" className="w-full" asChild>
                              <Link href="/settings/portfolio">Portfolio</Link>
                            </Button>
                          </DialogClose>
                          <DialogClose asChild>
                            <Button variant="outline" className="w-full" asChild>
                              <Link href="/settings/posts">Posts</Link>
                            </Button>
                          </DialogClose>
                          {isAuthorized(user, {
                            roles: ['TALENT'],
                            permissions: ['opportunity:apply'],
                          }) ? (
                            <DialogClose asChild>
                              <Button variant="outline" className="w-full" asChild>
                                <Link href="/applications">Applications</Link>
                              </Button>
                            </DialogClose>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      disabled={isLoggingOut}
                      onClick={() => {
                        setDrawerOpen(false);
                        void logout();
                      }}
                    >
                      {isLoggingOut ? 'Signing out...' : 'Sign Out'}
                    </Button>
                  </>
                ) : (
                  <>
                    <DialogClose asChild>
                      <Button className="w-full" asChild>
                        <Link href="/register">Create Account</Link>
                      </Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button variant="outline" className="w-full" asChild>
                        <Link href="/login">Sign In</Link>
                      </Button>
                    </DialogClose>
                  </>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
