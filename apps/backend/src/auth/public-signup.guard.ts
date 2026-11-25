import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';

/**
 * El autorregistro solo existe en desarrollo (ALLOW_PUBLIC_SIGNUP=true).
 * Apagado responde 404 sin mensaje, como si la ruta no existiera.
 */
@Injectable()
export class PublicSignupGuard implements CanActivate {
  canActivate(): boolean {
    if (process.env.ALLOW_PUBLIC_SIGNUP !== 'true') {
      throw new NotFoundException();
    }
    return true;
  }
}
