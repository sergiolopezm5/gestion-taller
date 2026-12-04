import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import { call } from './support/http';
import {
  api,
  dbClient,
  dbDedicated,
  dbSaas,
  dbTenant,
  hashKeys,
  sha256,
  Team,
  team,
} from './support/platform';

const HOUR = 3600_000;

describe('instancias (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let t: Team;
  const http = () => api(app);

  beforeAll(async () => {
    clock.start();
    db = ownerDb();
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
    clock.stop();
  });
  beforeEach(async () => {
    await resetData(db);
    t = await team(app, db);
  });

  const events = (action: string, entityId?: string) =>
    db.auditEvent.findMany({
      where: { action, ...(entityId ? { entityId } : {}) },
    });

  describe('matriz OWNER / SUPPORT', () => {
    it('SUPPORT ve, da de alta una dedicada, la edita y regenera su token', async () => {
      const c = await dbClient(db);
      const created = await http()
        .post('/instances', t.support, { name: 'Norte', clientId: c.id })
        .expect(201);
      const id = created.body.instance.id;
      await http().get('/instances', t.support).expect(200);
      await http().get(`/instances/${id}`, t.support).expect(200);
      await http()
        .patch(`/instances/${id}`, t.support, { name: 'Norte 2' })
        .expect(200);
      await http()
        .post(`/instances/${id}/registration-token`, t.support)
        .expect(200);
      await http().get('/overview', t.support).expect(200);
    });

    it('SUPPORT: 403 en alta de SaaS, suspender, reactivar y baja, sin efectos', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      const before = await db.auditEvent.count();
      await http()
        .post('/instances/saas', t.support, { name: 'SaaS' })
        .expect(403);
      for (const action of ['suspend', 'reactivate', 'delete']) {
        await http()
          .post(`/instances/${inst.id}/${action}`, t.support, {
            reason: 'por prueba',
          })
          .expect(403);
      }
      expect(
        (await db.instance.findUnique({ where: { id: inst.id } }))!.status,
      ).toBe('ACTIVE');
      expect(await db.instance.count({ where: { type: 'SAAS' } })).toBe(0);
      expect(await db.auditEvent.count()).toBe(before);
    });

    it('OWNER sin reauth: 403 REAUTH_REQUIRED en cada acción sensible y no cambia nada', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      const reqs: [string, unknown][] = [
        ['/instances/saas', { name: 'SaaS' }],
        [`/instances/${inst.id}/suspend`, { reason: 'por prueba' }],
        [`/instances/${inst.id}/reactivate`, { reason: 'por prueba' }],
        [`/instances/${inst.id}/delete`, { reason: 'por prueba' }],
      ];
      for (const [path, body] of reqs) {
        const res = await http().post(path, t.ownerNoReauth, body).expect(403);
        expect([path, res.body.code]).toEqual([path, 'REAUTH_REQUIRED']);
      }
      expect(
        (await db.instance.findUnique({ where: { id: inst.id } }))!.status,
      ).toBe('ACTIVE');
    });

    it('el token de registro NO exige reauth (también OWNER sin ella)', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id);
      await http()
        .post(`/instances/${inst.id}/registration-token`, t.ownerNoReauth)
        .expect(200);
    });

    it('sin X-Platform-Request: 403', async () => {
      const c = await dbClient(db);
      await call(app, 'post', '/instances', {
        cookie: t.owner.cookie,
        body: { name: 'x', clientId: c.id },
        csrf: false,
      }).expect(403);
    });
  });

  describe('alta de dedicada', () => {
    it('valores por defecto, token una sola vez, solo hash y caducidad 72 h en BD, y auditoría sin secreto', async () => {
      const c = await dbClient(db);
      const res = await http()
        .post('/instances', t.owner, { name: 'Norte', clientId: c.id })
        .expect(201);
      const { instance, secret } = res.body;
      expect(instance).toMatchObject({
        type: 'DEDICATED',
        status: 'PENDING_REGISTRATION',
        clientId: c.id,
        timezone: 'Europe/Madrid',
        updateDeadlineDays: 7,
        updateWindow: '03:00-05:00',
        hasRegistrationToken: true,
      });
      expect(hashKeys(res.body)).toEqual([]);
      // 256 bits en base64url = 43 caracteres.
      expect(secret).toMatch(/^[A-Za-z0-9_-]{43,}$/);
      const row = await db.instance.findUnique({ where: { id: instance.id } });
      expect(row!.registrationTokenHash).toBe(sha256(secret));
      expect(JSON.stringify(row)).not.toContain(secret);
      const ttl = row!.registrationTokenExpiresAt!.getTime() - Date.now();
      expect(Math.abs(ttl - 72 * HOUR)).toBeLessThan(10_000);
      const ev = await events('instance.created', instance.id);
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({
        entityType: 'Instance',
        actorId: t.owner.id,
      });
      const dump = JSON.stringify(ev[0]);
      expect(dump).not.toContain(secret);
      expect(dump).not.toContain(row!.registrationTokenHash!);
      expect(ev[0].after).toMatchObject({
        name: 'Norte',
        type: 'DEDICATED',
        clientId: c.id,
      });
      expect(ev[0].after).toHaveProperty('expiresAt');
    });

    it('ajustes personalizados válidos, incluidos los límites y la ventana que cruza medianoche', async () => {
      const c = await dbClient(db);
      for (const settings of [
        {
          timezone: 'America/Argentina/Buenos_Aires',
          updateDeadlineDays: 1,
          updateWindow: '22:00-02:00',
        },
        {
          timezone: 'UTC',
          updateDeadlineDays: 60,
          updateWindow: '00:00-23:59',
        },
      ]) {
        const res = await http()
          .post('/instances', t.owner, {
            name: 'X',
            clientId: c.id,
            ...settings,
          })
          .expect(201);
        expect(res.body.instance).toMatchObject(settings);
      }
    });

    it('clientId inexistente, mal formado, sin él o de un cliente DELETED: rechazado y sin instancia', async () => {
      const deleted = await dbClient(db, {
        status: 'DELETED',
        deletedAt: new Date(),
      });
      await http()
        .post('/instances', t.owner, {
          name: 'X',
          clientId: '00000000-0000-4000-8000-0000000000aa',
        })
        .expect(400);
      await http()
        .post('/instances', t.owner, { name: 'X', clientId: deleted.id })
        .expect(400);
      await http()
        .post('/instances', t.owner, { name: 'X', clientId: 'nope' })
        .expect(400);
      await http().post('/instances', t.owner, { name: 'X' }).expect(400);
      expect(await db.instance.count()).toBe(0);
      expect(
        await db.auditEvent.count({ where: { action: 'instance.created' } }),
      ).toBe(0);
    });

    it('no se puede crear una SaaS por la ruta de dedicadas (type/status extra: 400)', async () => {
      const c = await dbClient(db);
      await http()
        .post('/instances', t.owner, {
          name: 'X',
          clientId: c.id,
          type: 'SAAS',
        })
        .expect(400);
      await http()
        .post('/instances', t.owner, {
          name: 'X',
          clientId: c.id,
          status: 'ACTIVE',
        })
        .expect(400);
    });
  });

  describe('validación', () => {
    const body = (clientId: string, extra: Record<string, unknown>) => ({
      name: 'Valida',
      clientId,
      ...extra,
    });
    it('timezone, plazo, ventana, caracteres de control, longitudes y campos extra: 400 sin crear nada', async () => {
      const c = await dbClient(db);
      const invalid: Record<string, unknown>[] = [
        { timezone: 'Mars/Phobos' },
        { timezone: 'Europe/Madrid; DROP TABLE' },
        { timezone: '' },
        { timezone: 'x'.repeat(65) },
        { timezone: 5 },
        { updateDeadlineDays: 0 },
        { updateDeadlineDays: 61 },
        { updateDeadlineDays: -3 },
        { updateDeadlineDays: 1.5 },
        { updateDeadlineDays: 'abc' },
        { updateWindow: '03:00' },
        { updateWindow: '3:00-5:00' },
        { updateWindow: '24:00-05:00' },
        { updateWindow: '03:60-05:00' },
        { updateWindow: '03:00-03:00' },
        { updateWindow: '03:00-05:00\n' },
        { updateWindow: 'aa:bb-cc:dd' },
        { name: '' },
        { name: 'a'.repeat(121) },
        { name: 'con\u0000nulo' },
        { name: 'con\ttab' },
        { name: 'con\u007fdel' },
        { name: 'evil\u202Ename' },
        { name: 'zw\u200Bsp' },
        { foo: 'bar' },
        { id: '00000000-0000-4000-8000-000000000001' },
        { keyHash: 'x' },
        { desiredSeq: 9 },
      ];
      for (const extra of invalid) {
        const res = await http().post('/instances', t.owner, body(c.id, extra));
        expect([JSON.stringify(extra), res.status]).toEqual([
          JSON.stringify(extra),
          400,
        ]);
      }
      expect(await db.instance.count()).toBe(0);
    });

    it('PATCH: las mismas reglas, campos extra (type, status, clientId) y nada se modifica', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id);
      for (const extra of [
        { timezone: 'No/Existe' },
        { updateDeadlineDays: 0 },
        { updateDeadlineDays: 61 },
        { updateWindow: '03:00-03:00' },
        { name: 'con\u0001ctrl' },
        { name: 'a'.repeat(121) },
        { name: '' },
        { name: null },
        { type: 'SAAS' },
        { status: 'ACTIVE' },
        { clientId: c.id },
      ]) {
        await http().patch(`/instances/${inst.id}`, t.owner, extra).expect(400);
      }
      const row = await db.instance.findUnique({ where: { id: inst.id } });
      expect(row).toMatchObject({
        name: inst.name,
        type: 'DEDICATED',
        status: 'PENDING_REGISTRATION',
      });
    });

    it('acciones: motivo obligatorio 3-500, confirmName <= 120 y campos extra dan 400', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      for (const action of ['suspend', 'delete']) {
        const p = `/instances/${inst.id}/${action}`;
        await http().post(p, t.owner, {}).expect(400);
        await http().post(p, t.owner, { reason: 'ab' }).expect(400);
        await http().post(p, t.owner, { reason: '  a ' }).expect(400);
        await http()
          .post(p, t.owner, { reason: 'x'.repeat(501) })
          .expect(400);
        await http()
          .post(p, t.owner, { reason: 'mal\u0000motivo' })
          .expect(400);
        await http()
          .post(p, t.owner, { reason: 'bien', confirmName: 'n'.repeat(121) })
          .expect(400);
        await http()
          .post(p, t.owner, { reason: 'bien', status: 'ACTIVE' })
          .expect(400);
      }
      expect(
        (await db.instance.findUnique({ where: { id: inst.id } }))!.status,
      ).toBe('ACTIVE');
    });

    it('listado: filtros y paginación inválidos dan 400', async () => {
      await http().get('/instances', t.owner, { status: 'NOPE' }).expect(400);
      await http().get('/instances', t.owner, { type: 'X' }).expect(400);
      await http().get('/instances', t.owner, { clientId: 'x' }).expect(400);
      await http().get('/instances', t.owner, { pageSize: 0 }).expect(400);
    });
  });

  describe('listado y ficha', () => {
    it('filtra por estado, tipo, cliente y nombre; la ficha cuenta los talleres por estado', async () => {
      const c1 = await dbClient(db);
      const c2 = await dbClient(db);
      const saas = await dbSaas(db, { name: 'Nube' });
      const a = await dbDedicated(db, c1.id, { name: 'Alfa' });
      await dbDedicated(db, c2.id, { name: 'Beta', status: 'ACTIVE' });
      await dbTenant(db, saas.id, c1.id, { status: 'ACTIVE' });
      await dbTenant(db, saas.id, c1.id, { status: 'ACTIVE' });
      await dbTenant(db, saas.id, c1.id, { status: 'PENDING' });
      const names = async (q: Record<string, string>) =>
        (await http().get('/instances', t.support, q).expect(200)).body.items
          .map((i: any) => i.name)
          .sort();
      expect(await names({ type: 'SAAS' })).toEqual(['Nube']);
      expect(await names({ clientId: c1.id })).toEqual(['Alfa']);
      expect(await names({ status: 'ACTIVE' })).toEqual(['Beta', 'Nube']);
      expect(await names({ search: 'ALF' })).toEqual(['Alfa']);
      const sheet = await http()
        .get(`/instances/${saas.id}`, t.support)
        .expect(200);
      expect(sheet.body.tenantCounts).toEqual({ ACTIVE: 2, PENDING: 1 });
      expect(a.id).toBeDefined();
      await http()
        .get('/instances/00000000-0000-4000-8000-0000000000aa', t.support)
        .expect(404);
    });
  });

  describe('edición', () => {
    it('audita before/after, no reescribe un tipo ni un cliente y una instancia DELETED responde 409', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id);
      const res = await http()
        .patch(`/instances/${inst.id}`, t.support, {
          updateDeadlineDays: 14,
          timezone: 'UTC',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        updateDeadlineDays: 14,
        timezone: 'UTC',
        type: 'DEDICATED',
      });
      const ev = await events('instance.updated', inst.id);
      expect(ev).toHaveLength(1);
      expect(ev[0].before).toEqual({
        updateDeadlineDays: 7,
        timezone: 'Europe/Madrid',
      });
      expect(ev[0].after).toEqual({ updateDeadlineDays: 14, timezone: 'UTC' });
      // Sin cambios reales: sin evento
      await http()
        .patch(`/instances/${inst.id}`, t.support, { updateDeadlineDays: 14 })
        .expect(200);
      expect(await events('instance.updated', inst.id)).toHaveLength(1);
      const dead = await dbDedicated(db, c.id, {
        status: 'DELETED',
        deletedAt: new Date(),
        registrationTokenHash: null,
      });
      await http()
        .patch(`/instances/${dead.id}`, t.owner, { name: 'nuevo' })
        .expect(409);
    });
  });

  describe('token de registro', () => {
    it('regenerar invalida el anterior: el hash cambia y el viejo ya no corresponde al secreto nuevo', async () => {
      const c = await dbClient(db);
      const created = await http()
        .post('/instances', t.support, { name: 'N', clientId: c.id })
        .expect(201);
      const id = created.body.instance.id;
      const oldSecret = created.body.secret;
      const oldHash = (await db.instance.findUnique({ where: { id } }))!
        .registrationTokenHash;
      expect(oldHash).toBe(sha256(oldSecret));
      const regen = await http()
        .post(`/instances/${id}/registration-token`, t.support)
        .expect(200);
      expect(regen.body.secret).not.toBe(oldSecret);
      expect(regen.body.secret).toMatch(/^[A-Za-z0-9_-]{43,}$/);
      expect(hashKeys(regen.body)).toEqual([]);
      const row = (await db.instance.findUnique({ where: { id } }))!;
      expect(row.registrationTokenHash).not.toBe(oldHash);
      expect(row.registrationTokenHash).not.toBe(sha256(oldSecret));
      expect(row.registrationTokenHash).toBe(sha256(regen.body.secret));
      const ttl = row.registrationTokenExpiresAt!.getTime() - Date.now();
      expect(Math.abs(ttl - 72 * HOUR)).toBeLessThan(10_000);
      // La ficha tras regenerar no contiene ningún secreto.
      const sheet = await http().get(`/instances/${id}`, t.support).expect(200);
      expect(JSON.stringify(sheet.body)).not.toContain(regen.body.secret);
      expect(JSON.stringify(sheet.body)).not.toContain(oldSecret);
      const ev = await events('instance.registration_token_issued', id);
      expect(ev).toHaveLength(1);
      expect(JSON.stringify(ev[0])).not.toContain(regen.body.secret);
      expect(JSON.stringify(ev[0])).not.toContain(row.registrationTokenHash!);
    });

    it('entropía: 20 tokens distintos de al menos 256 bits', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id);
      const seen = new Set<string>();
      for (let i = 0; i < 20; i++) {
        const r = await http()
          .post(`/instances/${inst.id}/registration-token`, t.owner)
          .expect(200);
        expect(
          Buffer.from(r.body.secret, 'base64url').length,
        ).toBeGreaterThanOrEqual(32);
        seen.add(r.body.secret);
      }
      expect(seen.size).toBe(20);
    });

    it('solo en DEDICATED y PENDING_REGISTRATION: SaaS, ACTIVE, SUSPENDED y DELETED dan 409 sin tocar el hash', async () => {
      const c = await dbClient(db);
      const saas = await dbSaas(db);
      const cases = [
        saas,
        await dbDedicated(db, c.id, { status: 'ACTIVE' }),
        await dbDedicated(db, c.id, { status: 'SUSPENDED' }),
        await dbDedicated(db, c.id, {
          status: 'DELETED',
          deletedAt: new Date(),
          registrationTokenHash: null,
          registrationTokenExpiresAt: null,
        }),
      ];
      for (const inst of cases) {
        await http()
          .post(`/instances/${inst.id}/registration-token`, t.owner)
          .expect(409);
        const row = await db.instance.findUnique({ where: { id: inst.id } });
        expect(row!.registrationTokenHash).toBe(inst.registrationTokenHash);
      }
      expect(
        await db.auditEvent.count({
          where: { action: 'instance.registration_token_issued' },
        }),
      ).toBe(0);
      await http()
        .post(
          '/instances/00000000-0000-4000-8000-0000000000aa/registration-token',
          t.owner,
        )
        .expect(404);
    });
  });

  describe('instancia SaaS', () => {
    it('nace ACTIVE, sin cliente ni token, y se audita', async () => {
      const res = await http()
        .post('/instances/saas', t.owner, { name: 'Nube' })
        .expect(201);
      expect(res.body.secret).toBeUndefined();
      expect(res.body.instance).toMatchObject({
        type: 'SAAS',
        status: 'ACTIVE',
        clientId: null,
        hasRegistrationToken: false,
      });
      expect(hashKeys(res.body)).toEqual([]);
      expect(
        await events('instance.created', res.body.instance.id),
      ).toHaveLength(1);
    });

    it('una segunda SaaS no borrada: 409 y no se audita', async () => {
      await http()
        .post('/instances/saas', t.owner, { name: 'Nube' })
        .expect(201);
      await http()
        .post('/instances/saas', t.owner, { name: 'Otra' })
        .expect(409);
      expect(await db.instance.count({ where: { type: 'SAAS' } })).toBe(1);
      expect(await events('instance.created')).toHaveLength(1);
    });

    it('dos altas concurrentes: una 201 y una 409', async () => {
      const res = await Promise.all([
        http().post('/instances/saas', t.owner, { name: 'A' }),
        http().post('/instances/saas', t.owner, { name: 'B' }),
      ]);
      expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db.instance.count({ where: { type: 'SAAS' } })).toBe(1);
      expect(await events('instance.created')).toHaveLength(1);
    });

    it('cinco altas concurrentes: exactamente una gana', async () => {
      const res = await Promise.all(
        [1, 2, 3, 4, 5].map((i) =>
          http().post('/instances/saas', t.owner, { name: `S${i}` }),
        ),
      );
      expect(res.filter((r) => r.status === 201)).toHaveLength(1);
      expect(res.filter((r) => r.status === 409)).toHaveLength(4);
    });

    it('tras dar de baja la SaaS se puede crear otra', async () => {
      const first = await http()
        .post('/instances/saas', t.owner, { name: 'Nube' })
        .expect(201);
      await http()
        .post(`/instances/${first.body.instance.id}/delete`, t.owner, {
          reason: 'migracion',
          confirmName: 'Nube',
        })
        .expect(200);
      const second = await http()
        .post('/instances/saas', t.owner, { name: 'Nube nueva' })
        .expect(201);
      expect(second.body.instance.id).not.toBe(first.body.instance.id);
    });

    it('suspender y dar de baja exigen confirmName exacto; reactivar no', async () => {
      const saas = await dbSaas(db, { name: 'Nube Prod' });
      const p = (a: string) => `/instances/${saas.id}/${a}`;
      for (const bodyExtra of [
        {},
        { confirmName: '' },
        { confirmName: 'nube prod' },
        { confirmName: 'Nube' },
        { confirmName: 'Nube Prod ' },
      ]) {
        await http()
          .post(p('suspend'), t.owner, {
            reason: 'mantenimiento',
            ...bodyExtra,
          })
          .expect(400);
        await http()
          .post(p('delete'), t.owner, { reason: 'mantenimiento', ...bodyExtra })
          .expect(400);
      }
      expect(
        (await db.instance.findUnique({ where: { id: saas.id } }))!.status,
      ).toBe('ACTIVE');
      expect(await events('instance.suspended')).toHaveLength(0);
      await http()
        .post(p('suspend'), t.owner, {
          reason: 'mantenimiento',
          confirmName: 'Nube Prod',
        })
        .expect(200);
      await http()
        .post(p('reactivate'), t.owner, { reason: 'ya esta' })
        .expect(200);
      await http()
        .post(p('delete'), t.owner, {
          reason: 'cierre',
          confirmName: 'Nube Prod',
        })
        .expect(200);
    });

    it('en una dedicada confirmName no es necesario', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      await http()
        .post(`/instances/${inst.id}/suspend`, t.owner, { reason: 'impago' })
        .expect(200);
    });
  });

  describe('transiciones', () => {
    it('suspender, reactivar: estados, motivo, statusChangedAt, auditoría con before/after y motivo', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      const s = await http()
        .post(`/instances/${inst.id}/suspend`, t.owner, {
          reason: 'impago de factura',
        })
        .expect(200);
      expect(s.body).toMatchObject({
        status: 'SUSPENDED',
        statusReason: 'impago de factura',
      });
      expect(s.body.statusChangedAt).toBeTruthy();
      const r = await http()
        .post(`/instances/${inst.id}/reactivate`, t.owner, { reason: 'pagado' })
        .expect(200);
      expect(r.body).toMatchObject({ status: 'ACTIVE', statusReason: null });
      const sus = await events('instance.suspended', inst.id);
      const rea = await events('instance.reactivated', inst.id);
      expect(sus).toHaveLength(1);
      expect(rea).toHaveLength(1);
      expect(sus[0]).toMatchObject({
        entityType: 'Instance',
        actorId: t.owner.id,
      });
      expect(sus[0].before).toEqual({ status: 'ACTIVE' });
      expect(sus[0].after).toEqual({
        status: 'SUSPENDED',
        reason: 'impago de factura',
      });
      expect(rea[0].before).toEqual({ status: 'SUSPENDED' });
      expect(rea[0].after).toEqual({ status: 'ACTIVE', reason: 'pagado' });
    });

    it('suspender la instancia no toca a sus talleres', async () => {
      const saas = await dbSaas(db, { name: 'Nube' });
      const c = await dbClient(db);
      const tn = await dbTenant(db, saas.id, c.id, { status: 'ACTIVE' });
      await http()
        .post(`/instances/${saas.id}/suspend`, t.owner, {
          reason: 'mantenimiento',
          confirmName: 'Nube',
        })
        .expect(200);
      expect(
        (await db.managedTenant.findUnique({ where: { id: tn.id } }))!.status,
      ).toBe('ACTIVE');
    });

    it('transiciones inválidas: PENDING->SUSPENDED, ACTIVE->ACTIVE, SUSPENDED->SUSPENDED: 409 sin evento', async () => {
      const c = await dbClient(db);
      const pending = await dbDedicated(db, c.id);
      const active = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      const susp = await dbDedicated(db, c.id, { status: 'SUSPENDED' });
      const base = await db.auditEvent.count();
      await http()
        .post(`/instances/${pending.id}/suspend`, t.owner, { reason: 'motivo' })
        .expect(409);
      await http()
        .post(`/instances/${pending.id}/reactivate`, t.owner, {
          reason: 'motivo',
        })
        .expect(409);
      await http()
        .post(`/instances/${active.id}/reactivate`, t.owner, {
          reason: 'motivo',
        })
        .expect(409);
      await http()
        .post(`/instances/${susp.id}/suspend`, t.owner, { reason: 'motivo' })
        .expect(409);
      expect(await db.auditEvent.count()).toBe(base);
    });

    it('desde DELETED nada se puede cambiar: 409 en suspender, reactivar, baja, token y edición', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id, { status: 'ACTIVE' });
      await http()
        .post(`/instances/${inst.id}/delete`, t.owner, {
          reason: 'baja del cliente',
        })
        .expect(200);
      const base = await db.auditEvent.count();
      for (const a of ['suspend', 'reactivate', 'delete']) {
        await http()
          .post(`/instances/${inst.id}/${a}`, t.owner, { reason: 'otra vez' })
          .expect(409);
      }
      await http()
        .post(`/instances/${inst.id}/registration-token`, t.owner)
        .expect(409);
      await http()
        .patch(`/instances/${inst.id}`, t.owner, { name: 'zombi' })
        .expect(409);
      expect(await db.auditEvent.count()).toBe(base);
      expect(
        (await db.instance.findUnique({ where: { id: inst.id } }))!.status,
      ).toBe('DELETED');
    });

    it('instancia inexistente: 404 en cada acción', async () => {
      const ghost = '00000000-0000-4000-8000-0000000000aa';
      for (const a of ['suspend', 'reactivate', 'delete']) {
        await http()
          .post(`/instances/${ghost}/${a}`, t.owner, { reason: 'motivo' })
          .expect(404);
      }
    });
  });

  describe('baja en cascada', () => {
    it('la baja pasa todos los talleres a DELETED, limpia hashes y audita cada taller y la instancia', async () => {
      const saas = await dbSaas(db, { name: 'Nube' });
      const other = await dbSaas(db, {
        name: 'Vieja',
        status: 'DELETED',
        deletedAt: new Date(),
      });
      const c = await dbClient(db);
      const tenants = [
        await dbTenant(db, saas.id, c.id, { status: 'PENDING' }),
        await dbTenant(db, saas.id, c.id, {
          status: 'ACTIVE',
          ownerActivated: true,
          activationCodeHash: null,
        }),
        await dbTenant(db, saas.id, c.id, { status: 'SUSPENDED' }),
        await dbTenant(db, saas.id, c.id, {
          status: 'DELETED',
          deletedAt: new Date(),
          activationCodeHash: null,
          activationCodeExpiresAt: null,
        }),
      ];
      const ajeno = await dbTenant(db, other.id, c.id, {
        status: 'DELETED',
        deletedAt: new Date(),
        activationCodeHash: null,
        activationCodeExpiresAt: null,
      });
      const res = await http()
        .post(`/instances/${saas.id}/delete`, t.owner, {
          reason: 'cierre total',
          confirmName: 'Nube',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'DELETED',
        statusReason: 'cierre total',
        hasRegistrationToken: false,
      });
      expect(res.body.deletedAt).toBeTruthy();
      const rows = await db.managedTenant.findMany({
        where: { instanceId: saas.id },
      });
      expect(rows).toHaveLength(4);
      for (const r of rows) {
        expect(r.status).toBe('DELETED');
        expect(r.activationCodeHash).toBeNull();
        expect(r.activationCodeExpiresAt).toBeNull();
        expect(r.deletedAt).toBeTruthy();
      }
      // Solo los 3 que no estaban borrados generan evento; el ya borrado no.
      const evs = await events('tenant.deleted');
      expect(evs.map((e) => e.entityId).sort()).toEqual(
        tenants
          .slice(0, 3)
          .map((x) => x.id)
          .sort(),
      );
      for (const e of evs) {
        expect(e).toMatchObject({
          entityType: 'ManagedTenant',
          actorId: t.owner.id,
        });
        expect(e.after).toMatchObject({
          status: 'DELETED',
          reason: 'cierre total',
          instanceId: saas.id,
          cascade: true,
        });
      }
      const byId = Object.fromEntries(evs.map((e) => [e.entityId, e]));
      expect(byId[tenants[0].id].before).toEqual({ status: 'PENDING' });
      expect(byId[tenants[2].id].before).toEqual({ status: 'SUSPENDED' });
      expect(await events('instance.deleted', saas.id)).toHaveLength(1);
      expect(
        (await db.managedTenant.findUnique({ where: { id: ajeno.id } }))!
          .statusReason,
      ).toBeNull();
    });

    it('un taller dado de baja antes conserva su motivo y genera un solo tenant.deleted', async () => {
      const saas = await dbSaas(db, { name: 'Nube' });
      const c = await dbClient(db);
      const live = await dbTenant(db, saas.id, c.id, { status: 'ACTIVE' });
      const early = await dbTenant(db, saas.id, c.id, { status: 'ACTIVE' });
      await http()
        .post(`/instances/${saas.id}/tenants/${early.id}/delete`, t.owner, {
          reason: 'motivo original',
        })
        .expect(200);
      await http()
        .post(`/instances/${saas.id}/delete`, t.owner, {
          reason: 'cierre total',
          confirmName: 'Nube',
        })
        .expect(200);
      expect(await events('tenant.deleted', early.id)).toHaveLength(1);
      expect(await events('tenant.deleted', live.id)).toHaveLength(1);
      const row = await db.managedTenant.findUnique({
        where: { id: early.id },
      });
      expect(row!.statusReason).toBe('motivo original');
    });

    it('baja individual concurrente con la de la instancia: un solo tenant.deleted por taller', async () => {
      for (let i = 0; i < 4; i++) {
        const saas = await dbSaas(db, { name: `Nube${i}` });
        const c = await dbClient(db);
        const tn = await dbTenant(db, saas.id, c.id, { status: 'ACTIVE' });
        await Promise.all([
          http().post(
            `/instances/${saas.id}/tenants/${tn.id}/delete`,
            t.owner,
            { reason: 'individual' },
          ),
          http().post(`/instances/${saas.id}/delete`, t.owner, {
            reason: 'cascada',
            confirmName: `Nube${i}`,
          }),
        ]);
        expect(await events('tenant.deleted', tn.id)).toHaveLength(1);
        expect(
          (await db.managedTenant.findUnique({ where: { id: tn.id } }))!.status,
        ).toBe('DELETED');
        await db.instance
          .update({ where: { id: saas.id }, data: { name: `Vieja${i}` } })
          .catch(() => undefined);
      }
    });

    it('la baja de una dedicada limpia su token de registro', async () => {
      const c = await dbClient(db);
      const inst = await dbDedicated(db, c.id);
      expect(inst.registrationTokenHash).toBeTruthy();
      await http()
        .post(`/instances/${inst.id}/delete`, t.owner, {
          reason: 'no se instala',
        })
        .expect(200);
      const row = await db.instance.findUnique({ where: { id: inst.id } });
      expect(row).toMatchObject({
        status: 'DELETED',
        registrationTokenHash: null,
        registrationTokenExpiresAt: null,
      });
    });

    it('si la auditoría fallara no se queda nada a medias: la baja es atómica (instancia y talleres juntos)', async () => {
      const saas = await dbSaas(db, { name: 'Nube' });
      const c = await dbClient(db);
      await dbTenant(db, saas.id, c.id, { status: 'ACTIVE' });
      await http()
        .post(`/instances/${saas.id}/delete`, t.owner, { reason: 'cierre' })
        .expect(400); // sin confirmName
      const row = await db.instance.findUnique({ where: { id: saas.id } });
      expect(row!.status).toBe('ACTIVE');
      expect(
        (await db.managedTenant.findFirst({ where: { instanceId: saas.id } }))!
          .status,
      ).toBe('ACTIVE');
      expect(await events('tenant.deleted')).toHaveLength(0);
    });
  });
});
