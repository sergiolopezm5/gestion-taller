import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';
import {
  AuthSessionsService,
  IssueOptions,
  IssuedRefresh,
  RequestContext,
} from './auth-sessions.service';
import { LoginThrottleService } from './login-throttle.service';
import { LoginIpLimiter } from './login-ip-limiter';
import { LoginThrottledException } from './login-throttled.exception';
import { maskEmail } from './lib/login-lockout';

/** Hash de relleno (coste 10, como `register`) para que el login tarde igual exista o no el email (SEC-14). */
const fakeHash = bcrypt.hashSync(randomBytes(16).toString('hex'), 10);

export type AuthResult = {
  access_token: string;
  /** Refresh para la cookie; el controlador no lo incluye en el cuerpo. */
  session: IssuedRefresh;
};

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private tenantsService: TenantsService,
    private jwtService: JwtService,
    private sessions: AuthSessionsService,
    private loginThrottle: LoginThrottleService,
    private loginIpLimiter: LoginIpLimiter,
  ) {}

  private readonly logger = new Logger(AuthService.name);

  async register(
    email: string,
    password: string,
    workshopName: string,
    displayName?: string,
  ) {
    const passwordHash = await bcrypt.hash(password, 10);

    const { user } = await this.tenantsService.createTenantWithOwner({
      workshopName,
      email,
      passwordHash,
      displayName,
    });

    return { id: user.id, email: user.email, displayName: user.displayName };
  }

  /**
   * Orden fijo (T-0042, SEC-02 y SEC-14). Los intentos se RESERVAN antes de comprobar la
   * contraseña (IP en memoria, cuenta en una sentencia atómica): una ráfaga en paralelo no puede
   * esquivar los límites. Luego se compara siempre la contraseña, aunque el email no exista. Si
   * acierta se borra el contador y se devuelve el intento a la IP; si falla, 429 si el contador
   * ya está bloqueado y 401 si no. Ambas respuestas son idénticas exista o no la cuenta.
   */
  async login(
    email: string,
    password: string,
    options: IssueOptions = {},
    ip?: string,
  ): Promise<AuthResult> {
    // Antes de cualquier await: `reserve` es síncrono y atómico en Node.
    const ipWait = this.loginIpLimiter.reserve(ip);
    if (ipWait > 0) {
      if (this.loginIpLimiter.firstBlockNotice(ip, ipWait)) {
        this.logger.warn(
          `Login bloqueado por IP: ${ip ?? 'IP desconocida'}, espera ${ipWait} s`,
        );
      }
      throw new LoginThrottledException(ipWait);
    }
    const attempt = await this.loginThrottle.reserveAttempt(email);
    if (!attempt.allowed) {
      throw new LoginThrottledException(attempt.retryAfterSeconds);
    }

    const user = await this.usersService.findByEmail(email);
    const valid = await bcrypt.compare(password, user?.password ?? fakeHash);
    if (!user || !valid) {
      if (attempt.retryAfterSeconds > 0) {
        this.logger.warn(
          `Login bloqueado: ${maskEmail(email)} desde ${ip ?? 'IP desconocida'}, ` +
            `${attempt.failedCount} fallos, espera ${attempt.retryAfterSeconds} s`,
        );
        throw new LoginThrottledException(attempt.retryAfterSeconds);
      }
      throw new UnauthorizedException();
    }

    await this.loginThrottle.reset(email);
    this.loginIpLimiter.release(ip);
    const session = await this.sessions.issue(user, options);
    return { access_token: this.signAccessToken(user), session };
  }

  /** Cambia el refresh por otro y firma un token de acceso con los datos actuales del usuario. */
  async refresh(raw: string, ctx: RequestContext): Promise<AuthResult> {
    const { user, ...session } = await this.sessions.rotate(raw, ctx);
    return { access_token: this.signAccessToken(user), session };
  }

  private signAccessToken(user: {
    id: string;
    tenantId: string;
    role: Role;
    tokenVersion: number;
  }): string {
    return this.jwtService.sign({
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      ver: user.tokenVersion,
    });
  }
}
