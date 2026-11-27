import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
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
import {
  dbClient,
  dbDedicated,
  dbSaas,
  dbTenant,
  sha256,
} from './support/platform';

const SAME_IP = '203.0.113.50';
const newKey = () => randomBytes(32).toString('base64url');

describe('contrato /v1: casos de borde del registro y del latido (Postgres real)', () => {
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

  describe('registro: todos los fallos del token dan el mismo 401', () => {
    it('reutilizado, caducado, de instancia borrada e inexistente', async () => {
      const used = await pendingInstance(db);
      await post(app, REGISTER, {
        body: { registrationToken: used.token },
      }).expect(200);
      const reused = await post(app, REGISTER, {
        body: { registrationToken: used.token },
      }).expect(401);

      const client = await dbClient(db);
      const expired = await dbDedicated(db, client.id, {
        registrationTokenHash: sha256('tok-caducado'),
        registrationTokenExpiresAt: new Date(Date.now() - 1000),
      });
      const deleted = await dbDedicated(db, client.id, {
        registrationTokenHash: sha256('tok-borrada'),
        status: 'DELETED',
      });
      const bodies = [reused.body];
      for (const token of ['tok-caducado', 'tok-borrada', 'tok-no-existe']) {
        const res = await post(app, REGISTER, {
          body: { registrationToken: token },
        }).expect(401);
        bodies.push(res.body);
      }
      for (const body of bodies) expect(body).toEqual(bodies[0]);
      for (const id of [expired.id, deleted.id]) {
        const row = await db.instance.findUniqueOrThrow({ where: { id } });
        expect(row.keyHash).toBeNull();
      }
    });

    it('la carrera de registros deja una sola clave válida', async () => {
      const { instance, token } = await pendingInstance(db);
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          post(app, REGISTER, { body: { registrationToken: token } }),
        ),
      );
      const winner = results.find((r) => r.status === 200)!;
      await heartbeat(app, {
        instanceId: instance.id,
        key: winner.body.instanceKey,
      }).expect(200);
      expect(
        await db.auditEvent.count({ where: { action: 'instance.registered' } }),
      ).toBe(1);
    });

    it('re-registro tras revocar: la adopción es idempotente (mismo ref, sin duplicar)', async () => {
      const adoptionId = randomUUID();
      const first = await registeredInstance(app, db, [{ adoptionId }]);
      const token = 'tok-segundo';
      await db.instance.update({
        where: { id: first.instanceId },
        data: {
          keyHash: null,
          registrationTokenHash: sha256(token),
          registrationTokenExpiresAt: new Date(Date.now() + 3600_000),
        },
      });
      const again = await post(app, REGISTER, {
        body: {
          registrationToken: token,
          tenants: [{ adoptionId }, { adoptionId }],
        },
      }).expect(200);
      expect(again.body.tenants).toEqual(first.adopted);
      expect(
        await db.managedTenant.count({
          where: { instanceId: first.instanceId },
        }),
      ).toBe(1);
    });

    it('adopción: 500 talleres entran, 501 dan 400 y no consumen el token', async () => {
      const mk = (n: number) =>
        Array.from({ length: n }, () => ({ adoptionId: randomUUID() }));
      const over = await pendingInstance(db);
      await post(app, REGISTER, {
        body: { registrationToken: over.token, tenants: mk(501) },
      }).expect(400);
      const row = await db.instance.findUniqueOrThrow({
        where: { id: over.instance.id },
      });
      expect(row.registrationTokenHash).not.toBeNull();
      const ok = await pendingInstance(db);
      const res = await post(app, REGISTER, {
        body: { registrationToken: ok.token, tenants: mk(500) },
      }).expect(200);
      expect(res.body.tenants).toHaveLength(500);
    });
  });

  describe('autenticación del latido', () => {
    it('clave errónea, de otra instancia, anterior caducada, DELETED e id inexistente: mismo 401', async () => {
      const a = await registeredInstance(app, db);
      const b = await registeredInstance(app, db);
      const wrong = await heartbeat(app, {
        instanceId: a.instanceId,
        key: newKey(),
      }).expect(401);
      const otherInstance = await heartbeat(app, {
        instanceId: a.instanceId,
        key: b.key,
      }).expect(401);

      const previous = newKey();
      await db.instance.update({
        where: { id: a.instanceId },
        data: {
          previousKeyHash: sha256(previous),
          previousKeyExpiresAt: new Date(Date.now() + 3600_000),
        },
      });
      await heartbeat(app, { instanceId: a.instanceId, key: previous }).expect(
        200,
      );
      await db.instance.update({
        where: { id: a.instanceId },
        data: { previousKeyExpiresAt: new Date(Date.now() - 1000) },
      });
      const expired = await heartbeat(app, {
        instanceId: a.instanceId,
        key: previous,
      }).expect(401);

      await db.instance.update({
        where: { id: b.instanceId },
        data: { status: 'DELETED' },
      });
      const deleted = await heartbeat(app, {
        instanceId: b.instanceId,
        key: b.key,
      }).expect(401);
      const missing = await heartbeat(app, {
        instanceId: randomUUID(),
        key: a.key,
      }).expect(401);
      for (const res of [otherInstance, expired, deleted, missing]) {
        expect(res.body).toEqual(wrong.body);
      }
      // sin cabeceras o con forma inválida también
      const bare = await post(app, HEARTBEAT, { body: {} }).expect(401);
      expect(bare.body).toEqual(wrong.body);
    });

    it('una instancia SUSPENDED sigue respondiendo con suspended: true', async () => {
      const reg = await registeredInstance(app, db);
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { status: 'SUSPENDED' },
      });
      const res = await heartbeat(app, {
        instanceId: reg.instanceId,
        key: reg.key,
      }).expect(200);
      expect((await verifyDesiredState(res.body.desiredState)).suspended).toBe(
        true,
      );
    });
  });

  describe('seq y concurrencia', () => {
    it('latidos simultáneos no duplican ni saltan seq', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      await heartbeat(app, creds).expect(200);
      await dbTenant(db, reg.instanceId, reg.client.id);
      const results = await Promise.all(
        Array.from({ length: 8 }, () => heartbeat(app, creds)),
      );
      const seqs = await Promise.all(
        results.map(async (r) => {
          expect(r.status).toBe(200);
          return (await verifyDesiredState(r.body.desiredState)).seq;
        }),
      );
      expect(new Set(seqs)).toEqual(new Set([2]));
      const row = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect(row.desiredSeq).toBe(2);
    });

    it('el nonce de cada respuesta es el de su petición', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      const [n1, n2] = [newNonce(), newNonce()];
      const [r1, r2] = await Promise.all([
        heartbeat(app, creds, { nonce: n1 }),
        heartbeat(app, creds, { nonce: n2 }),
      ]);
      expect((await verifyDesiredState(r1.body.desiredState)).nonce).toBe(n1);
      expect((await verifyDesiredState(r2.body.desiredState)).nonce).toBe(n2);
    });
  });

  describe('talleres y dueño', () => {
    it('owner solo en PENDING sin activar; ownerActivated borra los hashes', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      const pending = await dbTenant(db, reg.instanceId, reg.client.id);
      const active = await dbTenant(db, reg.instanceId, reg.client.id, {
        status: 'ACTIVE',
      });
      let state = await verifyDesiredState(
        (await heartbeat(app, creds).expect(200)).body.desiredState,
      );
      const byRef = (ref: string) =>
        state.tenants.find((t: { ref: string }) => t.ref === ref);
      expect(byRef(pending.platformRef).owner).toMatchObject({
        email: 'owner@example.com',
      });
      expect(byRef(active.platformRef).owner).toBeNull();

      const res = await heartbeat(app, creds, {
        tenants: [{ ref: pending.platformRef, ownerActivated: true }],
      }).expect(200);
      state = await verifyDesiredState(res.body.desiredState);
      expect(byRef(pending.platformRef)).toMatchObject({
        status: 'ACTIVE',
        owner: null,
      });
      const row = await db.managedTenant.findUniqueOrThrow({
        where: { id: pending.id },
      });
      expect(row).toMatchObject({
        ownerActivated: true,
        activationCodeHash: null,
        activationCodeExpiresAt: null,
        status: 'ACTIVE',
      });
    });

    it('referencia de otra instancia: no se toca ese taller y se alerta una sola vez', async () => {
      const a = await registeredInstance(app, db);
      const b = await registeredInstance(app, db);
      const mine = await dbTenant(db, a.instanceId, a.client.id, {
        status: 'ACTIVE',
      });
      const foreign = await dbTenant(db, b.instanceId, b.client.id, {
        status: 'ACTIVE',
      });
      for (let i = 0; i < 3; i++) {
        await heartbeat(
          app,
          { instanceId: a.instanceId, key: a.key },
          {
            tenants: [
              { ref: mine.platformRef, activeUsers: 4 },
              { ref: foreign.platformRef, activeUsers: 99 },
              { ref: randomUUID(), activeUsers: 1 },
            ],
          },
        ).expect(200);
      }
      const after = await db.managedTenant.findUniqueOrThrow({
        where: { id: foreign.id },
      });
      expect(after.reportedActiveUsers).toBeNull();
      expect(after.reportedAt).toBeNull();
      const own = await db.managedTenant.findUniqueOrThrow({
        where: { id: mine.id },
      });
      expect(own.reportedActiveUsers).toBe(4);
      const alerts = await db.instanceAlert.findMany({
        where: { type: 'UNKNOWN_TENANT_REF' },
      });
      expect(alerts.map((x) => x.instanceId)).toEqual([a.instanceId]);
    });
  });

  describe('alertas', () => {
    const open = (instanceId: string, type: string) =>
      db.instanceAlert.count({
        where: { instanceId, type: type as any, resolvedAt: null },
      });
    const raised = (instanceId: string) =>
      db.auditEvent.count({
        where: { action: 'instance.alert_raised', entityId: instanceId },
      });

    it('SEQ_REGRESSION se abre una vez y no se duplica', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      // La plataforma ya emitió hasta el seq 10: lastApplied 5 es coherente.
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { desiredSeq: 10 },
      });
      await heartbeat(
        app,
        creds,
        { lastApplied: { seq: 5, iat: 2000 } },
        SAME_IP,
      );
      expect(await open(reg.instanceId, 'SEQ_REGRESSION')).toBe(0);
      for (const lastApplied of [
        { seq: 3, iat: 1000 },
        { seq: 2, iat: 900 },
      ]) {
        await heartbeat(app, creds, { lastApplied }, SAME_IP).expect(200);
      }
      expect(await open(reg.instanceId, 'SEQ_REGRESSION')).toBe(1);
      expect(await raised(reg.instanceId)).toBe(1);
    });

    it('MULTIPLE_ORIGINS solo en dedicadas, y sin duplicar', async () => {
      const ded = await registeredInstance(app, db);
      const creds = { instanceId: ded.instanceId, key: ded.key };
      await heartbeat(app, creds, {}, '203.0.113.1').expect(200);
      await heartbeat(app, creds, {}, '203.0.113.1').expect(200);
      expect(await open(ded.instanceId, 'MULTIPLE_ORIGINS')).toBe(0);
      await heartbeat(app, creds, {}, '203.0.113.2').expect(200);
      await heartbeat(app, creds, {}, '203.0.113.1').expect(200);
      expect(await open(ded.instanceId, 'MULTIPLE_ORIGINS')).toBe(1);

      const key = newKey();
      const saas = await dbSaas(db, { keyHash: sha256(key) });
      const sc = { instanceId: saas.id, key };
      await heartbeat(app, sc, {}, '203.0.113.1').expect(200);
      await heartbeat(app, sc, {}, '203.0.113.2').expect(200);
      expect(await open(saas.id, 'MULTIPLE_ORIGINS')).toBe(0);
    });

    it('MULTIPLE_ORIGINS no salta si el último contacto fue hace más de 5 minutos', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      await heartbeat(app, creds, {}, '203.0.113.1').expect(200);
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { lastContactAt: new Date(Date.now() - 6 * 60_000) },
      });
      await heartbeat(app, creds, {}, '203.0.113.9').expect(200);
      expect(await open(reg.instanceId, 'MULTIPLE_ORIGINS')).toBe(0);
    });

    it('KEY_ROTATION_STALE a las 24 h, una sola vez, y la rotación la resuelve', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      await db.instance.update({
        where: { id: reg.instanceId },
        data: {
          keyRotationPending: true,
          keyRotationRequestedAt: new Date(Date.now() - 23 * 3600_000),
        },
      });
      await heartbeat(app, creds).expect(200);
      expect(await open(reg.instanceId, 'KEY_ROTATION_STALE')).toBe(0);
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { keyRotationRequestedAt: new Date(Date.now() - 25 * 3600_000) },
      });
      for (let i = 0; i < 3; i++) await heartbeat(app, creds).expect(200);
      expect(await open(reg.instanceId, 'KEY_ROTATION_STALE')).toBe(1);
      const hb = await heartbeat(app, creds).expect(200);
      expect(
        (await verifyDesiredState(hb.body.desiredState)).rotateKeyPending,
      ).toBe(true);

      const rotated = await post(app, ROTATE, creds).expect(200);
      expect(await open(reg.instanceId, 'KEY_ROTATION_STALE')).toBe(0);
      const row = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      const ttl = row.previousKeyExpiresAt!.getTime() - Date.now();
      expect(ttl).toBeGreaterThan(23.9 * 3600_000);
      expect(ttl).toBeLessThanOrEqual(24 * 3600_000);
      // la anterior caduca a las 24 h
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { previousKeyExpiresAt: new Date(Date.now() - 1000) },
      });
      await heartbeat(app, creds).expect(401);
      await heartbeat(app, {
        instanceId: reg.instanceId,
        key: rotated.body.instanceKey,
      }).expect(200);
    });
  });

  describe('auditoría y estado informado', () => {
    it('los latidos corrientes no generan eventos de auditoría', async () => {
      const reg = await registeredInstance(app, db);
      const creds = { instanceId: reg.instanceId, key: reg.key };
      await heartbeat(app, creds, {}, SAME_IP).expect(200);
      const before = await db.auditEvent.count();
      for (let i = 0; i < 5; i++)
        await heartbeat(app, creds, {}, SAME_IP).expect(200);
      expect(await db.auditEvent.count()).toBe(before);
    });

    it('lastReportedState guarda solo campos conocidos y validados', async () => {
      const reg = await registeredInstance(app, db);
      await heartbeat(
        app,
        { instanceId: reg.instanceId, key: reg.key },
        {
          appVersion: '1.2.3',
          futuro: { secreto: 'x' },
          health: { backend: 'ok', db: 'degraded', evil: '<script>' },
          disk: { freeMb: 1234, path: '/etc' },
          tenants: [{ ref: randomUUID(), activeUsers: 1 }],
          ['__proto__']: { polluted: true },
        },
      ).expect(200);
      const { lastReportedState } = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      const state = lastReportedState as Record<string, any>;
      expect(Object.keys(state).sort()).toEqual(
        [
          'appVersion',
          'contractVersion',
          'disk',
          'health',
          'reportedAt',
        ].sort(),
      );
      expect(state.health).toEqual({ backend: 'ok', db: 'degraded' });
      expect(state.disk).toEqual({ freeMb: 1234 });
      expect(JSON.stringify(state)).not.toMatch(/script|secreto|etc|polluted/);
    });
  });

  describe('límites de ritmo', () => {
    it('register: la IP 11 en la ventana recibe 429 con Retry-After', async () => {
      const ip = '198.51.100.7';
      for (let i = 0; i < 10; i++) {
        await post(app, REGISTER, {
          ip,
          body: { registrationToken: `nada-${i}` },
        }).expect(401);
      }
      const res = await post(app, REGISTER, {
        ip,
        body: { registrationToken: 'nada' },
      }).expect(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(res.body).toMatchObject({
        statusCode: 429,
        error: 'RATE_LIMITED',
      });
    });

    it('heartbeat: tras 30 latidos la instancia recibe 429 y otra instancia no se ve afectada', async () => {
      const a = await registeredInstance(app, db);
      const b = await registeredInstance(app, db);
      let last: any;
      for (let i = 0; i < 31; i++) {
        last = await heartbeat(app, { instanceId: a.instanceId, key: a.key });
      }
      expect(last.status).toBe(429);
      expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
      await heartbeat(app, { instanceId: b.instanceId, key: b.key }).expect(
        200,
      );
      // una clave errónea con el id de A no gasta su cupo
      await heartbeat(app, { instanceId: a.instanceId, key: newKey() }).expect(
        401,
      );
    });
  });
});
