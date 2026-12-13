import { randomUUID } from 'crypto';
import {
  LOGIN_FAILURE_MEMORY_MS as MEMORY_MS,
  loginLockedUntilFor,
} from '../auth/lib/login-lockout';

type Row = Record<string, any>;

export type FakeUser = {
  id: string;
  tenantId: string;
  role: string;
  tokenVersion: number;
};

/**
 * Prisma en memoria con lo justo para `AuthSessionsService` (T-0064): `authSession` y
 * `user.findUnique`. Cada operación es atómica (se resuelve en un solo paso síncrono) y cede el
 * turno antes de responder, así dos llamadas concurrentes se intercalan como contra Postgres.
 * `$transaction` ejecuta el callback sin deshacer nada: los tests no dependen del rollback.
 */
export function createFakeAuthSessionsPrisma() {
  const sessions = new Map<string, Row>();
  const users = new Map<string, FakeUser>();

  const matches = (row: Row, where: Row): boolean =>
    Object.entries(where).every(([key, cond]) => {
      if (key === 'OR') return (cond as Row[]).some((w) => matches(row, w));
      if (cond === null) return row[key] === null || row[key] === undefined;
      if (cond instanceof Date || typeof cond !== 'object') {
        return row[key] === cond;
      }
      const value = row[key] as Date | null;
      if ('lt' in cond) return value !== null && value < cond.lt;
      return false;
    });

  const find = (where: Row) =>
    [...sessions.values()].filter((row) => matches(row, where));
  const tick = () => Promise.resolve();

  const authSession = {
    create: async ({ data }: { data: Row }) => {
      const row: Row = {
        id: randomUUID(),
        rememberMe: false,
        isApp: false,
        userAgent: null,
        rotatedAt: null,
        replacedById: null,
        graceUsedAt: null,
        revokedAt: null,
        ...data,
      };
      if ([...sessions.values()].some((r) => r.tokenHash === row.tokenHash)) {
        throw new Error('tokenHash duplicado');
      }
      sessions.set(row.id, row);
      await tick();
      return { ...row };
    },
    findUnique: async ({ where }: { where: Row }) => {
      await tick();
      const row = find(where)[0];
      return row ? { ...row } : null;
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hits = find(where);
      hits.forEach((row) => Object.assign(row, data));
      await tick();
      return { count: hits.length };
    },
    deleteMany: async ({ where }: { where: Row }) => {
      const hits = find(where);
      hits.forEach((row) => sessions.delete(row.id));
      await tick();
      return { count: hits.length };
    },
  };

  const throttles = new Map<string, Row>();
  const loginThrottle = {
    findUnique: async ({ where }: { where: { keyHash: string } }) => {
      await tick();
      const row = throttles.get(where.keyHash);
      return row ? { ...row } : null;
    },
    deleteMany: async ({ where }: { where: Row }) => {
      await tick();
      const hits = [...throttles.values()].filter(
        (row) =>
          (where.keyHash === undefined || row.keyHash === where.keyHash) &&
          (where.lastFailedAt?.lt === undefined ||
            row.lastFailedAt < where.lastFailedAt.lt) &&
          (where.OR === undefined ||
            (where.OR as Row[]).some((w) =>
              w.lockedUntil === null
                ? row.lockedUntil === null
                : row.lockedUntil !== null &&
                  row.lockedUntil < w.lockedUntil.lt,
            )),
      );
      hits.forEach((row) => throttles.delete(row.keyHash));
      return { count: hits.length };
    },
  };

  /**
   * Solo entiende `LoginThrottleService.reserveAttempt` (valores: clave, ahora; los umbrales van
   * como SQL literal). Atómico: todo el cuerpo es síncrono, como la sentencia única en Postgres.
   * Aplica las mismas funciones puras que el SQL, y el SQL se prueba contra Postgres a mano.
   */
  const $queryRaw = async (sql: { values: unknown[] }) => {
    const keyHash = sql.values.find((x) => typeof x === 'string') as string;
    const now = sql.values.find((x) => x instanceof Date) as Date;
    await tick();
    const row = throttles.get(keyHash);
    if (!row) {
      throttles.set(keyHash, {
        keyHash,
        failedCount: 1,
        lockedUntil: null,
        lastFailedAt: now,
      });
      return [{ failedCount: 1, lockedUntil: null }];
    }
    if (row.lockedUntil !== null && row.lockedUntil > now) return [];
    const stale = now.getTime() - row.lastFailedAt.getTime() > MEMORY_MS;
    row.failedCount = stale ? 1 : row.failedCount + 1;
    row.lockedUntil = loginLockedUntilFor(row.failedCount, now);
    row.lastFailedAt = now;
    return [{ failedCount: row.failedCount, lockedUntil: row.lockedUntil }];
  };

  const prisma = {
    authSession,
    loginThrottle,
    $queryRaw,
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        await tick();
        const user = users.get(where.id);
        return user ? { ...user } : null;
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };

  return { prisma, sessions, users, throttles };
}
