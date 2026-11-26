import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SessionsService } from '../../sessions/sessions.service';
import { PlatformRequest } from '../auth-context';
import { readCookie, SESSION_COOKIE } from '../http/cookie';
import { ALLOW_PARTIAL, IS_PUBLIC } from '../decorators';

/** Guard global: deniega todo salvo @Public(). Las sesiones parciales solo entran en @PartialSession(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    const auth = token ? await this.sessions.authenticate(token) : null;
    if (!auth) throw new UnauthorizedException('Sesión no válida.');

    const allowPartial = this.reflector.getAllAndOverride<boolean>(
      ALLOW_PARTIAL,
      targets,
    );
    if (auth.session.stage === 'PARTIAL' && !allowPartial) {
      throw new UnauthorizedException('Sesión no válida.');
    }
    req.auth = auth;
    return true;
  }
}
