import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformRequest } from '../auth-context';
import { REQUIRE_REAUTH } from '../decorators';
import { assertFreshReauth } from '../reauth';

@Injectable()
export class ReauthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const needed = this.reflector.getAllAndOverride<boolean>(REQUIRE_REAUTH, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!needed) return true;
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    assertFreshReauth(req.auth);
    return true;
  }
}
