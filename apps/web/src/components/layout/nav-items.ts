import type { PermissionKey, PlatformRole } from '@/lib/rbac';

export interface NavItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: 'compass' | 'grid' | 'trophy' | 'briefcase' | 'layers';
  requiredRoles?: readonly PlatformRole[];
  requiredPermissions?: readonly PermissionKey[];
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  {
    label: 'Discover',
    shortLabel: 'Discover',
    href: '/feed',
    icon: 'compass',
  },
  {
    label: 'Categories',
    shortLabel: 'Categories',
    href: '/#categories',
    icon: 'grid',
  },
  {
    label: 'Talent Arena',
    shortLabel: 'Arena',
    href: '/competitions',
    icon: 'trophy',
  },
  {
    label: 'Opportunities',
    shortLabel: 'Jobs',
    href: '/#opportunities',
    icon: 'briefcase',
  },
] as const;

export const SECONDARY_NAV_ITEMS: readonly NavItem[] = [
  {
    label: 'Design System',
    shortLabel: 'Tokens',
    href: '/design-system',
    icon: 'layers',
  },
] as const;
