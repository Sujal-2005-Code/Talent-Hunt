import Link from 'next/link';
import { Briefcase, Compass, Grid2x2, Layers, Trophy } from 'lucide-react';
import { PRIMARY_NAV_ITEMS, type NavItem } from '@/components/layout/nav-items';

const ICON_MAP: Record<NavItem['icon'], React.ComponentType<{ className?: string }>> = {
  compass: Compass,
  grid: Grid2x2,
  trophy: Trophy,
  briefcase: Briefcase,
  layers: Layers,
};

export function MobileNav() {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-sm md:hidden"
    >
      <ul className="grid grid-cols-4">
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = ICON_MAP[item.icon];
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex min-h-14 flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
