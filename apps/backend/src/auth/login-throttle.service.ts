import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import {
  LOGIN_FAILURE_MEMORY_MS,
  LOGIN_LOCKOUT_BASE_MS,
  LOGIN_LOCKOUT_MAX_MS,
  LOGIN_LOCKOUT_THRESHOLD,
  loginLockoutDelayMs,
  loginRetryAfterSeconds,
} from './lib/login-lockout';

export type Reservation = {
  /** `false`: la cuenta ya estaba bloqueada y este intento no se ha reservado. */
  allowed: boolean;
  failedCount: number;
  /** Espera vigente: la de la cuenta bloqueada o la que fija este mismo intento (0 si ninguna). */
  retryAfterSeconds: number;
};

// Solo constantes numéricas del módulo (nunca datos de la petición); `Number()` por si algún día no lo son.
const T = Number(LOGIN_LOCKOUT_THRESHOLD);
const MEMORY_MS = Number(LOGIN_FAILURE_MEMORY_MS);
const BASE_MS = Number(LOGIN_LOCKOUT_BASE_MS);
const MAX_MS = Number(LOGIN_LOCKOUT_MAX_MS);
/** Contador nuevo: 1 si el último fallo caducó (24 h), si no el actual + 1. */
const NEW_COUNT = `(CASE WHEN "LoginThrottle"."lastFailedAt" < EXCLUDED."lastFailedAt" - interval '${MEMORY_MS} milliseconds' THEN 1 ELSE "LoginThrottle"."failedCount" + 1 END)`;
/** Mismo cálculo que `loginLockoutDelayMs` (constantes compartidas; probado contra Postgres en T-0042). */
const NEW_LOCK = `CASE WHEN ${NEW_COUNT} >= ${T} THEN EXCLUDED."lastFailedAt" + LEAST(${BASE_MS} * power(2, LEAST(${NEW_COUNT} - ${T}, 20)), ${MAX_MS}) * interval '1 millisecond' ELSE NULL END`;

/**
 * Contador de fallos de login por cuenta (T-0042, SEC-02), en BD para que sobreviva a reinicios y
 * valga con varias réplicas. Las consultas a `LoginThrottle` van SIN `tenantId` a propósito: el login
 * es previo a conocer el taller y el contador también debe cubrir emails que no existen. La clave es
 * el HMAC del email normalizado, así que no se guardan emails en claro y no hay nada que cruzar entre
 * talleres.
 */
@Injectable()
export class LoginThrottleService {
  /** Reloj; los tests lo sustituyen. */
  now: () => Date = () => new Date();

  private key?: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Reserva un intento ANTES de comprobar la contraseña, en una sola sentencia atómica: una ráfaga
   * en paralelo no puede esquivar el contador. Si la cuenta está bloqueada no devuelve fila (no se
   * suma nada); si no, suma 1 y, desde el 10.º, fija ya el bloqueo para que las siguientes lo vean.
   */
  async reserveAttempt(email: string): Promise<Reservation> {
    const keyHash = this.keyHash(email);
    const now = this.now();
    const rows = await this.prisma.$queryRaw<
      { failedCount: number; lockedUntil: Date | null }[]
    >(Prisma.sql`
      INSERT INTO "LoginThrottle" ("keyHash", "failedCount", "lastFailedAt", "lockedUntil")
      VALUES (${keyHash}, 1, ${now}, NULL)
      ON CONFLICT ("keyHash") DO UPDATE SET
        "failedCount" = ${Prisma.raw(NEW_COUNT)},
        "lockedUntil" = ${Prisma.raw(NEW_LOCK)},
        "lastFailedAt" = EXCLUDED."lastFailedAt"
      WHERE "LoginThrottle"."lockedUntil" IS NULL
        OR "LoginThrottle"."lockedUntil" <= EXCLUDED."lastFailedAt"
      RETURNING "failedCount", "lockedUntil"`);
    if (rows.length > 0) {
      return {
        allowed: true,
        failedCount: Number(rows[0].failedCount),
        // Se calcula en JS con el contador, no leyendo `lockedUntil`: así no depende de la zona
        // horaria de la sesión de Postgres (columna sin zona). Coincide con el SQL.
        retryAfterSeconds: Math.ceil(
          loginLockoutDelayMs(Number(rows[0].failedCount)) / 1000,
        ),
      };
    }
    const row = await this.prisma.loginThrottle.findUnique({
      where: { keyHash },
    });
    return {
      allowed: false,
      failedCount: row?.failedCount ?? 0,
      retryAfterSeconds: Math.max(
        1,
        loginRetryAfterSeconds(row?.lockedUntil ?? null, now),
      ),
    };
  }

  /** Login correcto: se olvida el contador. */
  async reset(email: string): Promise<void> {
    await this.prisma.loginThrottle.deleteMany({
      where: { keyHash: this.keyHash(email) },
    });
  }

  /** Borra las filas con el último fallo de hace más de 24 h y sin bloqueo vigente. */
  async deleteStale(): Promise<number> {
    const now = this.now();
    const { count } = await this.prisma.loginThrottle.deleteMany({
      where: {
        lastFailedAt: { lt: new Date(now.getTime() - LOGIN_FAILURE_MEMORY_MS) },
        OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
      },
    });
    return count;
  }

  private keyHash(email: string): string {
    return createHmac('sha256', this.hmacKey())
      .update(email.trim().toLowerCase())
      .digest('hex');
  }

  /** Clave derivada de JWT_SECRET, distinta de la que firma los tokens. */
  private hmacKey(): Buffer {
    if (!this.key) {
      const secret = this.config.get<string>('JWT_SECRET');
      if (!secret) throw new Error('Falta JWT_SECRET para el límite de login');
      this.key = createHmac('sha256', secret)
        .update('login-throttle-v1')
        .digest();
    }
    return this.key;
  }
}
