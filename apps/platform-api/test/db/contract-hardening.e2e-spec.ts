import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as request from 'supertest';
import { createContractApp, ownerDb, resetData } from './support/app';
import {
  heartbeat,
  HEARTBEAT,
  newNonce,
  pendingInstance,
  post,
  REGISTER,
  registeredInstance,
} from './support/contract';
import { dbTenant } from './support/platform';
import { nextIp } from './support/http';
import { contractValidator } from '../support/schemas';

const validate = contractValidator();

describe('contrato /v1: endurecimiento tras la revisión de seguridad', () => {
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

  describe('objetos anidados que llegan como array', () => {
    it.each([
      ['lastApplied: []', { lastApplied: [] }],
      ['lastApplied: [{...}]', { lastApplied: [{ seq: 1, iat: 1 }] }],
      ['health: [{...}]', { health: [{ db: 'ok' }] }],
      ['tenants: [[]]', { tenants: [[]] }],
      [
        'tenants: [[{ref}]]',
        { tenants: [[{ ref: '7a90c6a4-8f3e-4c6e-9f43-2b1d0f6a1c11' }]] },
      ],
    ])('heartbeat %s: 400 y no cambia nada', async (_n, extra) => {
      const reg = await registeredInstance(app, db);
      const before = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      await heartbeat(app, reg, extra).expect(400);
      const after = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect(after.lastContactAt).toEqual(before.lastContactAt);
    });

    it('register con tenants: [[],[]] da 400 y no crea talleres (ni ADOPTED con adoptionId nulo)', async () => {
      const { token, instance } = await pendingInstance(db);
      await post(app, REGISTER, {
        body: { registrationToken: token, tenants: [[], []] },
      }).expect(400);
      expect(
        await db.managedTenant.count({ where: { instanceId: instance.id } }),
      ).toBe(0);
      // El token no se consumió: sigue valiendo con un cuerpo correcto.
      await post(app, REGISTER, { body: { registrationToken: token } }).expect(
        200,
      );
    });

    it('un lastApplied inválido no borra la referencia de SEQ_REGRESSION', async () => {
      const reg = await registeredInstance(app, db);
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { desiredSeq: 10 },
      });
      await heartbeat(app, reg, { lastApplied: { seq: 5, iat: 2000 } }).expect(
        200,
      );
      await heartbeat(app, reg, { lastApplied: {} }).expect(400);
      const row = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect((row.lastReportedState as any).lastApplied).toEqual({
        seq: 5,
        iat: 2000,
      });
    });

    it('ref de taller en mayúsculas: 400', async () => {
      const reg = await registeredInstance(app, db);
      const t = await dbTenant(db, reg.instanceId, reg.client.id, {
        status: 'ACTIVE',
      });
      await heartbeat(app, reg, {
        tenants: [{ ref: t.platformRef.toUpperCase() }],
      }).expect(400);
      await heartbeat(app, reg, { tenants: [{ ref: t.platformRef }] }).expect(
        200,
      );
    });
  });

  describe('tipo de contenido', () => {
    it.each([
      ['application/x-www-form-urlencoded', 'registrationToken=x'],
      ['text/plain', '{"registrationToken":"x"}'],
      ['multipart/form-data; boundary=x', '--x--'],
    ])('%s: 415 uniforme', async (type, body) => {
      const res = await request(app.getHttpServer())
        .post(REGISTER)
        .set('X-Forwarded-For', nextIp())
        .set('Content-Type', type)
        .send(body)
        .expect(415);
      expect(res.body).toEqual({
        statusCode: 415,
        error: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'El tipo de contenido debe ser application/json.',
      });
      expect(validate('error', res.body).ok).toBe(true);
    });

    it('application/json con charset sigue funcionando y las rutas sin cuerpo no dan 415', async () => {
      const { token } = await pendingInstance(db);
      await request(app.getHttpServer())
        .post(REGISTER)
        .set('X-Forwarded-For', nextIp())
        .set('Content-Type', 'application/json; charset=utf-8')
        .send(JSON.stringify({ registrationToken: token }))
        .expect(200);
      await post(app, HEARTBEAT).expect(401);
    });

    it('un 4xx no previsto (405, método) nunca devuelve un código no documentado', async () => {
      const res = await request(app.getHttpServer())
        .put(HEARTBEAT)
        .set('X-Forwarded-For', nextIp())
        .expect(404);
      expect(validate('error', res.body).ok).toBe(true);
      expect(JSON.stringify(res.body)).not.toContain('REQUEST_REJECTED');
    });
  });

  describe('SEQ_REGRESSION', () => {
    const alerts = (instanceId: string) =>
      db.instanceAlert.findMany({
        where: { instanceId, type: 'SEQ_REGRESSION', resolvedAt: null },
      });

    it('un latido sin lastApplied no borra la referencia: después, un retroceso alerta', async () => {
      const reg = await registeredInstance(app, db);
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { desiredSeq: 10 },
      });
      await heartbeat(app, reg, { lastApplied: { seq: 5, iat: 2000 } }).expect(
        200,
      );
      await heartbeat(app, reg, { appVersion: '0.5.1' }).expect(200);
      let row = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect((row.lastReportedState as any).lastApplied).toEqual({
        seq: 5,
        iat: 2000,
      });
      expect(await alerts(reg.instanceId)).toHaveLength(0);
      await heartbeat(app, reg, { lastApplied: { seq: 2, iat: 900 } }).expect(
        200,
      );
      expect(await alerts(reg.instanceId)).toHaveLength(1);
      // El máximo se conserva aunque el último informe fuera menor.
      row = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect((row.lastReportedState as any).lastApplied).toEqual({
        seq: 5,
        iat: 2000,
      });
    });

    it('lastApplied.seq mayor que lo emitido alerta', async () => {
      const reg = await registeredInstance(app, db);
      await heartbeat(app, reg, { lastApplied: { seq: 99, iat: 1 } }).expect(
        200,
      );
      const [alert] = await alerts(reg.instanceId);
      expect(alert.detail).toMatch(/adelantado.*seq 99/);
    });

    it('lastApplied.iat más de 5 minutos en el futuro alerta; dentro de la tolerancia no', async () => {
      const a = await registeredInstance(app, db);
      const now = Math.floor(Date.now() / 1000);
      await heartbeat(app, a, {
        lastApplied: { seq: 0, iat: now + 60 },
      }).expect(200);
      expect(await alerts(a.instanceId)).toHaveLength(0);
      await heartbeat(app, a, {
        lastApplied: { seq: 0, iat: now + 600 },
      }).expect(200);
      const [alert] = await alerts(a.instanceId);
      expect(alert.detail).toMatch(/iat/);
    });
  });

  it('nonce de otro latido sigue siendo 200 (el nonce solo se devuelve)', async () => {
    const reg = await registeredInstance(app, db);
    await heartbeat(app, reg, { nonce: newNonce() }).expect(200);
  });
});
