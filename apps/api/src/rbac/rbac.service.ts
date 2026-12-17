import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import type { SessionAuthenticatedUser } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  isPermissionKey,
  isPlatformRole,
  type PermissionKey,
  type PlatformRole,
  ROLE_DEFINITIONS,
  ROLE_PERMISSION_MAP,
} from './rbac.catalog';

export interface AuthorizationContext {
  roles: PlatformRole[];
  permissions: PermissionKey[];
}

export interface RoleChangeParams {
  actor: SessionAuthenticatedUser;
  targetUserId: string;
  roleName: PlatformRole;
  reason?: string;
}

type DbClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  extractAuthorizationFromUserRoles(
    userRoles: ReadonlyArray<{
      role?: {
        name?: unknown;
        rolePermissions?: ReadonlyArray<{
          permission?: { key?: unknown } | null;
        }>;
      } | null;
    }>,
  ): AuthorizationContext {
    const roleSet = new Set<PlatformRole>();
    const permissionSet = new Set<PermissionKey>();

    for (const assignment of userRoles) {
      const roleName = assignment.role?.name;
      if (!isPlatformRole(roleName)) {
        continue;
      }
      roleSet.add(roleName);

      const perms = assignment.role?.rolePermissions ?? [];
      for (const rp of perms) {
        const key = rp.permission?.key;
        if (isPermissionKey(key)) {
          permissionSet.add(key);
        }
      }
    }

    return {
      roles: Array.from(roleSet),
      permissions: Array.from(permissionSet),
    };
  }

  async getUserAuthorizationContext(userId: string): Promise<AuthorizationContext> {
    const assignments = await this.prisma.userRoleAssignment.findMany({
      where: { userId },
      select: {
        role: {
          select: {
            name: true,
            rolePermissions: {
              select: {
                permission: {
                  select: {
                    key: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return this.extractAuthorizationFromUserRoles(assignments);
  }

  async assignDefaultTalentRole(userId: string, db: DbClient = this.prisma): Promise<void> {
    const roleDef = ROLE_DEFINITIONS.find((def) => def.name === UserRole.TALENT);
    const talentRole = await db.role.upsert({
      where: { name: UserRole.TALENT },
      update: {},
      create: {
        name: UserRole.TALENT,
        description:
          roleDef?.description ??
          'Standard creator account able to manage own profile/portfolio, publish content, and enter competitions.',
        isSystem: true,
      },
      select: { id: true },
    });

    // Ensure TALENT permissions are synced even on a freshly initialized database.
    for (const permKey of ROLE_PERMISSION_MAP[UserRole.TALENT]) {
      const perm = await db.permission.upsert({
        where: { key: permKey },
        update: {},
        create: {
          key: permKey,
          description: permKey,
        },
        select: { id: true },
      });

      await db.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: talentRole.id,
            permissionId: perm.id,
          },
        },
        update: {},
        create: {
          roleId: talentRole.id,
          permissionId: perm.id,
        },
      });
    }

    await db.userRoleAssignment.createMany({
      data: [{ userId, roleId: talentRole.id }],
      skipDuplicates: true,
    });
  }

  userHasAnyRole(
    authUser: Pick<SessionAuthenticatedUser, 'roles'>,
    requiredRoles: readonly PlatformRole[],
  ): boolean {
    if (!Array.isArray(authUser.roles) || requiredRoles.length === 0) {
      return false;
    }
    const validUserRoles = authUser.roles.filter(isPlatformRole);
    return requiredRoles.some((required) => validUserRoles.includes(required));
  }

  userHasAllPermissions(
    authUser: Pick<SessionAuthenticatedUser, 'permissions'>,
    requiredPermissions: readonly PermissionKey[],
  ): boolean {
    if (!Array.isArray(authUser.permissions) || requiredPermissions.length === 0) {
      return false;
    }
    const validUserPermissions = new Set(authUser.permissions.filter(isPermissionKey));
    return requiredPermissions.every((required) => validUserPermissions.has(required));
  }

  assertCanManageRoleAssignment(
    actor: Pick<SessionAuthenticatedUser, 'id' | 'roles' | 'permissions'>,
    targetUserId: string,
    roleName: PlatformRole,
  ): void {
    if (!isPlatformRole(roleName)) {
      throw new ForbiddenException('Invalid target role specified.');
    }

    if (actor.id === targetUserId) {
      throw new ForbiddenException('Users cannot modify their own role assignments.');
    }

    if (!this.userHasAllPermissions(actor, ['admin:manage_roles'])) {
      throw new ForbiddenException('Administrator role management permission is required.');
    }

    if (
      roleName === UserRole.SUPER_ADMIN &&
      !this.userHasAllPermissions(actor, ['system:assign_super_admin'])
    ) {
      throw new ForbiddenException(
        'Only SUPER_ADMIN accounts may assign or revoke SUPER_ADMIN privileges.',
      );
    }
  }

  async assignRoleToUser(params: RoleChangeParams): Promise<{ assigned: true }> {
    this.assertCanManageRoleAssignment(params.actor, params.targetUserId, params.roleName);

    return this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findUnique({
        where: { id: params.targetUserId },
        select: { id: true },
      });
      if (!targetUser) {
        throw new NotFoundException('Target user account was not found.');
      }

      const roleRecord = await tx.role.findUnique({
        where: { name: params.roleName },
        select: { id: true },
      });
      if (!roleRecord) {
        throw new NotFoundException('Requested system role is not configured.');
      }

      await tx.userRoleAssignment.createMany({
        data: [
          {
            userId: params.targetUserId,
            roleId: roleRecord.id,
            assignedByUserId: params.actor.id,
          },
        ],
        skipDuplicates: true,
      });

      await tx.roleAuditLog.create({
        data: {
          targetUserId: params.targetUserId,
          actorUserId: params.actor.id,
          action: 'ASSIGN',
          roleName: params.roleName,
          reason: params.reason ?? null,
        },
      });

      return { assigned: true };
    });
  }

  async revokeRoleFromUser(params: RoleChangeParams): Promise<{ revoked: true }> {
    this.assertCanManageRoleAssignment(params.actor, params.targetUserId, params.roleName);

    return this.prisma.$transaction(async (tx) => {
      const roleRecord = await tx.role.findUnique({
        where: { name: params.roleName },
        select: { id: true },
      });
      if (!roleRecord) {
        throw new NotFoundException('Requested system role is not configured.');
      }

      const deleted = await tx.userRoleAssignment.deleteMany({
        where: {
          userId: params.targetUserId,
          roleId: roleRecord.id,
        },
      });

      if (deleted.count > 0) {
        await tx.roleAuditLog.create({
          data: {
            targetUserId: params.targetUserId,
            actorUserId: params.actor.id,
            action: 'REVOKE',
            roleName: params.roleName,
            reason: params.reason ?? null,
          },
        });
      }

      return { revoked: true };
    });
  }
}
