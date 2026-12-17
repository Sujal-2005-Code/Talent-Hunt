import Link from 'next/link';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '@/components/layout/nav-items';

export function Footer() {
  return (
    <footer className="border-t border-border bg-card text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3 sm:col-span-2 lg:col-span-2">
            <div className="inline-flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-xs font-semibold text-primary-foreground"
              >
                TH
              </span>
              <span className="text-sm font-semibold tracking-tight text-foreground">
                Talent Hunt
              </span>
            </div>
            <p className="th-body-sm max-w-md">
              Discover. Showcase. Get Recognized. A monochrome showcase built so authentic,
              natural-colour creative work stands at the centre.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="th-overline">Platform</h2>
            <ul className="space-y-2">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="th-body-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="th-overline">System</h2>
            <ul className="space-y-2">
              <li>
                <Link
                  href="/"
                  className="th-body-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="th-body-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Sign In
                </Link>
              </li>
              <li>
                <Link
                  href="/register"
                  className="th-body-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Create Account
                </Link>
              </li>
              {SECONDARY_NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="th-body-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-2 border-t border-border pt-6 sm:flex-row sm:items-center">
          <p className="th-caption">Talent Hunt Platform · Monochrome UI Foundation</p>
          <p className="th-caption">Black &amp; white interface · Natural-colour talent media</p>
        </div>
      </div>
    </footer>
  );
}
