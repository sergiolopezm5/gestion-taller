import { INestApplication } from '@nestjs/common';
import { PrismaClient, TeamRole } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { reauth, signIn, TestUser } from './fixtures';
import { call } from './http';

export const sha256 = (value: string) =>
  createHash('sha256').update(value, 'utf8').digest('hex');

/** Oráculo independiente del hash del código de activación (mayúsculas, sin guiones). */
export const hashCode = (code: string) =>
  sha256(
    code
      .toUpperCase()
      .replace(/[\s-]/g, '')
      .replace(/[IL]/g, '1')
      .replace(/O/g, '0'),
  );

export interface Team {
  /** OWNER con reauth reciente. */
  owner: TestUser;
  /** OWNER sin reauth. */
  ownerNoReauth: TestUser;
  support: TestUser;
}

export async function team(
  app: INestApplication,
  db: PrismaClient,
): Promise<Team> {
  const owner = await signIn(app, db, { role: 'OWNER' });
  const ownerNoReauth = await signIn(app, db, { role: 'OWNER' });
  const support = await signIn(app, db, { role: 'SUPPORT' as TeamRole });
  await reauth(app, owner);
  return { owner, ownerNoReauth, support };
}

let n = 0;
const uniq = (p: string) => `${p} ${++n}`;

export const dbClient = (
  db: PrismaClient,
  data: Record<string, unknown> = {},
) => db.client.create({ data: { name: uniq('Cliente'), ...data } as any });

export const dbSaas = (db: PrismaClient, data: Record<string, unknown> = {}) =>
  db.instance.create({
    data: {
      name: uniq('SaaS'),
      type: 'SAAS',
      status: 'ACTIVE',
      ...data,
    } as any,
  });

export const dbDedicated = (
  db: PrismaClient,
  clientId: string,
  data: Record<string, unknown> = {},
) =>
  db.instance.create({
    data: {
      name: uniq('Dedicada'),
      type: 'DEDICATED',
      status: 'PENDING_REGISTRATION',
      clientId,
      registrationTokenHash: sha256(randomUUID()),
      registrationTokenExpiresAt: new Date(Date.now() + 72 * 3600_000),
      ...data,
    } as any,
  });

export const dbTenant = (
  db: PrismaClient,
  instanceId: string,
  clientId: string | null,
  data: Record<string, unknown> = {},
) =>
  db.managedTenant.create({
    data: {
      instanceId,
      clientId,
      name: uniq('Taller'),
      platformRef: randomUUID(),
      ownerEmail: 'owner@example.com',
      status: 'PENDING',
      activationCodeHash: sha256(randomUUID()),
      activationCodeExpiresAt: new Date(Date.now() + 7 * 86400_000),
      ...data,
    } as any,
  });

/** Claves de un JSON (a cualquier profundidad). */
export function allKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      allKeys(v, out);
    }
  }
  return out;
}

export const hashKeys = (body: unknown) =>
  allKeys(body).filter((k) => /hash/i.test(k));

export const api = (app: INestApplication) => ({
  get: (path: string, u: TestUser, query?: Record<string, string | number>) =>
    call(app, 'get', path, { cookie: u.cookie, query }),
  post: (path: string, u: TestUser, body: unknown = {}) =>
    call(app, 'post', path, { cookie: u.cookie, body }),
  patch: (path: string, u: TestUser, body: unknown = {}) =>
    call(app, 'patch', path, { cookie: u.cookie, body }),
});

export const validDedicated = (
  clientId: string,
  extra: Record<string, unknown> = {},
) => ({
  name: 'Taller Norte',
  clientId,
  ...extra,
});
