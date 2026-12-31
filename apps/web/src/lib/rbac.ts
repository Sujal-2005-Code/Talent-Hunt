export const PLATFORM_ROLES = [
  'TALENT',
  'RECRUITER',
  'JUDGE',
  'MODERATOR',
  'ADMIN',
  'SUPER_ADMIN',
] as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const PERMISSION_KEYS = [
  'profile:read_self',
  'profile:manage_self',
  'portfolio:manage_self',
  'content:publish_self',
  'content:engage',
  'competition:participate',
  'competition:manage',
  'competition:manage_all',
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

export interface AuthorizableUser {
  role?: string;
  roles?: readonly string[];
  permissions?: readonly string[];
}

export interface AuthorizationRequirement {
  roles?: readonly PlatformRole[];
  permissions?: readonly PermissionKey[];
}

export interface RoleAwareNavItem<T extends string = string> {
  label: string;
  href: T;
  requiredRoles?: readonly PlatformRole[];
  requiredPermissions?: readonly PermissionKey[];
}

const VALID_ROLE_SET = new Set<string>(PLATFORM_ROLES);
const VALID_PERMISSION_SET = new Set<string>(PERMISSION_KEYS);

export function isPlatformRole(value: unknown): value is PlatformRole {
  return typeof value === 'string' && VALID_ROLE_SET.has(value);
}

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === 'string' && VALID_PERMISSION_SET.has(value);
}

export function getUserRoles(user: AuthorizableUser | null | undefined): PlatformRole[] {
  if (!user) {
    return [];
  }

  if (Array.isArray(user.roles)) {
    return Array.from(new Set(user.roles.filter(isPlatformRole)));
  }

  return isPlatformRole(user.role) ? [user.role] : [];
}

export function getUserPermissions(user: AuthorizableUser | null | undefined): PermissionKey[] {
  if (!user || !Array.isArray(user.permissions)) {
    return [];
  }

  return Array.from(new Set(user.permissions.filter(isPermissionKey)));
}

export function hasRole(user: AuthorizableUser | null | undefined, role: PlatformRole): boolean {
  if (!isPlatformRole(role)) {
    return false;
  }
  return getUserRoles(user).includes(role);
}

export function hasAnyRole(
  user: AuthorizableUser | null | undefined,
  requiredRoles: readonly PlatformRole[],
): boolean {
  if (requiredRoles.length === 0) {
    return false;
  }
  const userRoles = getUserRoles(user);
  return requiredRoles.some((role) => userRoles.includes(role));
}

export function hasPermission(
  user: AuthorizableUser | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!isPermissionKey(permission)) {
    return false;
  }
  return getUserPermissions(user).includes(permission);
}

export function hasAllPermissions(
  user: AuthorizableUser | null | undefined,
  requiredPermissions: readonly PermissionKey[],
): boolean {
  if (requiredPermissions.length === 0) {
    return false;
  }
  const userPermissions = getUserPermissions(user);
  return requiredPermissions.every((permission) => userPermissions.includes(permission));
}

/**
 * UI-level authorization check backed by trusted `/api/auth/me` roles & permissions.
 * Note: Frontend checks only control rendering; backend NestJS guards remain authoritative.
 */
export function isAuthorized(
  user: AuthorizableUser | null | undefined,
  requirement: AuthorizationRequirement,
): boolean {
  if (!user) {
    return false;
  }

  const requiredRoles = requirement.roles ?? [];
  const requiredPermissions = requirement.permissions ?? [];

  if (requiredRoles.length === 0 && requiredPermissions.length === 0) {
    return false;
  }

  if (requiredRoles.length > 0 && !hasAnyRole(user, requiredRoles)) {
    return false;
  }

  if (requiredPermissions.length > 0 && !hasAllPermissions(user, requiredPermissions)) {
    return false;
  }

  return true;
}

export function filterAuthorizedNavigation<T extends RoleAwareNavItem>(
  items: readonly T[],
  user: AuthorizableUser | null | undefined,
): T[] {
  return items.filter((item) => {
    const roles = item.requiredRoles ?? [];
    const permissions = item.requiredPermissions ?? [];
    if (roles.length === 0 && permissions.length === 0) {
      return true;
    }
    return isAuthorized(user, { roles, permissions });
  });
}
