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
  hashCode,
  hashKeys,
  Team,
  team,
} from './support/platform';

const DAY = 86400_000;
const CODE = /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){5}$/;
const GHOST = '00000000-0000-4000-8000-0000000000aa';

describe('talleres gestionados (Postgres real)', () => {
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
  const base = async () => {
    const saas = await dbSaas(db, { name: 'Nube' });
    const client = await dbClient(db);
    return { saas, client, path: `/instances/${saas.id}/tenants` };
  };

  describe('alta (CU1)', () => {
    it('queda PENDING con platformRef uuid, email normalizado, código una vez, 7 días y solo hash en BD', async () => {
      const { client, path } = await base();
      const res = await http()
        .post(path, t.support, {
          name: 'Taller Uno',
          clientId: client.id,
          ownerEmail: '  Jefe@Taller.ES ',
        })
        .expect(201);
      const { tenant, secret } = res.body;
      expect(tenant).toMatchObject({
        status: 'PENDING',
        name: 'Taller Uno',
        ownerEmail: 'jefe@taller.es',
        ownerActivated: false,
        hasActivationCode: true,
        clientId: client.id,
      });
      expect(tenant.platformRef).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(hashKeys(res.body)).toEqual([]);
      expect(secret).toMatch(CODE);
      expect(secret.replace(/-/g, '').length * 5).toBeGreaterThanOrEqual(100);
      const row = (await db.managedTenant.findUnique({
        where: { id: tenant.id },
      }))!;
      expect(row.activationCodeHash).toBe(hashCode(secret));
      expect(JSON.stringify(row)).not.toContain(secret);
      expect(
        Math.abs(row.activationCodeExpiresAt!.getTime() - Date.now() - 7 * DAY),
      ).toBeLessThan(10_000);
      const ev = await events('tenant.created', tenant.id);
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({
        entityType: 'ManagedTenant',
        actorId: t.support.id,
      });
      expect(ev[0].after).toMatchObject({
        instanceId: row.instanceId,
        clientId: client.id,
        name: 'Taller Uno',
        ownerEmail: 'jefe@taller.es',
      });
      const dump = JSON.stringify(ev[0]);
      expect(dump).not.toContain(secret);
      expect(dump).not.toContain(row.activationCodeHash!);
    });

    it('dos talleres reciben platformRef y códigos distintos', async () => {
      const { client, path } = await base();
      const a = await http()
        .post(path, t.owner, {
          name: 'A',
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(201);
      const b = await http()
        .post(path, t.owner, {
          name: 'B',
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(201);
      expect(a.body.tenant.platformRef).not.toBe(b.body.tenant.platformRef);
      expect(a.body.secret).not.toBe(b.body.secret);
    });

    it('en una instancia dedicada: 409 y no se crea nada', async () => {
      const client = await dbClient(db);
      const inst = await dbDedicated(db, client.id, { status: 'ACTIVE' });
      await http()
        .post(`/instances/${inst.id}/tenants`, t.owner, {
          name: 'X',
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(409);
      expect(await db.managedTenant.count()).toBe(0);
    });

    it('instancia inexistente: 404; SaaS suspendida o dada de baja: 409', async () => {
      const { client, saas, path } = await base();
      const body = { name: 'X', clientId: client.id, ownerEmail: 'a@x.es' };
      await http()
        .post(`/instances/${GHOST}/tenants`, t.owner, body)
        .expect(404);
      await db.instance.update({
        where: { id: saas.id },
        data: { status: 'SUSPENDED' },
      });
      await http().post(path, t.owner, body).expect(409);
      await db.instance.update({
        where: { id: saas.id },
        data: { status: 'DELETED', deletedAt: new Date() },
      });
      await http().post(path, t.owner, body).expect(409);
      expect(await db.managedTenant.count()).toBe(0);
    });

    it('SaaS en PENDING_REGISTRATION admite altas', async () => {
      const { client, saas, path } = await base();
      await db.instance.update({
        where: { id: saas.id },
        data: { status: 'PENDING_REGISTRATION' },
      });
      await http()
        .post(path, t.owner, {
          name: 'X',
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(201);
    });

    it('clientId inexistente, de un cliente DELETED, mal formado o ausente: rechazado', async () => {
      const { path } = await base();
      const gone = await dbClient(db, {
        status: 'DELETED',
        deletedAt: new Date(),
      });
      const ok = { name: 'X', ownerEmail: 'a@x.es' };
      await http()
        .post(path, t.owner, { ...ok, clientId: GHOST })
        .expect(400);
      await http()
        .post(path, t.owner, { ...ok, clientId: gone.id })
        .expect(400);
      await http()
        .post(path, t.owner, { ...ok, clientId: 'nope' })
        .expect(400);
      await http().post(path, t.owner, ok).expect(400);
      expect(await db.managedTenant.count()).toBe(0);
    });

    it('validación: nombre, email, caracteres de control, longitudes y campos extra: 400', async () => {
      const { client, path } = await base();
      const ok = { name: 'Taller', clientId: client.id, ownerEmail: 'a@x.es' };
      const bad: Record<string, unknown>[] = [
        { name: '' },
        { name: '  ' },
        { name: 'a'.repeat(121) },
        { name: 'x\u0000y' },
        { name: 'x\ny' },
        { name: 'evil\u202Ename' },
        { name: 'zero\u200Bwidth' },
        { name: 'c1\u0085ctl' },
        { name: 'bo\uFEFFm' },
        { ownerEmail: 'sin-arroba' },
        { ownerEmail: '' },
        { ownerEmail: `${'a'.repeat(250)}@x.es` },
        { ownerEmail: 5 },
        { status: 'ACTIVE' },
        { platformRef: GHOST },
        { ownerActivated: true },
        { instanceId: GHOST },
        { activationCodeHash: 'x' },
      ];
      for (const extra of bad) {
        const res = await http().post(path, t.owner, { ...ok, ...extra });
        expect([JSON.stringify(extra), res.status]).toEqual([
          JSON.stringify(extra),
          400,
        ]);
      }
      expect(await db.managedTenant.count()).toBe(0);
    });

    it('un nombre con HTML se acepta como texto', async () => {
      const { client, path } = await base();
      const res = await http()
        .post(path, t.owner, {
          name: `<b>${'a'.repeat(113)}</b>`,
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(201);
      expect(res.body.tenant.name.startsWith('<b>')).toBe(true);
    });
  });

  describe('matriz OWNER / SUPPORT', () => {
    it('SUPPORT ve, da de alta y edita; OWNER sin reauth también puede lo no sensible', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id);
      await http().get(path, t.support).expect(200);
      await http().get(`${path}/${tn.id}`, t.support).expect(200);
      await http()
        .patch(`${path}/${tn.id}`, t.support, { name: 'Renombrado' })
        .expect(200);
      await http()
        .post(path, t.ownerNoReauth, {
          name: 'N',
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(201);
    });

    it('SUPPORT: 403 en suspend, reactivate, delete y activation-code, sin cambios ni eventos', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id);
      const before = await db.auditEvent.count();
      for (const a of ['suspend', 'reactivate', 'delete']) {
        await http()
          .post(`${path}/${tn.id}/${a}`, t.support, { reason: 'por prueba' })
          .expect(403);
      }
      await http()
        .post(`${path}/${tn.id}/activation-code`, t.support)
        .expect(403);
      const row = await db.managedTenant.findUnique({ where: { id: tn.id } });
      expect(row).toMatchObject({
        status: 'PENDING',
        activationCodeHash: tn.activationCodeHash,
      });
      expect(await db.auditEvent.count()).toBe(before);
    });

    it('OWNER sin reauth: 403 REAUTH_REQUIRED en las cuatro acciones', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id);
      for (const a of ['suspend', 'reactivate', 'delete']) {
        const res = await http()
          .post(`${path}/${tn.id}/${a}`, t.ownerNoReauth, {
            reason: 'por prueba',
          })
          .expect(403);
        expect(res.body.code).toBe('REAUTH_REQUIRED');
      }
      const res = await http()
        .post(`${path}/${tn.id}/activation-code`, t.ownerNoReauth)
        .expect(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
      expect(
        (await db.managedTenant.findUnique({ where: { id: tn.id } }))!
          .activationCodeHash,
      ).toBe(tn.activationCodeHash);
    });

    it('sin X-Platform-Request: 403', async () => {
      const { client, path } = await base();
      await call(app, 'post', path, {
        cookie: t.owner.cookie,
        body: { name: 'X', clientId: client.id, ownerEmail: 'a@x.es' },
        csrf: false,
      }).expect(403);
    });
  });

  describe('ids cruzados', () => {
    it('un taller de otra instancia da 404 en ficha, edición y las cuatro acciones, y no se toca', async () => {
      const { client, saas } = await base();
      const ded = await dbDedicated(db, client.id, { status: 'ACTIVE' });
      const tn = await dbTenant(db, saas.id, client.id, { status: 'ACTIVE' });
      const wrong = `/instances/${ded.id}/tenants/${tn.id}`;
      await http().get(wrong, t.owner).expect(404);
      await http().patch(wrong, t.owner, { name: 'robado' }).expect(404);
      await http()
        .post(`${wrong}/suspend`, t.owner, { reason: 'por prueba' })
        .expect(404);
      await http()
        .post(`${wrong}/reactivate`, t.owner, { reason: 'por prueba' })
        .expect(404);
      await http()
        .post(`${wrong}/delete`, t.owner, { reason: 'por prueba' })
        .expect(404);
      await http().post(`${wrong}/activation-code`, t.owner).expect(404);
      const row = await db.managedTenant.findUnique({ where: { id: tn.id } });
      expect(row).toMatchObject({
        status: 'ACTIVE',
        name: tn.name,
        instanceId: saas.id,
      });
      const list = await http()
        .get(`/instances/${ded.id}/tenants`, t.owner)
        .expect(200);
      expect(list.body.items).toEqual([]);
    });

    it('instancia o taller inexistentes: 404; ids mal formados: 400', async () => {
      const { path } = await base();
      await http().get(`/instances/${GHOST}/tenants`, t.owner).expect(404);
      await http().get(`${path}/${GHOST}`, t.owner).expect(404);
      await http().get(`${path}/nope`, t.owner).expect(400);
      await http().get('/instances/nope/tenants', t.owner).expect(400);
    });
  });

  describe('código de activación', () => {
    it('regenerar invalida el anterior: el hash cambia, el viejo no corresponde al secreto nuevo y el audit no lleva secretos', async () => {
      const { client, path } = await base();
      const created = await http()
        .post(path, t.owner, {
          name: 'X',
          clientId: client.id,
          ownerEmail: 'a@x.es',
        })
        .expect(201);
      const id = created.body.tenant.id;
      const oldSecret = created.body.secret;
      const oldRow = (await db.managedTenant.findUnique({ where: { id } }))!;
      expect(oldRow.activationCodeHash).toBe(hashCode(oldSecret));
      const regen = await http()
        .post(`${path}/${id}/activation-code`, t.owner)
        .expect(200);
      expect(regen.body.secret).toMatch(CODE);
      expect(regen.body.secret).not.toBe(oldSecret);
      expect(hashKeys(regen.body)).toEqual([]);
      const row = (await db.managedTenant.findUnique({ where: { id } }))!;
      expect(row.activationCodeHash).not.toBe(oldRow.activationCodeHash);
      expect(row.activationCodeHash).toBe(hashCode(regen.body.secret));
      expect(row.activationCodeHash).not.toBe(hashCode(oldSecret));
      expect(
        Math.abs(row.activationCodeExpiresAt!.getTime() - Date.now() - 7 * DAY),
      ).toBeLessThan(10_000);
      const ev = await events('tenant.activation_code_issued', id);
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({
        entityType: 'ManagedTenant',
        actorId: t.owner.id,
      });
      const dump = JSON.stringify(ev[0]);
      expect(dump).not.toContain(regen.body.secret);
      expect(dump).not.toContain(row.activationCodeHash!);
      const sheet = await http().get(`${path}/${id}`, t.support).expect(200);
      expect(JSON.stringify(sheet.body)).not.toContain(regen.body.secret);
    });

    it('entropía: 20 códigos distintos de 24 caracteres base32 (120 bits)', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id);
      const seen = new Set<string>();
      for (let i = 0; i < 20; i++) {
        const r = await http()
          .post(`${path}/${tn.id}/activation-code`, t.owner)
          .expect(200);
        expect(r.body.secret.replace(/-/g, '')).toHaveLength(24);
        seen.add(r.body.secret);
      }
      expect(seen.size).toBe(20);
    });

    it('no regenerable con ownerActivated=true, aunque siga PENDING: 409 y el hash no cambia', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id, {
        status: 'PENDING',
        ownerActivated: true,
      });
      await http()
        .post(`${path}/${tn.id}/activation-code`, t.owner)
        .expect(409);
      expect(
        (await db.managedTenant.findUnique({ where: { id: tn.id } }))!
          .activationCodeHash,
      ).toBe(tn.activationCodeHash);
      expect(await events('tenant.activation_code_issued')).toHaveLength(0);
    });

    it.each(['ACTIVE', 'SUSPENDED', 'DELETED', 'ADOPTED'] as const)(
      'no regenerable en estado %s: 409',
      async (status) => {
        const { client, saas, path } = await base();
        const tn = await dbTenant(db, saas.id, client.id, {
          status,
          ...(status === 'DELETED'
            ? {
                deletedAt: new Date(),
                activationCodeHash: null,
                activationCodeExpiresAt: null,
              }
            : {}),
        });
        await http()
          .post(`${path}/${tn.id}/activation-code`, t.owner)
          .expect(409);
        expect(
          (await db.managedTenant.findUnique({ where: { id: tn.id } }))!
            .activationCodeHash,
        ).toBe(status === 'DELETED' ? null : tn.activationCodeHash);
        expect(await events('tenant.activation_code_issued')).toHaveLength(0);
      },
    );
  });

  describe('edición y transiciones', () => {
    it('editar solo cambia el nombre: audita before/after; campos extra o vacíos dan 400', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id, { name: 'Antes' });
      const res = await http()
        .patch(`${path}/${tn.id}`, t.support, { name: 'Despues' })
        .expect(200);
      expect(res.body.name).toBe('Despues');
      const ev = await events('tenant.updated', tn.id);
      expect(ev).toHaveLength(1);
      expect(ev[0].before).toEqual({ name: 'Antes' });
      expect(ev[0].after).toEqual({ name: 'Despues' });
      await http()
        .patch(`${path}/${tn.id}`, t.owner, {
          name: 'X',
          ownerEmail: 'otro@x.es',
        })
        .expect(400);
      await http()
        .patch(`${path}/${tn.id}`, t.owner, { ownerEmail: 'otro@x.es' })
        .expect(400);
      await http().patch(`${path}/${tn.id}`, t.owner, {}).expect(400);
      await http()
        .patch(`${path}/${tn.id}`, t.owner, { name: 'a'.repeat(121) })
        .expect(400);
    });

    it('suspender, reactivar y dar de baja: estado, motivo, auditoría con before/after; baja limpia el código', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id, {
        status: 'ACTIVE',
        ownerActivated: true,
      });
      const p = `${path}/${tn.id}`;
      const s = await http()
        .post(`${p}/suspend`, t.owner, { reason: 'impago' })
        .expect(200);
      expect(s.body).toMatchObject({
        status: 'SUSPENDED',
        statusReason: 'impago',
      });
      const r = await http()
        .post(`${p}/reactivate`, t.owner, { reason: 'pagado' })
        .expect(200);
      expect(r.body).toMatchObject({ status: 'ACTIVE', statusReason: null });
      const d = await http()
        .post(`${p}/delete`, t.owner, { reason: 'cierra el taller' })
        .expect(200);
      expect(d.body).toMatchObject({
        status: 'DELETED',
        statusReason: 'cierra el taller',
        hasActivationCode: false,
      });
      const sus = (await events('tenant.suspended', tn.id))[0];
      expect(sus).toMatchObject({
        entityType: 'ManagedTenant',
        actorId: t.owner.id,
      });
      expect(sus.before).toEqual({ status: 'ACTIVE' });
      expect(sus.after).toEqual({
        status: 'SUSPENDED',
        reason: 'impago',
        instanceId: saas.id,
      });
      expect(
        (await events('tenant.reactivated', tn.id))[0].after,
      ).toMatchObject({ status: 'ACTIVE', reason: 'pagado' });
      const del = await events('tenant.deleted', tn.id);
      expect(del).toHaveLength(1);
      expect(del[0].before).toEqual({ status: 'ACTIVE' });
      expect(del[0].after).toMatchObject({
        status: 'DELETED',
        reason: 'cierra el taller',
      });
    });

    it('la baja de un taller PENDING limpia el código y desde DELETED todo da 409', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id);
      const p = `${path}/${tn.id}`;
      await http()
        .post(`${p}/delete`, t.owner, { reason: 'creado por error' })
        .expect(200);
      const row = await db.managedTenant.findUnique({ where: { id: tn.id } });
      expect(row).toMatchObject({
        status: 'DELETED',
        activationCodeHash: null,
        activationCodeExpiresAt: null,
      });
      const count = await db.auditEvent.count();
      for (const a of ['suspend', 'reactivate', 'delete']) {
        await http()
          .post(`${p}/${a}`, t.owner, { reason: 'otra vez' })
          .expect(409);
      }
      await http().post(`${p}/activation-code`, t.owner).expect(409);
      await http().patch(p, t.owner, { name: 'zombi' }).expect(409);
      expect(await db.auditEvent.count()).toBe(count);
    });

    it('transiciones inválidas: PENDING->SUSPENDED, ACTIVE->ACTIVE: 409 sin evento', async () => {
      const { client, saas, path } = await base();
      const pending = await dbTenant(db, saas.id, client.id);
      const active = await dbTenant(db, saas.id, client.id, {
        status: 'ACTIVE',
      });
      const count = await db.auditEvent.count();
      await http()
        .post(`${path}/${pending.id}/suspend`, t.owner, { reason: 'motivo' })
        .expect(409);
      await http()
        .post(`${path}/${pending.id}/reactivate`, t.owner, { reason: 'motivo' })
        .expect(409);
      await http()
        .post(`${path}/${active.id}/reactivate`, t.owner, { reason: 'motivo' })
        .expect(409);
      expect(await db.auditEvent.count()).toBe(count);
    });

    it('el motivo es obligatorio también al reactivar; sin confirmName en talleres y campos extra dan 400', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id, {
        status: 'SUSPENDED',
      });
      const p = `${path}/${tn.id}`;
      await http().post(`${p}/reactivate`, t.owner, {}).expect(400);
      await http()
        .post(`${p}/reactivate`, t.owner, { reason: 'ab' })
        .expect(400);
      await http()
        .post(`${p}/reactivate`, t.owner, { reason: 'x'.repeat(501) })
        .expect(400);
      await http()
        .post(`${p}/delete`, t.owner, { reason: 'motivo', confirmName: 'Nube' })
        .expect(400);
      await http()
        .post(`${p}/delete`, t.owner, { reason: 'mal\u0000dato' })
        .expect(400);
      expect(
        (await db.managedTenant.findUnique({ where: { id: tn.id } }))!.status,
      ).toBe('SUSPENDED');
    });

    it('un taller ADOPTED solo puede darse de baja', async () => {
      const { client, saas, path } = await base();
      const tn = await dbTenant(db, saas.id, client.id, { status: 'ADOPTED' });
      await http()
        .post(`${path}/${tn.id}/suspend`, t.owner, { reason: 'motivo' })
        .expect(409);
      await http()
        .post(`${path}/${tn.id}/delete`, t.owner, { reason: 'motivo' })
        .expect(200);
    });
  });

  describe('listado', () => {
    it('filtra por estado y busca por nombre o email; estado y paginación se validan', async () => {
      const { client, saas, path } = await base();
      await dbTenant(db, saas.id, client.id, {
        name: 'Alfa',
        status: 'ACTIVE',
        ownerEmail: 'uno@x.es',
      });
      await dbTenant(db, saas.id, client.id, {
        name: 'Beta',
        ownerEmail: 'dos@x.es',
      });
      const names = async (q: Record<string, string | number>) =>
        (await http().get(path, t.support, q).expect(200)).body.items
          .map((i: any) => i.name)
          .sort();
      expect(await names({})).toEqual(['Alfa', 'Beta']);
      expect(await names({ status: 'ACTIVE' })).toEqual(['Alfa']);
      expect(await names({ search: 'DOS@' })).toEqual(['Beta']);
      expect(await names({ search: 'alf' })).toEqual(['Alfa']);
      await http().get(path, t.support, { status: 'X' }).expect(400);
      await http().get(path, t.support, { pageSize: 1000 }).expect(400);
      const page = await http()
        .get(path, t.support, { pageSize: 1, page: 2 })
        .expect(200);
      expect(page.body).toMatchObject({ total: 2, page: 2, pageSize: 1 });
    });
  });
});
