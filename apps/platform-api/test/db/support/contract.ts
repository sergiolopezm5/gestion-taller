import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose';
import * as request from 'supertest';
import { TEST_KEYRING } from '../../support/signing';
import { nextIp } from './http';
import { dbClient, dbDedicated, sha256 } from './platform';

export const REGISTER = '/v1/register';
export const HEARTBEAT = '/v1/heartbeat';
export const ROTATE = '/v1/rotate-key';

export const newNonce = () =>
  Buffer.from(`nonce-${Math.random()}-${Date.now()}`)
    .toString('base64url')
    .slice(0, 32);

export function post(
  app: INestApplication,
  path: string,
  opts: {
    body?: unknown;
    instanceId?: string;
    key?: string;
    ip?: string;
  } = {},
) {
  const req = request(app.getHttpServer())
    .post(path)
    .set('X-Forwarded-For', opts.ip ?? nextIp());
  if (opts.instanceId) req.set('X-Instance-Id', opts.instanceId);
  if (opts.key) req.set('Authorization', `Bearer ${opts.key}`);
  return req.send((opts.body ?? {}) as object);
}

export const heartbeat = (
  app: INestApplication,
  creds: { instanceId: string; key: string },
  body: Record<string, unknown> = {},
  ip?: string,
) =>
  post(app, HEARTBEAT, {
    ...creds,
    ip,
    body: { contractVersion: 1, nonce: newNonce(), ...body },
  });

/** Dedicada pendiente de registro con un token conocido. */
export async function pendingInstance(
  db: PrismaClient,
  token = `tok-${Math.random()}`,
) {
  const client = await dbClient(db);
  const instance = await dbDedicated(db, client.id, {
    registrationTokenHash: sha256(token),
  });
  return { client, instance, token };
}

/** Dedicada ya registrada: devuelve su id y su clave. */
export async function registeredInstance(
  app: INestApplication,
  db: PrismaClient,
  tenants?: unknown[],
) {
  const { instance, token, client } = await pendingInstance(db);
  const res = await post(app, REGISTER, {
    body: { contractVersion: 1, registrationToken: token, tenants },
  }).expect(200);
  return {
    client,
    instance,
    instanceId: res.body.instanceId as string,
    key: res.body.instanceKey as string,
    adopted: res.body.tenants as { adoptionId: string; ref: string }[],
  };
}

/** Verificador independiente (jose) con el llavero de pruebas: lo que haría la instancia. */
export async function verifyDesiredState(token: string) {
  const keyring = JSON.parse(readFileSync(TEST_KEYRING, 'utf8'));
  const header = decodeProtectedHeader(token);
  const entry = keyring.keys.find((k: { kid: string }) => k.kid === header.kid);
  const key = await importJWK(
    { kty: 'OKP', crv: 'Ed25519', x: entry.publicKey },
    'EdDSA',
  );
  const { payload } = await jwtVerify(token, key, {
    algorithms: ['EdDSA'],
    issuer: 'platform',
  });
  return payload as Record<string, any>;
}
