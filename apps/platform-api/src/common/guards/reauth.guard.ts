import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformRequest, REAUTH_WINDOW_MS } from '../auth-context';
import { REQUIRE_REAUTH } from '../decorators';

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
    const reauthAt = req.auth?.session.reauthAt;
    if (!reauthAt || Date.now() - reauthAt.getTime() > REAUTH_WINDOW_MS) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'REAUTH_REQUIRED',
        message: 'Confirma tu identidad con un código TOTP para continuar.',
      });
    }
    return true;
  }
}
