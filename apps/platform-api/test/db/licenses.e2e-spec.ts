import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import { TestUser } from './support/fixtures';
import { call } from './support/http';
import {
  GHOST,
  planByCode,
  seedLicense,
  setDefaultPlan,
} from './support/licenses';
import {
  allKeys,
  dbClient,
  dbDedicated,
  dbSaas,
  dbTenant,
  Team,
  team,
} from './support/platform';

describe('licencias y licencia automática (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let t: Team;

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

  const send = (
    method: 'get' | 'post' | 'put',
    path: string,
    user: TestUser,
    body?: unknown,
  ) => call(app, method, path, { cookie: user.cookie, body });
  const audits = (action: string) =>
    db.auditEvent.findMany({
      where: { action },
      orderBy: { createdAt: 'asc' },
    });

  /** Dedicada con cliente + taller de la SaaS activo y con cliente. */
  async function world() {
    const client = await dbClient(db);
    const ded = await dbDedicated(db, client.id);
    const saas = await dbSaas(db);
    const tenant = await dbTenant(db, saas.id, client.id, { status: 'ACTIVE' });
    const base = await planByCode(db, 'BASE');
    const comp = await planByCode(db, 'COMPLETO');
    return { client, ded, saas, tenant, base, comp };
  }
  const body = (
    planId: string,
    featureOverrides = {},
    reason = 'Alta de prueba',
  ) => ({
    planId,
    featureOverrides,
    reason,
  });
  const dedPath = (id: string) => `/instances/${id}/license`;
  const tenPath = (inst: string, id: string) =>
    `/instances/${inst}/tenants/${id}/license`;

  describe('matriz OWNER/SUPPORT', () => {
    it('GET: ambos roles leen, ambas rutas', async () => {
      const w = await world();
      for (const u of [t.owner, t.support]) {
        const a = await send('get', dedPath(w.ded.id), u).expect(200);
        expect(a.body).toEqual({
          eligible: true,
          ineligibleReason: null,
          license: null,
        });
        await send('get', tenPath(w.saas.id, w.tenant.id), u).expect(200);
      }
      await call(app, 'get', dedPath(w.ded.id)).expect(401);
    });

    it('PUT: SUPPORT 403, OWNER sin reauth 403 REAUTH_REQUIRED, sin escribir nada', async () => {
      const w = await world();
      for (const path of [dedPath(w.ded.id), tenPath(w.saas.id, w.tenant.id)]) {
        await send('put', path, t.support, body(w.base.id)).expect(403);
        const res = await send('put', path, t.ownerNoReauth, body(w.base.id));
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('REAUTH_REQUIRED');
      }
      expect(await db.license.count()).toBe(0);
      expect(await audits('license.created')).toHaveLength(0);
    });

    it('PUT sin CSRF da 403 y no escribe', async () => {
      const w = await world();
      await call(app, 'put', dedPath(w.ded.id), {
        cookie: t.owner.cookie,
        body: body(w.base.id),
        csrf: false,
      }).expect(403);
      expect(await db.license.count()).toBe(0);
    });
  });

  describe('alta y cambio', () => {
    it('crea la de una dedicada: 200, clientId del padre, auditada con motivo', async () => {
      const w = await world();
      const res = await send(
        'put',
        dedPath(w.ded.id),
        t.owner,
        body(w.comp.id, { aiEstimation: false }, 'Pacto comercial'),
      ).expect(200);
      expect(res.body.eligible).toBe(true);
      expect(res.body.license).toMatchObject({
        scope: 'INSTANCE',
        plan: { code: 'COMPLETO', active: true },
        featureOverrides: { aiEstimation: false },
        features: {
          plateLookup: { value: true, source: 'plan' },
          aiEstimation: { value: false, source: 'override' },
        },
      });
      const row = await db.license.findUniqueOrThrow({
        where: { instanceId: w.ded.id },
      });
      expect(row).toMatchObject({
        scope: 'INSTANCE',
        tenantId: null,
        clientId: w.client.id,
      });
      const [ev] = await audits('license.created');
      expect(ev).toMatchObject({
        actorId: t.owner.id,
        entityType: 'License',
        entityId: row.id,
        after: {
          scope: 'INSTANCE',
          instanceId: w.ded.id,
          clientId: w.client.id,
          plan: 'COMPLETO',
          featureOverrides: { aiEstimation: false },
          reason: 'Pacto comercial',
        },
      });
      expect(ev.after).not.toHaveProperty('automatic');
    });

    it('crea la de un taller; clientId es el del taller, no el de la instancia ni el del cuerpo', async () => {
      const w = await world();
      const other = await dbClient(db);
      await send('put', tenPath(w.saas.id, w.tenant.id), t.owner, {
        ...body(w.base.id),
        clientId: other.id,
      }).expect(400);
      expect(await db.license.count()).toBe(0);
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.base.id),
      ).expect(200);
      const row = await db.license.findUniqueOrThrow({
        where: { tenantId: w.tenant.id },
      });
      expect(row).toMatchObject({
        scope: 'TENANT',
        instanceId: null,
        clientId: w.client.id,
      });
    });

    it('la vista trae todas las claves con su origen y ningún hash, clave ni JWS', async () => {
      const w = await world();
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.base.id, { plateLookup: true }),
      ).expect(200);
      const res = await send(
        'get',
        tenPath(w.saas.id, w.tenant.id),
        t.support,
      ).expect(200);
      expect(res.body.license.features).toEqual({
        plateLookup: { value: true, source: 'override' },
        aiEstimation: { value: false, source: 'plan' },
        voiceAi: { value: false, source: 'plan' },
        fluidsLookup: { value: false, source: 'plan' },
      });
      const keys = allKeys(res.body);
      expect(keys.filter((k) => /hash|key|jws|token|secret/i.test(k))).toEqual(
        [],
      );
      expect(JSON.stringify(res.body)).not.toMatch(/eyJ/);
    });

    it('PUT sustituye la licencia entera: {} hereda todo; cambiar de plan; idempotente sin evento', async () => {
      const w = await world();
      const path = dedPath(w.ded.id);
      await send(
        'put',
        path,
        t.owner,
        body(w.base.id, { plateLookup: true }),
      ).expect(200);
      const same = await send(
        'put',
        path,
        t.owner,
        body(w.base.id, { plateLookup: true }, 'Otra vez'),
      ).expect(200);
      expect(same.body.license.featureOverrides).toEqual({ plateLookup: true });
      expect(await audits('license.updated')).toHaveLength(0);

      const cleared = await send('put', path, t.owner, body(w.base.id)).expect(
        200,
      );
      expect(cleared.body.license.featureOverrides).toEqual({});
      const swapped = await send(
        'put',
        path,
        t.owner,
        body(w.comp.id, {}, 'Sube de plan'),
      ).expect(200);
      expect(swapped.body.license.plan.code).toBe('COMPLETO');
      expect(await db.license.count()).toBe(1);

      const events = await audits('license.updated');
      expect(events).toHaveLength(2);
      expect(events[0]).toMatchObject({
        before: { plan: 'BASE', featureOverrides: { plateLookup: true } },
        after: { plan: 'BASE', featureOverrides: {}, reason: 'Alta de prueba' },
      });
      expect(events[1]).toMatchObject({
        before: { plan: 'BASE', featureOverrides: {} },
        after: { plan: 'COMPLETO', reason: 'Sube de plan' },
      });
    });

    it('validación: clave desconocida, no booleano, motivo corto, plan inexistente, uuid malo, extra', async () => {
      const w = await world();
      const path = dedPath(w.ded.id);
      const bad = [
        body(w.base.id, { inventada: true }),
        body(w.base.id, { plateLookup: 'si' }),
        body(w.base.id, { plateLookup: null }),
        { ...body(w.base.id), featureOverrides: [] },
        { ...body(w.base.id), featureOverrides: undefined },
        body(w.base.id, {}, 'ab'),
        body(w.base.id, {}, 'x'.repeat(501)),
        { planId: w.base.id, featureOverrides: {} },
        { ...body(w.base.id), extra: 1 },
        body('no-uuid'),
      ];
      for (const b of bad) await send('put', path, t.owner, b).expect(400);
      const missing = await send('put', path, t.owner, body(GHOST)).expect(400);
      expect(missing.body.message).toBe('El plan indicado no existe.');
      expect(await db.license.count()).toBe(0);
    });

    it('una clave __proto__ no contamina nada ni se guarda como override', async () => {
      const w = await world();
      const res = await call(app, 'put', dedPath(w.ded.id), {
        cookie: t.owner.cookie,
        body: JSON.parse(
          `{"planId":"${w.base.id}","featureOverrides":{"__proto__":{"plateLookup":true}},"reason":"abc"}`,
        ),
      });
      expect([200, 400]).toContain(res.status);
      expect(({} as any).plateLookup).toBeUndefined();
      const rows = await db.license.findMany();
      for (const r of rows) expect(r.featureOverrides).toEqual({});
    });

    it('dos altas simultáneas: una gana y la otra da 409, una sola licencia', async () => {
      const w = await world();
      // Un bloqueo externo frena los INSERT en License: las dos peticiones leen "sin licencia",
      // llegan juntas al INSERT y chocan con el índice único (carrera determinista).
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      let locked!: () => void;
      const lockTaken = new Promise<void>((r) => (locked = r));
      const holder = db.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe('LOCK TABLE "License" IN SHARE MODE');
          locked();
          await sleep(2000);
        },
        { timeout: 15000 },
      );
      await lockTaken;
      const reqs = [1, 2].map(() =>
        send('put', tenPath(w.saas.id, w.tenant.id), t.owner, body(w.base.id)),
      );
      const pending = Promise.all(reqs.map((r) => r.then((x) => x)));
      await holder;
      const rs = await pending;
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(rs.find((r) => r.status === 409)!.body.message).toMatch(
        /Ya existe una licencia/,
      );
      expect(await db.license.count()).toBe(1);
      expect(await audits('license.created')).toHaveLength(1);
    });
  });

  describe('PUT concurrentes sobre la misma licencia', () => {
    it('el segundo PUT lee la licencia ya cambiada: no la devuelve a un plan desactivado y audita el before real', async () => {
      const w = await world();
      const one = await db.plan.create({
        data: { code: 'P_UNO', name: 'Uno', features: [] },
      });
      const lic = await seedLicense(
        db,
        { instanceId: w.ded.id, clientId: w.client.id },
        'P_UNO',
      );
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      let locked!: () => void;
      const lockTaken = new Promise<void>((r) => (locked = r));
      // Otra conexión toma la licencia y el plan, y mientras el PUT espera cambia la licencia
      // a BASE y desactiva P_UNO. Sin leer `current` con FOR UPDATE, el PUT veía la licencia
      // en P_UNO y se saltaba la comprobación de plan activo.
      const holder = db.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe(
            `SELECT 1 FROM "License" WHERE "id" = '${lic.id}' FOR UPDATE`,
          );
          await tx.$executeRawUnsafe(
            `SELECT 1 FROM "Plan" WHERE "id" = '${one.id}' FOR UPDATE`,
          );
          locked();
          await sleep(1000);
          await tx.license.update({
            where: { id: lic.id },
            data: { planId: w.base.id },
          });
          await tx.plan.update({
            where: { id: one.id },
            data: { active: false },
          });
        },
        { timeout: 15000 },
      );
      await lockTaken;
      const pending = send(
        'put',
        dedPath(w.ded.id),
        t.owner,
        body(one.id, { aiEstimation: true }),
      ).then((r) => r);
      await holder;
      const res = await pending;
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/desactivado/);
      const after = await db.license.findUniqueOrThrow({
        where: { id: lic.id },
      });
      expect(after.planId).toBe(w.base.id);
      expect(await audits('license.updated')).toHaveLength(0);
    });
  });

  describe('quién puede tener licencia', () => {
    it('taller de otra instancia por ruta ajena: 404 (GET y PUT), sin escribir', async () => {
      const w = await world();
      const client2 = await dbClient(db);
      const other = await dbDedicated(db, client2.id);
      await send('get', tenPath(other.id, w.tenant.id), t.owner).expect(404);
      await send(
        'put',
        tenPath(other.id, w.tenant.id),
        t.owner,
        body(w.base.id),
      ).expect(404);
      await send(
        'put',
        tenPath(GHOST, w.tenant.id),
        t.owner,
        body(w.base.id),
      ).expect(404);
      await send(
        'put',
        tenPath(w.saas.id, GHOST),
        t.owner,
        body(w.base.id),
      ).expect(404);
      await send('put', dedPath(GHOST), t.owner, body(w.base.id)).expect(404);
      expect(await db.license.count()).toBe(0);
    });

    it('un ADOPTED sin cliente: GET no elegible y PUT 409', async () => {
      const w = await world();
      const adopted = await dbTenant(db, w.saas.id, null, {
        status: 'ADOPTED',
        activationCodeHash: null,
      });
      const g = await send(
        'get',
        tenPath(w.saas.id, adopted.id),
        t.owner,
      ).expect(200);
      expect(g.body).toMatchObject({
        eligible: false,
        ineligibleReason: 'Asigna primero el taller a un cliente.',
      });
      const res = await send(
        'put',
        tenPath(w.saas.id, adopted.id),
        t.owner,
        body(w.base.id),
      ).expect(409);
      expect(res.body.message).toBe('Asigna primero el taller a un cliente.');
      expect(await db.license.count()).toBe(0);
    });

    it('la instancia SaaS por /instances/:id/license: 409', async () => {
      const w = await world();
      const g = await send('get', dedPath(w.saas.id), t.owner).expect(200);
      expect(g.body.eligible).toBe(false);
      expect(g.body.ineligibleReason).toMatch(/SaaS no tiene licencia/);
      await send('put', dedPath(w.saas.id), t.owner, body(w.base.id)).expect(
        409,
      );
      expect(await db.license.count()).toBe(0);
    });

    it('una instancia DELETED: 409 (instancia y taller de ella)', async () => {
      const w = await world();
      await db.instance.update({
        where: { id: w.ded.id },
        data: { status: 'DELETED' },
      });
      const res = await send(
        'put',
        dedPath(w.ded.id),
        t.owner,
        body(w.base.id),
      ).expect(409);
      expect(res.body.message).toBe('La instancia está dada de baja.');
      await db.instance.update({
        where: { id: w.saas.id },
        data: { status: 'DELETED' },
      });
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.base.id),
      ).expect(409);
      expect(await db.license.count()).toBe(0);
    });

    it('un taller de una dedicada: 409 "usa la licencia de la instancia"', async () => {
      const w = await world();
      const inDed = await dbTenant(db, w.ded.id, w.client.id, {
        status: 'ACTIVE',
      });
      const res = await send(
        'put',
        tenPath(w.ded.id, inDed.id),
        t.owner,
        body(w.base.id),
      ).expect(409);
      expect(res.body.message).toBe(
        'Este taller usa la licencia de la instancia dedicada.',
      );
    });

    it('taller DELETED: PUT 409 pero GET muestra su licencia con eligible false', async () => {
      const w = await world();
      await seedLicense(db, { tenantId: w.tenant.id, clientId: w.client.id });
      await db.managedTenant.update({
        where: { id: w.tenant.id },
        data: { status: 'DELETED' },
      });
      const g = await send(
        'get',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
      ).expect(200);
      expect(g.body).toMatchObject({
        eligible: false,
        ineligibleReason: 'El taller está dado de baja.',
        license: { plan: { code: 'BASE' } },
      });
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.comp.id),
      ).expect(409);
    });
  });

  describe('plan desactivado: congelado', () => {
    it('no admite licencias nuevas ni cambios hacia él; la que lo tiene sigue y cambia sus sobrescrituras', async () => {
      const w = await world();
      const otherTenant = await dbTenant(db, w.saas.id, w.client.id, {
        status: 'ACTIVE',
      });
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.comp.id),
      ).expect(200);
      await send('post', `/plans/${w.comp.id}/deactivate`, t.owner).expect(200);

      // sigue con él y cambia sobrescrituras
      const keep = await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.comp.id, { aiEstimation: false }),
      ).expect(200);
      expect(keep.body.license.plan).toMatchObject({
        code: 'COMPLETO',
        active: false,
      });
      expect(keep.body.license.featureOverrides).toEqual({
        aiEstimation: false,
      });

      // licencia nueva con el inactivo: 409
      const fresh = await send(
        'put',
        tenPath(w.saas.id, otherTenant.id),
        t.owner,
        body(w.comp.id),
      ).expect(409);
      expect(fresh.body.message).toMatch(/desactivado/);
      expect(await db.license.count()).toBe(1);

      // salir y volver al inactivo: la vuelta da 409
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.base.id),
      ).expect(200);
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.comp.id),
      ).expect(409);
      expect(
        (
          await db.license.findUniqueOrThrow({
            where: { tenantId: w.tenant.id },
          })
        ).planId,
      ).toBe(w.base.id);
    });

    it('la licencia automática con un plan inactivo da 409 y no crea la instancia', async () => {
      const w = await world();
      await send('post', `/plans/${w.comp.id}/deactivate`, t.owner).expect(200);
      await send('post', '/instances', t.owner, {
        name: 'Nueva',
        clientId: w.client.id,
        planId: w.comp.id,
      }).expect(409);
      expect(await db.instance.count({ where: { name: 'Nueva' } })).toBe(0);
    });
  });

  describe('licencia automática en las altas', () => {
    const newDedicated = (user: TestUser, clientId: string, planId?: string) =>
      send('post', '/instances', user, { name: 'Nueva', clientId, planId });
    const newTenant = (
      user: TestUser,
      instanceId: string,
      clientId: string,
      planId?: string,
    ) =>
      send('post', `/instances/${instanceId}/tenants`, user, {
        name: 'Taller alta',
        clientId,
        ownerEmail: 'nuevo@example.com',
        planId,
      });
    const assign = (
      user: TestUser,
      instanceId: string,
      id: string,
      clientId: string,
      planId?: string,
    ) =>
      send('post', `/instances/${instanceId}/tenants/${id}/assign`, user, {
        name: 'Asignado',
        clientId,
        planId,
      });
    const adopted = (instanceId: string) =>
      dbTenant(db, instanceId, null, {
        status: 'ADOPTED',
        activationCodeHash: null,
      });

    it('sin plan predeterminado no se crea licencia en ninguna de las 3 altas', async () => {
      const w = await world();
      const a = await newDedicated(t.support, w.client.id).expect(201);
      expect(a.body.license).toBeNull();
      const b = await newTenant(t.support, w.saas.id, w.client.id).expect(201);
      expect(b.body.license).toBeNull();
      const ad = await adopted(w.saas.id);
      const c = await assign(t.support, w.saas.id, ad.id, w.client.id).expect(
        200,
      );
      expect(c.body.license).toBeNull();
      expect(await db.license.count()).toBe(0);
      expect(await audits('license.created')).toHaveLength(0);
    });

    it('con predeterminado se crea en las 3 altas y queda auditada con automatic: true', async () => {
      const w = await world();
      await setDefaultPlan(db, 'BASE');
      const a = await newDedicated(t.support, w.client.id).expect(201);
      const b = await newTenant(t.support, w.saas.id, w.client.id).expect(201);
      const ad = await adopted(w.saas.id);
      const c = await assign(t.support, w.saas.id, ad.id, w.client.id).expect(
        200,
      );
      for (const r of [a, b, c]) {
        expect(r.body.license).toMatchObject({ planCode: 'BASE' });
        expect(r.body.license.id).toEqual(expect.any(String));
      }
      const rows = await db.license.findMany();
      expect(rows).toHaveLength(3);
      expect(rows.every((r) => r.clientId === w.client.id)).toBe(true);
      expect(rows.map((r) => r.scope).sort()).toEqual([
        'INSTANCE',
        'TENANT',
        'TENANT',
      ]);
      const events = await audits('license.created');
      expect(events).toHaveLength(3);
      for (const ev of events) {
        expect(ev.actorId).toBe(t.support.id);
        expect(ev.after).toMatchObject({
          plan: 'BASE',
          automatic: true,
          featureOverrides: {},
        });
      }
    });

    it('SUPPORT puede mandar el planId del predeterminado', async () => {
      const w = await world();
      await setDefaultPlan(db, 'BASE');
      const res = await newDedicated(t.support, w.client.id, w.base.id).expect(
        201,
      );
      expect(res.body.license.planCode).toBe('BASE');
    });

    it('SUPPORT con otro planId: 403 y el alta no se crea (rollback) en las 3 altas', async () => {
      const w = await world();
      await setDefaultPlan(db, 'BASE');
      const ad = await adopted(w.saas.id);
      const rs = [
        await newDedicated(t.support, w.client.id, w.comp.id),
        await newTenant(t.support, w.saas.id, w.client.id, w.comp.id),
        await assign(t.support, w.saas.id, ad.id, w.client.id, w.comp.id),
      ];
      for (const r of rs) {
        expect(r.status).toBe(403);
        expect(r.body.message).toBe(
          'Solo el propietario puede elegir un plan distinto del predeterminado.',
        );
      }
      expect(await db.instance.count({ where: { name: 'Nueva' } })).toBe(0);
      expect(
        await db.managedTenant.count({ where: { name: 'Taller alta' } }),
      ).toBe(0);
      const still = await db.managedTenant.findUniqueOrThrow({
        where: { id: ad.id },
      });
      expect(still).toMatchObject({ status: 'ADOPTED', clientId: null });
      expect(await db.license.count()).toBe(0);
      expect(await audits('instance.created')).toHaveLength(0);
      expect(await audits('tenant.created')).toHaveLength(0);
      expect(await audits('tenant.assigned')).toHaveLength(0);
    });

    it('SUPPORT con planId y SIN predeterminado: también 403', async () => {
      const w = await world();
      await newDedicated(t.support, w.client.id, w.base.id).expect(403);
      expect(await db.instance.count({ where: { name: 'Nueva' } })).toBe(0);
    });

    it('OWNER sin reauth con otro planId: 403 REAUTH_REQUIRED y rollback; con reauth, 201', async () => {
      const w = await world();
      await setDefaultPlan(db, 'BASE');
      const ad = await adopted(w.saas.id);
      const rs = [
        await newDedicated(t.ownerNoReauth, w.client.id, w.comp.id),
        await newTenant(t.ownerNoReauth, w.saas.id, w.client.id, w.comp.id),
        await assign(t.ownerNoReauth, w.saas.id, ad.id, w.client.id, w.comp.id),
      ];
      for (const r of rs) {
        expect(r.status).toBe(403);
        expect(r.body.code).toBe('REAUTH_REQUIRED');
      }
      expect(await db.instance.count({ where: { name: 'Nueva' } })).toBe(0);
      expect(
        await db.managedTenant.count({ where: { name: 'Taller alta' } }),
      ).toBe(0);
      expect(
        (await db.managedTenant.findUniqueOrThrow({ where: { id: ad.id } }))
          .status,
      ).toBe('ADOPTED');
      expect(await db.license.count()).toBe(0);

      const ok = await newDedicated(t.owner, w.client.id, w.comp.id).expect(
        201,
      );
      expect(ok.body.license.planCode).toBe('COMPLETO');
    });

    it('OWNER sin reauth con el predeterminado o sin planId: no exige reauth', async () => {
      const w = await world();
      await setDefaultPlan(db, 'BASE');
      await newDedicated(t.ownerNoReauth, w.client.id).expect(201);
      await newTenant(
        t.ownerNoReauth,
        w.saas.id,
        w.client.id,
        w.base.id,
      ).expect(201);
    });

    it('planId inexistente 400, no uuid 400, y no crea nada', async () => {
      const w = await world();
      await newDedicated(t.owner, w.client.id, GHOST).expect(400);
      await newDedicated(t.owner, w.client.id, 'no-uuid').expect(400);
      expect(await db.instance.count({ where: { name: 'Nueva' } })).toBe(0);
    });

    it('asignar dentro de una dedicada no crea licencia de taller y el planId se ignora', async () => {
      const w = await world();
      await setDefaultPlan(db, 'BASE');
      const ad = await adopted(w.ded.id);
      const res = await assign(
        t.support,
        w.ded.id,
        ad.id,
        w.client.id,
        w.comp.id,
      );
      expect(res.status).toBe(200);
      expect(res.body.license).toBeNull();
      expect(res.body.status).toBe('ACTIVE');
      expect(await db.license.count()).toBe(0);
      expect(await audits('license.created')).toHaveLength(0);
    });
  });

  describe('overview.withoutLicense', () => {
    it('cuenta solo lo que podría tener licencia y no la tiene', async () => {
      const w = await world(); // ded sin licencia, tenant ACTIVE sin licencia
      const c2 = await dbClient(db);
      const dedOk = await dbDedicated(db, c2.id);
      await seedLicense(db, { instanceId: dedOk.id, clientId: c2.id });
      await dbDedicated(db, c2.id, { status: 'DELETED' });
      await dbTenant(db, w.saas.id, w.client.id, { status: 'PENDING' }); // cuenta
      await dbTenant(db, w.saas.id, w.client.id, { status: 'SUSPENDED' }); // cuenta
      await dbTenant(db, w.saas.id, null, { status: 'ADOPTED' }); // no
      await dbTenant(db, w.saas.id, w.client.id, { status: 'DELETED' }); // no
      await dbTenant(db, w.ded.id, w.client.id, { status: 'ACTIVE' }); // no (dedicada)
      const withLic = await dbTenant(db, w.saas.id, w.client.id, {
        status: 'ACTIVE',
      });
      await seedLicense(db, { tenantId: withLic.id, clientId: w.client.id });

      const res = await send('get', '/overview', t.support).expect(200);
      expect(res.body.withoutLicense).toEqual({
        dedicatedInstances: 1,
        saasTenants: 3,
      });
    });

    it('al crear la licencia baja el contador', async () => {
      const w = await world();
      const before = await send('get', '/overview', t.owner).expect(200);
      expect(before.body.withoutLicense).toEqual({
        dedicatedInstances: 1,
        saasTenants: 1,
      });
      await send('put', dedPath(w.ded.id), t.owner, body(w.base.id)).expect(
        200,
      );
      await send(
        'put',
        tenPath(w.saas.id, w.tenant.id),
        t.owner,
        body(w.base.id),
      ).expect(200);
      const after = await send('get', '/overview', t.owner).expect(200);
      expect(after.body.withoutLicense).toEqual({
        dedicatedInstances: 0,
        saasTenants: 0,
      });
    });
  });
});
