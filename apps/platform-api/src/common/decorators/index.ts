import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { TeamRole } from '@prisma/client';
import { AuthContext, PlatformRequest } from '../auth-context';

export const IS_PUBLIC = 'platform:isPublic';
export const ALLOW_PARTIAL = 'platform:allowPartial';
export const REQUIRE_REAUTH = 'platform:requireReauth';
export const ROLES = 'platform:roles';

/** Ruta sin sesión. Todo lo demás se deniega por defecto. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Ruta que también acepta una sesión parcial (contraseña ok, falta el 2FA). */
export const PartialSession = () => SetMetadata(ALLOW_PARTIAL, true);
/** Exige haber re-autenticado con TOTP en los últimos 5 minutos. */
export const RequireReauth = () => SetMetadata(REQUIRE_REAUTH, true);
/** Obligatorio en toda ruta no pública. */
export const Roles = (...roles: TeamRole[]) => SetMetadata(ROLES, roles);

export const Auth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext =>
    ctx.switchToHttp().getRequest<PlatformRequest>().auth,
);
