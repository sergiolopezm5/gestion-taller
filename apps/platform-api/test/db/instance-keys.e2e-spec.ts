import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  createApp,
  createContractApp,
  ownerDb,
  resetData,
} from './support/app';
import { clock } from './support/clock';
import {
  heartbeat,
  post,
  REGISTER,
  registeredInstance,
} from './support/contract';
import {
  api,
  dbClient,
  dbSaas,
  dbTenant,
  hashKeys,
  sha256,
  Team,
  team,
} from './support/platform';

describe('panel: claves, alertas y asignación (Postgres real)', () => {
  let panel: INestApplication;
  let contract: INestApplication;
  let db: PrismaClient;
  let t: Team;
  const http = () => api(panel);

  beforeAll(async () => {
    clock.start();
    db = ownerDb();
    panel = await createApp();
    contract = await createContractApp();
  });
  afterAll(async () => {
    await panel.close();
    await contract.close();
    await db.$disconnect();
    clock.stop();
  });
  beforeEach(async () => {
    await resetData(db);
    t = await team(panel, db);
  });

  describe('rotación', () => {
    it('SUPPORT 403, sin reauth 403, OWNER marca; exige clave y no se repite', async () => {
      const reg = await registeredInstance(contract, db);
      const url = `/instances/${reg.instanceId}/key/rotation`;
      await http().post(url, t.support, { reason: 'por rutina' }).expect(403);
      await http()
        .post(url, t.ownerNoReauth, { reason: 'por rutina' })
        .expect(403);
      await http().post(url, t.owner, {}).expect(400);
      const ok = await http()
        .post(url, t.owner, { reason: 'por rutina' })
        .expect(200);
      expect(ok.body).toMatchObject({ hasKey: true, keyRotationPending: true });
      expect(ok.body.keyRotationRequestedAt).not.toBeNull();
      expect(hashKeys(ok.body)).toEqual([]);
      await http().post(url, t.owner, { reason: 'otra vez' }).expect(409);
      const events = await db.auditEvent.findMany({
        where: { action: 'instance.key_rotation_requested' },
      });
      expect(events).toHaveLength(1);

      // La instancia rota con su clave y la marca se apaga.
      const rotated = await post(contract, '/v1/rotate-key', {
        instanceId: reg.instanceId,
        key: reg.key,
      }).expect(200);
      expect(rotated.body.instanceKey).toBeDefined();
      const view = await http()
        .get(`/instances/${reg.instanceId}`, t.owner)
        .expect(200);
      expect(view.body.keyRotationPending).toBe(false);
    });

    it('409 sin clave y en PENDING_REGISTRATION', async () => {
      const saas = await dbSaas(db);
      await http()
        .post(`/instances/${saas.id}/key/rotation`, t.owner, {
          reason: 'prueba',
        })
        .expect(409);
      const c = await dbClient(db);
      const created = await http()
        .post('/instances', t.owner, { name: 'Norte', clientId: c.id })
        .expect(201);
      await http()
        .post(`/instances/${created.body.instance.id}/key/rotation`, t.owner, {
          reason: 'prueba',
        })
        .expect(409);
    });
  });

  describe('revocación', () => {
    it('SUPPORT 403 y sin reauth 403', async () => {
      const reg = await registeredInstance(contract, db);
      const url = `/instances/${reg.instanceId}/key/revoke`;
      await http()
        .post(url, t.support, { reason: 'fuga de clave' })
        .expect(403);
      await http()
        .post(url, t.ownerNoReauth, { reason: 'fuga de clave' })
        .expect(403);
      expect(
        (await db.instance.findUniqueOrThrow({ where: { id: reg.instanceId } }))
          .keyHash,
      ).not.toBeNull();
    });

    it('revoca, heartbeat 401, nuevo registro con el token y heartbeat ok sin tocar talleres ni suspensión', async () => {
      const reg = await registeredInstance(contract, db, [
        { adoptionId: '7a90c6a4-8f3e-4c6e-9f43-2b1d0f6a1c11' },
      ]);
      await db.instance.update({
        where: { id: reg.instanceId },
        data: { status: 'SUSPENDED', statusReason: 'impago' },
      });
      const before = await db.managedTenant.findMany({
        where: { instanceId: reg.instanceId },
      });

      const res = await http()
        .post(`/instances/${reg.instanceId}/key/revoke`, t.owner, {
          reason: 'fuga de clave',
        })
        .expect(200);
      expect(res.body.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(res.body.instance).toMatchObject({
        hasKey: false,
        hasRegistrationToken: true,
        status: 'SUSPENDED',
      });
      const row = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect(row).toMatchObject({
        keyHash: null,
        previousKeyHash: null,
        keyRotationPending: false,
      });
      expect(row.registrationTokenHash).toBe(sha256(res.body.secret));
      const audit = await db.auditEvent.findMany({
        where: { action: 'instance.key_revoked' },
      });
      expect(audit).toHaveLength(1);
      expect(JSON.stringify(audit[0])).not.toContain(res.body.secret);

      await heartbeat(contract, {
        instanceId: reg.instanceId,
        key: reg.key,
      }).expect(401);

      const again = await post(contract, REGISTER, {
        body: { registrationToken: res.body.secret },
      }).expect(200);
      expect(again.body.instanceId).toBe(reg.instanceId);
      const hb = await heartbeat(contract, {
        instanceId: reg.instanceId,
        key: again.body.instanceKey,
      }).expect(200);
      expect(hb.body.desiredState).toBeDefined();
      const after = await db.instance.findUniqueOrThrow({
        where: { id: reg.instanceId },
      });
      expect(after.status).toBe('SUSPENDED');
      expect(
        await db.managedTenant.findMany({
          where: { instanceId: reg.instanceId },
        }),
      ).toEqual(
        before.map((b) =>
          expect.objectContaining({ id: b.id, status: 'ADOPTED' }),
        ),
      );
    });

    it('SaaS: exige confirmName y, sin clave, solo emite el token', async () => {
      const saas = await dbSaas(db, { name: 'Taller SaaS' });
      const url = `/instances/${saas.id}/key/revoke`;
      await http().post(url, t.owner, { reason: 'primera clave' }).expect(400);
      await http()
        .post(url, t.owner, { reason: 'primera clave', confirmName: 'otro' })
        .expect(400);
      const res = await http()
        .post(url, t.owner, {
          reason: 'primera clave',
          confirmName: 'Taller SaaS',
        })
        .expect(200);
      expect(res.body.instance.hasKey).toBe(false);
      const reg = await post(contract, REGISTER, {
        body: { registrationToken: res.body.secret },
      }).expect(200);
      expect(reg.body.instanceId).toBe(saas.id);
    });

    it('409 en DELETED y PENDING_REGISTRATION', async () => {
      const c = await dbClient(db);
      const created = await http()
        .post('/instances', t.owner, { name: 'Norte', clientId: c.id })
        .expect(201);
      const id = created.body.instance.id;
      await http()
        .post(`/instances/${id}/key/revoke`, t.owner, { reason: 'prueba x' })
        .expect(409);
      await db.instance.update({ where: { id }, data: { status: 'DELETED' } });
      await http()
        .post(`/instances/${id}/key/revoke`, t.owner, { reason: 'prueba x' })
        .expect(409);
    });
  });

  describe('alertas', () => {
    it('lista, filtra por open y resuelve (OWNER y SUPPORT), solo las de esa instancia', async () => {
      const a = await registeredInstance(contract, db);
      const b = await registeredInstance(contract, db);
      // Dos IP distintas en menos de 5 min: MULTIPLE_ORIGINS en la dedicada.
      await heartbeat(contract, a, {}, '203.0.113.1').expect(200);
      await heartbeat(contract, a, {}, '203.0.113.2').expect(200);
      const open = await http()
        .get(`/instances/${a.instanceId}/alerts`, t.support, { open: 'true' })
        .expect(200);
      expect(open.body).toHaveLength(1);
      expect(open.body[0]).toMatchObject({
        type: 'MULTIPLE_ORIGINS',
        resolvedAt: null,
      });
      expect(Object.keys(open.body[0]).sort()).toEqual([
        'createdAt',
        'detail',
        'id',
        'resolvedAt',
        'type',
      ]);
      const detail = await http()
        .get(`/instances/${a.instanceId}`, t.owner)
        .expect(200);
      expect(detail.body.openAlerts).toBe(1);

      // Alerta de otra instancia: 404 y no se resuelve.
      await http()
        .post(
          `/instances/${b.instanceId}/alerts/${open.body[0].id}/resolve`,
          t.owner,
        )
        .expect(404);
      const resolved = await http()
        .post(
          `/instances/${a.instanceId}/alerts/${open.body[0].id}/resolve`,
          t.support,
        )
        .expect(200);
      expect(resolved.body.resolvedAt).not.toBeNull();
      await http()
        .post(
          `/instances/${a.instanceId}/alerts/${open.body[0].id}/resolve`,
          t.owner,
        )
        .expect(409);
      expect(
        (
          await http().get(`/instances/${a.instanceId}/alerts`, t.owner, {
            open: 'true',
          })
        ).body,
      ).toHaveLength(0);
      expect(
        (
          await http().get(`/instances/${a.instanceId}/alerts`, t.owner, {
            open: 'false',
          })
        ).body,
      ).toHaveLength(1);
      await http()
        .get(`/instances/${a.instanceId}/alerts`, t.owner, { open: 'quizas' })
        .expect(400);
      expect(
        await db.auditEvent.count({
          where: { action: 'instance.alert_resolved' },
        }),
      ).toBe(1);
    });
  });

  describe('assign', () => {
    it('SaaS: cliente obligatorio y activo; ADOPTED pasa a ACTIVE con nombre y cliente', async () => {
      const saas = await dbSaas(db);
      const tenant = await dbTenant(db, saas.id, null, {
        status: 'ADOPTED',
        ownerEmail: null,
        activationCodeHash: null,
        activationCodeExpiresAt: null,
      });
      const url = `/instances/${saas.id}/tenants/${tenant.id}/assign`;
      const client = await dbClient(db);
      const gone = await dbClient(db, { status: 'DELETED' });
      await http().post(url, t.owner, { name: 'Taller Sur' }).expect(400);
      await http()
        .post(url, t.owner, { name: 'Taller Sur', clientId: gone.id })
        .expect(400);
      const ok = await http()
        .post(url, t.support, { name: 'Taller Sur', clientId: client.id })
        .expect(200);
      expect(ok.body).toMatchObject({
        name: 'Taller Sur',
        status: 'ACTIVE',
        clientId: client.id,
      });
      expect(ok.body).not.toHaveProperty('adoptionId');
      expect(hashKeys(ok.body)).toEqual([]);
      await http()
        .post(url, t.owner, { name: 'Otra vez', clientId: client.id })
        .expect(409);
      expect(
        await db.auditEvent.count({ where: { action: 'tenant.assigned' } }),
      ).toBe(1);
    });

    it('dedicada: el cliente debe ser el de la instancia; solo ADOPTED; tenant de otra instancia 404', async () => {
      const reg = await registeredInstance(contract, db, [
        { adoptionId: '7a90c6a4-8f3e-4c6e-9f43-2b1d0f6a1c11' },
      ]);
      const tenant = await db.managedTenant.findFirstOrThrow({
        where: { instanceId: reg.instanceId },
      });
      expect(tenant.clientId).toBe(reg.client.id);
      const other = await dbClient(db);
      const url = `/instances/${reg.instanceId}/tenants/${tenant.id}/assign`;
      await http()
        .post(url, t.owner, { name: 'Norte', clientId: other.id })
        .expect(400);
      await http()
        .post(url, t.owner, { name: 'Norte', clientId: reg.client.id })
        .expect(200);
      const pending = await dbTenant(db, reg.instanceId, reg.client.id, {
        status: 'PENDING',
      });
      await http()
        .post(
          `/instances/${reg.instanceId}/tenants/${pending.id}/assign`,
          t.owner,
          {
            name: 'X',
            clientId: reg.client.id,
          },
        )
        .expect(409);
      const saas = await dbSaas(db);
      await http()
        .post(`/instances/${saas.id}/tenants/${tenant.id}/assign`, t.owner, {
          name: 'X',
          clientId: reg.client.id,
        })
        .expect(404);
    });
  });

  describe('vistas y overview', () => {
    it('la ficha lleva hasKey, lastReportedState y openAlerts; nunca hashes; el listado no lleva la IP', async () => {
      const reg = await registeredInstance(contract, db);
      await heartbeat(
        contract,
        reg,
        { appVersion: '0.5.0', health: { backend: 'ok' } },
        '198.51.100.9',
      ).expect(200);
      const detail = await http()
        .get(`/instances/${reg.instanceId}`, t.owner)
        .expect(200);
      expect(detail.body).toMatchObject({
        hasKey: true,
        keyRotationPending: false,
        openAlerts: 0,
        lastContactIp: '198.51.100.9',
        currentVersion: '0.5.0',
      });
      expect(detail.body.lastReportedState).toMatchObject({
        health: { backend: 'ok' },
      });
      expect(hashKeys(detail.body)).toEqual([]);
      expect(JSON.stringify(detail.body)).not.toContain(reg.key);
      const list = await http().get('/instances', t.owner).expect(200);
      expect(list.body.items[0]).not.toHaveProperty('lastContactIp');
      expect(list.body.items[0]).not.toHaveProperty('lastReportedState');
      expect(list.body.items[0].hasKey).toBe(true);
    });

    it('/overview cuenta instancias sin contacto (con clave, >45 min) y alertas abiertas', async () => {
      const a = await registeredInstance(contract, db);
      await registeredInstance(contract, db); // registrada, sin latido: sin contacto
      await dbSaas(db); // sin clave: no cuenta
      await heartbeat(contract, a).expect(200);
      let res = await http().get('/overview', t.support).expect(200);
      expect(res.body).toMatchObject({
        instancesWithoutContact: 1,
        openAlerts: 0,
      });
      clock.advance(46 * 60_000);
      res = await http().get('/overview', t.support).expect(200);
      expect(res.body.instancesWithoutContact).toBe(2);
      await heartbeat(contract, a, {}, '203.0.113.1').expect(200);
      await heartbeat(contract, a, {}, '203.0.113.2').expect(200);
      res = await http().get('/overview', t.support).expect(200);
      expect(res.body).toMatchObject({
        instancesWithoutContact: 1,
        openAlerts: 1,
      });
    });
  });
});
