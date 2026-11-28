import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import { call } from './support/http';
import { dbClient, Team, team } from './support/platform';
import { planByCode, setDefaultPlan } from './support/licenses';

describe('planes /plans (Postgres real)', () => {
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
    method: 'get' | 'post' | 'patch',
    path: string,
    user: { cookie: string },
    body?: unknown,
  ) => call(app, method, path, { cookie: user.cookie, body });
  const create = (body: Record<string, unknown>, user = t.owner) =>
    send('post', '/plans', user, { name: 'Plan X', features: [], ...body });
  const seeded = (code: string) =>
    db.plan.findUniqueOrThrow({ where: { code } });
  const audits = (action: string) =>
    db.auditEvent.findMany({
      where: { action },
      orderBy: { createdAt: 'asc' },
    });

  describe('matriz de roles y reauth', () => {
    it('GET: OWNER y SUPPORT leen; sin sesión 401', async () => {
      const base = await seeded('BASE');
      for (const u of [t.owner, t.support]) {
        const list = await send('get', '/plans', u).expect(200);
        expect(list.body.map((p: any) => p.code)).toEqual(
          expect.arrayContaining(['BASE', 'COMPLETO']),
        );
        await send('get', `/plans/${base.id}`, u).expect(200);
      }
      await call(app, 'get', '/plans').expect(401);
    });

    it('SUPPORT no escribe: 403 en las 4 escrituras', async () => {
      const base = await seeded('BASE');
      await create({ code: 'NUEVO' }, t.support).expect(403);
      await send('patch', `/plans/${base.id}`, t.support, { name: 'x' }).expect(
        403,
      );
      await send('post', `/plans/${base.id}/deactivate`, t.support).expect(403);
      await send('post', `/plans/${base.id}/reactivate`, t.support).expect(403);
      expect(await db.plan.count()).toBe(2);
      expect((await seeded('BASE')).active).toBe(true);
    });

    it('OWNER sin reauth: 403 REAUTH_REQUIRED y no se escribe', async () => {
      const base = await seeded('BASE');
      const bodies = [
        await create({ code: 'NUEVO' }, t.ownerNoReauth),
        await send('patch', `/plans/${base.id}`, t.ownerNoReauth, {
          name: 'x',
        }),
        await send('post', `/plans/${base.id}/deactivate`, t.ownerNoReauth),
        await send('post', `/plans/${base.id}/reactivate`, t.ownerNoReauth),
      ];
      for (const r of bodies) {
        expect(r.status).toBe(403);
        expect(r.body.code).toBe('REAUTH_REQUIRED');
      }
      expect(await db.plan.count()).toBe(2);
      expect((await seeded('BASE')).name).toBe('Base');
    });

    it('GET /plans/:id: uuid inválido 400, inexistente 404', async () => {
      await send('get', '/plans/no-uuid', t.owner).expect(400);
      const res = await send(
        'get',
        '/plans/00000000-0000-4000-8000-000000000009',
        t.owner,
      ).expect(404);
      expect(res.body.message).toBe('Plan no encontrado.');
    });
  });

  describe('alta', () => {
    it('crea, normaliza el código a mayúsculas y audita', async () => {
      const res = await create({
        code: ' pro_2 ',
        name: 'Pro',
        features: ['plateLookup'],
        maxUsers: 5,
      }).expect(201);
      expect(res.body).toMatchObject({
        code: 'PRO_2',
        name: 'Pro',
        features: ['plateLookup'],
        maxUsers: 5,
        maxTenants: null,
        active: true,
        isDefault: false,
        licenseCount: 0,
      });
      const [ev] = await audits('plan.created');
      expect(ev).toMatchObject({
        actorId: t.owner.id,
        entityType: 'Plan',
        entityId: res.body.id,
        after: { code: 'PRO_2', features: ['plateLookup'], maxUsers: 5 },
      });
    });

    it.each(['A', 'X'.repeat(33), 'PLAN-1', 'PLAN 1', 'PLÁN', '', '<B>'])(
      'código inválido %j: 400',
      async (code) => {
        await create({ code }).expect(400);
        expect(await db.plan.count()).toBe(2);
      },
    );

    it('código repetido (también en minúsculas): 409 y sin cambios', async () => {
      const res = await create({ code: 'base' }).expect(409);
      expect(res.body.message).toBe('Ya existe un plan con ese código.');
      await create({ code: 'COMPLETO' }).expect(409);
      expect(await db.plan.count()).toBe(2);
    });

    it('feature fuera del catálogo, repetida, no array o propiedad extra: 400', async () => {
      await create({ code: 'F1', features: ['inventada'] }).expect(400);
      await create({
        code: 'F1',
        features: ['plateLookup', 'plateLookup'],
      }).expect(400);
      await create({ code: 'F1', features: 'plateLookup' }).expect(400);
      await create({ code: 'F1', extra: 1 }).expect(400);
      await create({ code: 'F1', name: '' }).expect(400);
      await create({ code: 'F1', name: 'x'.repeat(81) }).expect(400);
      expect(await db.plan.count()).toBe(2);
    });

    it('límites: 0, negativos, decimales y > 1.000.000 dan 400; 1 y 1.000.000 valen; null = sin límite', async () => {
      for (const v of [0, -1, 1.5, 1_000_001, '5']) {
        await create({ code: 'L1', maxUsers: v }).expect(400);
        await create({ code: 'L1', maxTenants: v }).expect(400);
      }
      const ok = await create({
        code: 'L2',
        maxUsers: 1,
        maxTenants: 1_000_000,
      }).expect(201);
      expect([ok.body.maxUsers, ok.body.maxTenants]).toEqual([1, 1_000_000]);
      const nul = await create({
        code: 'L3',
        maxUsers: null,
        maxTenants: null,
      }).expect(201);
      expect([nul.body.maxUsers, nul.body.maxTenants]).toEqual([null, null]);
    });

    it('la misma alta simultánea: una gana y la otra da 409', async () => {
      const rs = await Promise.all([
        create({ code: 'RACE' }),
        create({ code: 'RACE' }),
      ]);
      expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db.plan.count({ where: { code: 'RACE' } })).toBe(1);
    });
  });

  describe('predeterminado', () => {
    it('isDefault es exclusivo: el nuevo desmarca al anterior y lo audita', async () => {
      const a = await create({ code: 'DEF_A', isDefault: true }).expect(201);
      expect(a.body.isDefault).toBe(true);
      const b = await create({ code: 'DEF_B', isDefault: true }).expect(201);
      expect(b.body.isDefault).toBe(true);
      const defaults = await db.plan.findMany({ where: { isDefault: true } });
      expect(defaults.map((p) => p.code)).toEqual(['DEF_B']);
      const updates = await audits('plan.updated');
      expect(updates).toHaveLength(1);
      expect(updates[0]).toMatchObject({
        entityId: a.body.id,
        before: { isDefault: true },
        after: { isDefault: false },
      });
    });

    it('PATCH isDefault true mueve la marca; false la quita', async () => {
      const base = await seeded('BASE');
      const comp = await seeded('COMPLETO');
      await send('patch', `/plans/${base.id}`, t.owner, {
        isDefault: true,
      }).expect(200);
      await send('patch', `/plans/${comp.id}`, t.owner, {
        isDefault: true,
      }).expect(200);
      expect((await seeded('BASE')).isDefault).toBe(false);
      expect((await seeded('COMPLETO')).isDefault).toBe(true);
      await send('patch', `/plans/${comp.id}`, t.owner, {
        isDefault: false,
      }).expect(200);
      expect(await db.plan.count({ where: { isDefault: true } })).toBe(0);
    });

    it('el predeterminado no se puede desactivar', async () => {
      const base = await seeded('BASE');
      await send('patch', `/plans/${base.id}`, t.owner, {
        isDefault: true,
      }).expect(200);
      const res = await send(
        'post',
        `/plans/${base.id}/deactivate`,
        t.owner,
      ).expect(409);
      expect(res.body.message).toMatch(/predeterminado no se puede desactivar/);
      expect((await seeded('BASE')).active).toBe(true);
    });

    it('un plan inactivo no puede crearse/volverse predeterminado (PATCH 409)', async () => {
      const comp = await seeded('COMPLETO');
      await send('post', `/plans/${comp.id}/deactivate`, t.owner).expect(200);
      await send('patch', `/plans/${comp.id}`, t.owner, {
        isDefault: true,
      }).expect(409);
      expect((await seeded('COMPLETO')).isDefault).toBe(false);
    });
  });

  describe('edición y congelación', () => {
    it('el código no se puede cambiar (400) y no cambia', async () => {
      const base = await seeded('BASE');
      await send('patch', `/plans/${base.id}`, t.owner, {
        code: 'OTRO',
      }).expect(400);
      expect((await seeded('BASE')).code).toBe('BASE');
    });

    it('PATCH valida features, límites y body vacío es idempotente', async () => {
      const base = await seeded('BASE');
      await send('patch', `/plans/${base.id}`, t.owner, {
        features: ['x'],
      }).expect(400);
      await send('patch', `/plans/${base.id}`, t.owner, {
        maxUsers: 0,
      }).expect(400);
      await send('patch', `/plans/${base.id}`, t.owner, {}).expect(200);
      expect(await audits('plan.updated')).toHaveLength(0);
    });

    it('PATCH deja antes, después y límite a null', async () => {
      const p = await create({ code: 'ED', maxUsers: 3, features: [] }).expect(
        201,
      );
      const res = await send('patch', `/plans/${p.body.id}`, t.owner, {
        name: 'Editado',
        features: ['aiEstimation'],
        maxUsers: null,
        maxTenants: 9,
      }).expect(200);
      expect(res.body).toMatchObject({
        name: 'Editado',
        features: ['aiEstimation'],
        maxUsers: null,
        maxTenants: 9,
      });
      const [ev] = await audits('plan.updated');
      expect(ev.before).toMatchObject({
        name: 'Plan X',
        features: [],
        maxUsers: 3,
      });
      // El sanitizador de auditoría descarta los null: "sin límite" se audita como 'unlimited'.
      expect(ev.after).toMatchObject({
        name: 'Editado',
        features: ['aiEstimation'],
        maxUsers: 'unlimited',
        maxTenants: 9,
      });
    });

    it('desactivar y reactivar: audita, repetir da 409, y un inactivo no se edita', async () => {
      const comp = await seeded('COMPLETO');
      await send('post', `/plans/${comp.id}/deactivate`, t.owner).expect(200);
      await send('post', `/plans/${comp.id}/deactivate`, t.owner).expect(409);
      const patch = await send('patch', `/plans/${comp.id}`, t.owner, {
        name: 'Nuevo',
      }).expect(409);
      expect(patch.body.message).toMatch(/desactivado/);
      expect((await seeded('COMPLETO')).name).toBe('Completo');

      await send('post', `/plans/${comp.id}/reactivate`, t.owner).expect(200);
      await send('post', `/plans/${comp.id}/reactivate`, t.owner).expect(409);
      await send('patch', `/plans/${comp.id}`, t.owner, {
        name: 'Nuevo',
      }).expect(200);

      const [d] = await audits('plan.deactivated');
      expect(d).toMatchObject({
        entityId: comp.id,
        before: { active: true },
        after: { active: false },
      });
      const [r] = await audits('plan.reactivated');
      expect(r).toMatchObject({
        before: { active: false },
        after: { active: true },
      });
    });

    it('licenseCount cuenta las licencias del plan', async () => {
      const base = await seeded('BASE');
      const client = await db.client.create({ data: { name: 'C' } });
      const inst = await db.instance.create({
        data: { name: 'D', type: 'DEDICATED', clientId: client.id },
      });
      await db.license.create({
        data: {
          scope: 'INSTANCE',
          planId: base.id,
          instanceId: inst.id,
          clientId: client.id,
        },
      });
      const res = await send('get', `/plans/${base.id}`, t.owner).expect(200);
      expect(res.body.licenseCount).toBe(1);
    });

    it('ids inexistentes en PATCH/deactivate/reactivate: 404', async () => {
      const ghost = '00000000-0000-4000-8000-000000000009';
      await send('patch', `/plans/${ghost}`, t.owner, { name: 'x' }).expect(
        404,
      );
      await send('post', `/plans/${ghost}/deactivate`, t.owner).expect(404);
      await send('post', `/plans/${ghost}/reactivate`, t.owner).expect(404);
    });
  });

  describe('concurrencia al cambiar el predeterminado', () => {
    it('PATCH isDefault y altas con ese plan a la vez: nunca un 500 ni un interbloqueo', async () => {
      const client = await dbClient(db);
      const comp = await planByCode(db, 'COMPLETO');
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) {
        await setDefaultPlan(db, 'BASE');
        const res = await Promise.all([
          send('patch', `/plans/${comp.id}`, t.owner, { isDefault: true }),
          send('post', '/instances', t.owner, {
            name: `D${i}`,
            clientId: client.id,
            planId: comp.id,
          }),
          send('post', '/instances', t.owner, {
            name: `E${i}`,
            clientId: client.id,
          }),
        ]);
        statuses.push(...res.map((r) => r.status));
        expect(await db.plan.count({ where: { isDefault: true } })).toBe(1);
      }
      // Ni 500 ni el 409 de último recurso del interbloqueo: el orden de bloqueo lo evita.
      expect(statuses.filter((s) => s !== 200 && s !== 201)).toEqual([]);
    });

    it('un límite quitado y el estado de defecto quedan auditados con valores explícitos', async () => {
      const a = await create({ code: 'LIM', maxUsers: 4 }).expect(201);
      await send('patch', `/plans/${a.body.id}`, t.owner, {
        maxUsers: null,
      }).expect(200);
      const [ev] = await audits('plan.updated');
      expect(ev.before).toMatchObject({ maxUsers: 4 });
      expect(ev.after).toMatchObject({ maxUsers: 'unlimited' });
    });
  });
});
