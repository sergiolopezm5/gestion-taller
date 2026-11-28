import { ForbiddenException } from '@nestjs/common';
import { AuthContext, REAUTH_WINDOW_MS } from './auth-context';

/**
 * Exige que la sesión haya confirmado el TOTP hace menos de 5 minutos. Lo usa `ReauthGuard`
 * (rutas con `@RequireReauth()`) y los servicios cuya exigencia depende de los datos del
 * cuerpo (p. ej. elegir un plan que no es el predeterminado).
 */
export function assertFreshReauth(
  actor: Pick<AuthContext, 'session'> | undefined,
  now = Date.now(),
): void {
  const reauthAt = actor?.session.reauthAt;
  if (!reauthAt || now - reauthAt.getTime() > REAUTH_WINDOW_MS) {
    throw new ForbiddenException({
      statusCode: 403,
      code: 'REAUTH_REQUIRED',
      message: 'Confirma tu identidad con un código TOTP para continuar.',
    });
  }
}
