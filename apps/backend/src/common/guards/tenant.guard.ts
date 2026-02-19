import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as { tenantId?: string } | undefined;

    if (!user?.tenantId) {
      // si hay JWT válido pero no tenantId, algo está mal en auth o token
      throw new UnauthorizedException('Missing tenant context');
    }

    return true;
  }
}
