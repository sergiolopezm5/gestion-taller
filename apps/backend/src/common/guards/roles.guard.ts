import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';

export const IMPLIED_ROLES: Record<Role, Role[]> = {
  SUPERADMIN: ['SUPERADMIN', 'ADMIN'],
  ADMIN: ['ADMIN'],
  RECEPTIONIST: ['RECEPTIONIST'],
  ADMINISTRATION: ['ADMINISTRATION'],
  MECHANIC: ['MECHANIC'],
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);

    if (!roles || roles.length === 0) return true;

    const request = ctx.switchToHttp().getRequest();
    const user = request.user as { role?: Role };

    return (
      !!user?.role &&
      roles.some((role) => IMPLIED_ROLES[user.role!].includes(role))
    );
  }
}
