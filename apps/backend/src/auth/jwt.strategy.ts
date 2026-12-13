import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type JwtPayload = {
  sub: string;
  tenantId: string;
  role: Role;
  /** Versión de sesión del usuario al firmar (T-0046). Los tokens anteriores no la llevan: cuentan como 0. */
  ver?: number;
};

export type AuthenticatedUser = {
  userId: string;
  tenantId: string;
  role: Role;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET'),
    });
  }

  /**
   * SEC-05 (T-0046): el token se revalida contra la BD en cada petición (una consulta por PK,
   * sin caché). Usuario borrado, de otro taller o con la versión de sesión cambiada → 401.
   * El rol y el taller de `request.user` son los de la BD, no los del token.
   */
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (typeof payload?.sub !== 'string' || !payload.sub) {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { tenantId: true, role: true, tokenVersion: true },
    });

    if (!user || user.tenantId !== payload.tenantId) {
      throw new UnauthorizedException();
    }

    if ((payload.ver ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException();
    }

    // Esto se asigna a request.user
    return {
      userId: payload.sub,
      tenantId: user.tenantId,
      role: user.role,
    };
  }
}
