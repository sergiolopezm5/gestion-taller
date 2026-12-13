import { randomUUID } from 'crypto';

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

  const prisma = {
    authSession,
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        await tick();
        const user = users.get(where.id);
        return user ? { ...user } : null;
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };

  return { prisma, sessions, users };
}
