import { UserRole } from '@prisma/client';

export type PlatformRole = UserRole;

export const PLATFORM_ROLES = [
  UserRole.TALENT,
  UserRole.RECRUITER,
  UserRole.JUDGE,
  UserRole.MODERATOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
] as const;

export const PRIVILEGED_ROLES: readonly PlatformRole[] = [
  UserRole.RECRUITER,
  UserRole.JUDGE,
  UserRole.MODERATOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
] as const;

export const PERMISSION_KEYS = [
  'profile:read_self',
  'profile:manage_self',
  'portfolio:manage_self',
  'achievement:manage_self',
  'achievement:verify',
  'badge:issue',
  'content:publish_self',
  'content:engage',
  'competition:participate',
  'competition:manage',
  'competition:manage_all',
  'competition:disqualify',
  'talent:discover',
  'recruiter:manage_org',
  'organization:verify',
  'opportunity:manage_self',
  'opportunity:apply',
  'competition:view_assigned',
  'competition:score_assigned',
  'moderation:review_reports',
  'moderation:moderate_content',
  'admin:access',
  'admin:manage_roles',
  'admin:manage_settings',
  'system:super_admin',
  'system:assign_super_admin',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface RoleDefinition {
  name: PlatformRole;
  description: string;
  isSystem: boolean;
}

export interface PermissionDefinition {
  key: PermissionKey;
  description: string;
}

export const ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    name: UserRole.TALENT,
    description:
      'Standard creator account able to manage own profile/portfolio, publish content, and enter competitions.',
    isSystem: true,
  },
  {
    name: UserRole.RECRUITER,
    description:
      'Organization and recruiter account able to discover talent and manage recruiting opportunities.',
    isSystem: true,
  },
  {
    name: UserRole.JUDGE,
    description: 'Competition judge able to view and evaluate assigned Talent Arena submissions.',
    isSystem: true,
  },
  {
    name: UserRole.MODERATOR,
    description:
      'Safety moderator able to review reports and moderate content without unrestricted admin privileges.',
    isSystem: true,
  },
  {
    name: UserRole.ADMIN,
    description:
      'Platform administrator able to manage approved settings and standard role assignments.',
    isSystem: true,
  },
  {
    name: UserRole.SUPER_ADMIN,
    description:
      'Reserved system-level administration role with super-admin governance and role-escalation authority.',
    isSystem: true,
  },
] as const;

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  {
    key: 'profile:read_self',
    description: 'Read own authenticated account and authorization state',
  },
  { key: 'profile:manage_self', description: 'Edit own account profile details' },
  { key: 'portfolio:manage_self', description: 'Create and manage own talent portfolio items' },
  {
    key: 'achievement:manage_self',
    description: 'Create and manage own achievements and verification submissions',
  },
  {
    key: 'achievement:verify',
    description: 'Verify or reject creator achievements submitted for review',
  },
  {
    key: 'badge:issue',
    description: 'Issue or revoke official platform recognition badges',
  },
  { key: 'content:publish_self', description: 'Publish and manage own creative posts' },
  { key: 'content:engage', description: 'Like and bookmark eligible public creator posts' },
  { key: 'competition:participate', description: 'Register and submit entries to competitions' },
  {
    key: 'competition:manage',
    description: 'Create, edit, publish, and cancel own Talent Arena competitions',
  },
  {
    key: 'competition:manage_all',
    description: 'Manage, publish, and cancel any administrator Talent Arena competition',
  },
  {
    key: 'competition:disqualify',
    description: 'Disqualify competition registrations or submissions',
  },
  { key: 'talent:discover', description: 'Access recruiter talent discovery workflows' },
  { key: 'recruiter:manage_org', description: 'Manage organization and recruiter profile' },
  {
    key: 'organization:verify',
    description: 'Review and approve or reject organization verification requests',
  },
  { key: 'opportunity:manage_self', description: 'Create and manage own opportunity listings' },
  {
    key: 'opportunity:apply',
    description: 'Apply to open opportunities and view own applications',
  },
  { key: 'competition:view_assigned', description: 'View assigned competition submissions' },
  { key: 'competition:score_assigned', description: 'Evaluate assigned competition submissions' },
  { key: 'moderation:review_reports', description: 'Review user and content moderation reports' },
  { key: 'moderation:moderate_content', description: 'Take moderation actions on reported items' },
  { key: 'admin:access', description: 'Access authorized administrative routes' },
  { key: 'admin:manage_roles', description: 'Assign or revoke non-super-admin platform roles' },
  { key: 'admin:manage_settings', description: 'Manage platform configuration settings' },
  { key: 'system:super_admin', description: 'Access reserved super-admin system endpoints' },
  { key: 'system:assign_super_admin', description: 'Assign or revoke the SUPER_ADMIN role' },
] as const;

export const ROLE_PERMISSION_MAP: Record<PlatformRole, readonly PermissionKey[]> = {
  [UserRole.TALENT]: [
    'profile:read_self',
    'profile:manage_self',
    'portfolio:manage_self',
    'achievement:manage_self',
    'content:publish_self',
    'content:engage',
    'competition:participate',
    'opportunity:apply',
  ],
  [UserRole.RECRUITER]: [
    'profile:read_self',
    'profile:manage_self',
    'content:engage',
    'talent:discover',
    'recruiter:manage_org',
    'opportunity:manage_self',
  ],
  [UserRole.JUDGE]: [
    'profile:read_self',
    'content:engage',
    'competition:view_assigned',
    'competition:score_assigned',
  ],
  [UserRole.MODERATOR]: [
    'profile:read_self',
    'content:engage',
    'achievement:verify',
    'moderation:review_reports',
    'moderation:moderate_content',
  ],
  [UserRole.ADMIN]: [
    'profile:read_self',
    'content:engage',
    'talent:discover',
    'achievement:verify',
    'badge:issue',
    'moderation:review_reports',
    'moderation:moderate_content',
    'admin:access',
    'admin:manage_roles',
    'admin:manage_settings',
    'competition:manage',
    'competition:disqualify',
  ],
  [UserRole.SUPER_ADMIN]: [...PERMISSION_KEYS],
};

const VALID_ROLE_SET = new Set<string>(PLATFORM_ROLES);
const VALID_PERMISSION_SET = new Set<string>(PERMISSION_KEYS);

export function isPlatformRole(value: unknown): value is PlatformRole {
  return typeof value === 'string' && VALID_ROLE_SET.has(value);
}

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === 'string' && VALID_PERMISSION_SET.has(value);
}

export function resolvePermissionsForRoles(roles: readonly PlatformRole[]): PermissionKey[] {
  const collected = new Set<PermissionKey>();
  for (const role of roles) {
    if (!isPlatformRole(role)) {
      continue;
    }
    for (const permission of ROLE_PERMISSION_MAP[role]) {
      collected.add(permission);
    }
  }
  return Array.from(collected);
}
