import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TeamRole } from '@prisma/client';
import { PlatformRequest } from '../auth-context';
import { IS_PUBLIC, ROLES } from '../decorators';

/** A diferencia de la app del taller, FALLA si una ruta no pública no declara @Roles(). */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }
    const roles = this.reflector.getAllAndOverride<TeamRole[]>(ROLES, targets);
    if (!roles || roles.length === 0) {
      this.logger.error(
        `Ruta sin @Roles(): ${context.getClass().name}.${context.getHandler().name}`,
      );
      throw new ForbiddenException('Acceso denegado.');
    }
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    if (!req.auth || !roles.includes(req.auth.user.role)) {
      throw new ForbiddenException('No tienes permisos para esta acción.');
    }
    return true;
  }
}
