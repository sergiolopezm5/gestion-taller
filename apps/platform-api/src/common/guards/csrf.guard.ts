import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PlatformRequest } from '../auth-context';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Defensa CSRF extra a SameSite=Strict: los métodos que escriben exigen la cabecera. */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (req.headers['x-platform-request'] !== '1') {
      throw new ForbiddenException('Petición no permitida.');
    }
    return true;
  }
}
