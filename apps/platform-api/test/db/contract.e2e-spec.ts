import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { createContractApp, ownerDb, resetData } from './support/app';
import {
  heartbeat,
  HEARTBEAT,
  newNonce,
  pendingInstance,
  post,
  REGISTER,
  registeredInstance,
  ROTATE,
  verifyDesiredState,
} from './support/contract';
import { dbTenant, sha256 } from './support/platform';
import { contractValidator } from '../support/schemas';

const validate = contractValidator();
const matches = (schema: string, body: unknown) =>
  expect({ schema, ...validate(schema, body) }).toMatchObject({
    ok: true,
    errors: [],
  });

describe('contrato /v1 (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;

  beforeAll(async () => {
    db = ownerDb();
    app = await createContractApp();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });
  beforeEach(() => resetData(db));

  it('registro + heartbeat: clave, JWS verificable, nonce devuelto y seq estable', async () => {
    const { instance, token } = await pendingInstance(db);
    const reg = await post(app, REGISTER, {
      body: { contractVersion: 1, registrationToken: token },
    }).expect(200);
    expect(reg.body).toEqual({
      contractVersion: 1,
      instanceId: instance.id,
      instanceKey: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      tenants: [],
    });
    const row = await db.instance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(row.status).toBe('ACTIVE');
    expect(row.registrationTokenHash).toBeNull();
    expect(row.keyHash).toBe(sha256(reg.body.instanceKey));

    const creds = { instanceId: instance.id, key: reg.body.instanceKey };
    const nonce = newNonce();
    const first = await heartbeat(app, creds, {
      nonce,
      appVersion: '0.5.0',
    }).expect(200);
    const state = await verifyDesiredState(first.body.desiredState);
    expect(state).toMatchObject({
      iss: 'platform',
      kid: 'test-only-1',
      instanceId: instance.id,
      nonce,
      seq: 1,
      mode: 'dedicated',
      suspended: false,
      tenants: [],
      update: null,
      registryToken: null,
      rotateKeyPending: false,
    });
    expect(state.exp - state.iat).toBe(30 * 24 * 3600);
    expect(state.license).toBeNull(); // sin licencia: null (T-0006)

    const second = await heartbeat(app, creds).expect(200);
    expect((await verifyDesiredState(second.body.desiredState)).seq).toBe(1);

    await dbTenant(db, instance.id, null, { status: 'PENDING' });
    const third = await heartbeat(app, creds).expect(200);
    const changed = await verifyDesiredState(third.body.desiredState);
    expect(changed.seq).toBe(2);
    expect(changed.tenants).toHaveLength(1);
    expect(changed.tenants[0].owner).toMatchObject({
      email: 'owner@example.com',
    });

    const after = await db.instance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(after.currentVersion).toBe('0.5.0');
    expect(after.lastContactAt).not.toBeNull();
  });

  it('dos registros simultáneos con el mismo token: solo uno gana', async () => {
    const { instance, token } = await pendingInstance(db);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        post(app, REGISTER, { body: { registrationToken: token } }),
      ),
    );
    const codes = results.map((r) => r.status).sort();
    expect(codes).toEqual([200, 401, 401, 401, 401, 401]);
    const losers = results.filter((r) => r.status === 401);
    for (const loser of losers) expect(loser.body).toEqual(losers[0].body);
    const winner = results.find((r) => r.status === 200)!;
    const row = await db.instance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(row.keyHash).toBe(sha256(winner.body.instanceKey));
  });

  it('adopta talleres de forma idempotente y rechaza claves ajenas con el mismo 401', async () => {
    const adoptionId = randomUUID();
    const { instanceId, key, adopted } = await registeredInstance(app, db, [
      { adoptionId, activeUsers: 3 },
    ]);
    expect(adopted).toHaveLength(1);
    const tenant = await db.managedTenant.findFirstOrThrow({
      where: { instanceId },
    });
    expect(tenant).toMatchObject({
      status: 'ADOPTED',
      platformRef: adopted[0].ref,
      adoptionId,
      ownerEmail: null,
    });
    const wrong = await heartbeat(app, {
      instanceId,
      key: 'x'.repeat(43),
    }).expect(401);
    const unknown = await heartbeat(app, {
      instanceId: randomUUID(),
      key,
    }).expect(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('rotate-key sin marca: 403; con marca: clave nueva y la anterior sigue 24 h', async () => {
    const { instanceId, key } = await registeredInstance(app, db);
    await post(app, ROTATE, { instanceId, key }).expect(403);
    await db.instance.update({
      where: { id: instanceId },
      data: { keyRotationPending: true, keyRotationRequestedAt: new Date() },
    });
    const rotated = await post(app, ROTATE, { instanceId, key }).expect(200);
    const next = rotated.body.instanceKey as string;
    expect(next).not.toBe(key);
    await heartbeat(app, { instanceId, key }).expect(200); // anterior vigente
    await heartbeat(app, { instanceId, key: next }).expect(200);
    await post(app, ROTATE, { instanceId, key }).expect(401); // rotar solo con la actual
  });

  it('la app de contrato solo sirve /v1 y no el panel', async () => {
    await post(app, '/auth/login', { body: {} }).expect(404);
    await post(app, HEARTBEAT).expect(401);
  });

  it('errores uniformes: cuerpo > 64 KB (413), JSON roto (400) y validación sin reflejar valores', async () => {
    const { instanceId, key } = await registeredInstance(app, db);
    const big = await post(app, HEARTBEAT, {
      instanceId,
      key,
      body: { nonce: 'a'.repeat(70_000) },
    }).expect(413);
    expect(big.body).toEqual({
      statusCode: 413,
      error: 'PAYLOAD_TOO_LARGE',
      message: 'La petición es demasiado grande.',
    });
    const broken = await post(app, REGISTER)
      .set('Content-Type', 'application/json')
      .send('{"registrationToken": <<<')
      .expect(400);
    expect(broken.body.error).toBe('INVALID_REQUEST');
    const hostile = '<script>alert(1)</script>';
    const invalid = await post(app, HEARTBEAT, {
      instanceId,
      key,
      body: { nonce: hostile },
    }).expect(400);
    expect(JSON.stringify(invalid.body)).not.toContain('script');
    expect(invalid.body).toMatchObject({
      error: 'INVALID_REQUEST',
      fields: ['nonce'],
    });
  });

  it('las respuestas reales casan con los esquemas de contracts/platform/v1', async () => {
    const { token, instance } = await pendingInstance(db);
    const reg = await post(app, REGISTER, {
      body: {
        registrationToken: token,
        tenants: [
          {
            adoptionId: '5f1b9c2e-7a34-4d8e-9b60-1c2d3e4f5a6b',
            activeUsers: 2,
          },
        ],
      },
    }).expect(200);
    matches('register.response', reg.body);
    const creds = { instanceId: instance.id, key: reg.body.instanceKey };
    const request = {
      contractVersion: 1,
      nonce: newNonce(),
      appVersion: '0.5.0',
      tenants: [
        {
          ref: reg.body.tenants[0].ref,
          activeUsers: 2,
          featuresInUse: ['plateLookup'],
        },
      ],
    };
    matches('heartbeat.request', request);
    const hb = await post(app, HEARTBEAT, { ...creds, body: request }).expect(
      200,
    );
    matches('heartbeat.response', hb.body);
    matches('desired-state', await verifyDesiredState(hb.body.desiredState));
    await db.instance.update({
      where: { id: instance.id },
      data: { keyRotationPending: true },
    });
    const rot = await post(app, ROTATE, creds).expect(200);
    matches('rotate-key.response', rot.body);
    for (const res of [
      await post(app, HEARTBEAT, { ...creds, key: 'x'.repeat(43) }).expect(401),
      await post(app, ROTATE, creds).expect(401),
      await post(app, HEARTBEAT, {
        ...creds,
        key: rot.body.instanceKey,
        body: { nonce: '<b>' },
      }).expect(400),
      await post(app, '/v1/nada').expect(404),
    ]) {
      matches('error', res.body);
    }
  });
});
