import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey, PlatformRole } from './rbac.catalog';
import { type AuthenticatedRequest, PERMISSIONS_KEY, ROLES_KEY } from './rbac.decorators';
import { RbacService } from './rbac.service';

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbacService: RbacService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authUser = request.authUser;

    if (!authUser) {
      throw new UnauthorizedException('Authentication required.');
    }

    const requiredRoles =
      this.reflector.getAllAndOverride<PlatformRole[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const requiredPermissions =
      this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    // Fail closed: routes protected by RbacGuard must declare explicit role or permission policies.
    if (requiredRoles.length === 0 && requiredPermissions.length === 0) {
      throw new ForbiddenException('Access denied: no authorization policy configured.');
    }

    if (requiredRoles.length > 0 && !this.rbacService.userHasAnyRole(authUser, requiredRoles)) {
      throw new ForbiddenException('You do not have the required role to access this resource.');
    }

    if (
      requiredPermissions.length > 0 &&
      !this.rbacService.userHasAllPermissions(authUser, requiredPermissions)
    ) {
      throw new ForbiddenException(
        'You do not have the required permissions to access this resource.',
      );
    }

    return true;
  }
}
