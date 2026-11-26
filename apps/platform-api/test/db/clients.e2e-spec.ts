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
  Team,
  team,
} from './support/platform';

describe('clientes (Postgres real)', () => {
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

  describe('matriz OWNER / SUPPORT', () => {
    it('SUPPORT ve, da de alta y edita clientes', async () => {
      const created = await http()
        .post('/clients', t.support, { name: 'Talleres Sur' })
        .expect(201);
      const id = created.body.id;
      await http().get('/clients', t.support).expect(200);
      await http().get(`/clients/${id}`, t.support).expect(200);
      await http()
        .patch(`/clients/${id}`, t.support, { contactName: 'Ana' })
        .expect(200);
    });

    it('SUPPORT: 403 al dar de baja un cliente y no cambia nada', async () => {
      const c = await dbClient(db);
      await http()
        .post(`/clients/${c.id}/delete`, t.support, { reason: 'por prueba' })
        .expect(403);
      expect(
        (await db.client.findUnique({ where: { id: c.id } }))!.status,
      ).toBe('ACTIVE');
    });

    it('OWNER sin reauth reciente: 403 REAUTH_REQUIRED en la baja', async () => {
      const c = await dbClient(db);
      const res = await http()
        .post(`/clients/${c.id}/delete`, t.ownerNoReauth, {
          reason: 'por prueba',
        })
        .expect(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
      expect(
        (await db.client.findUnique({ where: { id: c.id } }))!.status,
      ).toBe('ACTIVE');
    });

    it('sin X-Platform-Request las escrituras dan 403', async () => {
      await call(app, 'post', '/clients', {
        cookie: t.owner.cookie,
        body: { name: 'x' },
        csrf: false,
      }).expect(403);
    });
  });

  describe('ids', () => {
    it('cliente inexistente: 404 en ficha, edición y baja; id mal formado: 400', async () => {
      const ghost = '00000000-0000-4000-8000-0000000000aa';
      await http().get(`/clients/${ghost}`, t.owner).expect(404);
      await http()
        .patch(`/clients/${ghost}`, t.owner, { name: 'x1' })
        .expect(404);
      await http()
        .post(`/clients/${ghost}/delete`, t.owner, { reason: 'por prueba' })
        .expect(404);
      await http().get('/clients/no-es-uuid', t.owner).expect(400);
    });
  });

  describe('alta, edición y normalización', () => {
    it('taxId se normaliza, el alta se audita con after y duplicateTaxId avisa sin bloquear', async () => {
      const a = await http()
        .post('/clients', t.owner, { name: 'A', taxId: ' b-12.345 678 ' })
        .expect(201);
      expect(a.body.taxId).toBe('B12345678');
      expect(a.body.duplicateTaxId).toBe(false);
      const b = await http()
        .post('/clients', t.owner, { name: 'B', taxId: 'B12345678' })
        .expect(201);
      expect(b.body.duplicateTaxId).toBe(true);
      const ev = await db.auditEvent.findMany({
        where: { action: 'client.created', entityId: a.body.id },
      });
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({
        entityType: 'Client',
        actorId: t.owner.id,
        userAgent: 'jest-e2e',
      });
      expect(ev[0].after).toMatchObject({ name: 'A', taxId: 'B12345678' });
    });

    it('el email de contacto se normaliza y texto vacío en campos opcionales borra el valor', async () => {
      const c = await http()
        .post('/clients', t.owner, {
          name: 'C',
          contactEmail: ' Info@Taller.ES ',
          notes: 'hola',
        })
        .expect(201);
      expect(c.body.contactEmail).toBe('info@taller.es');
      const upd = await http()
        .patch(`/clients/${c.body.id}`, t.owner, { notes: '   ' })
        .expect(200);
      expect(upd.body.notes).toBeNull();
    });

    it('editar audita before/after solo de lo que cambia; sin cambios no hay evento', async () => {
      const c = await http()
        .post('/clients', t.owner, { name: 'Antes', contactName: 'Z' })
        .expect(201);
      await http()
        .patch(`/clients/${c.body.id}`, t.owner, {
          name: 'Despues',
          contactName: 'Z',
        })
        .expect(200);
      await http()
        .patch(`/clients/${c.body.id}`, t.owner, { name: 'Despues' })
        .expect(200);
      const ev = await db.auditEvent.findMany({
        where: { action: 'client.updated', entityId: c.body.id },
      });
      expect(ev).toHaveLength(1);
      expect(ev[0].before).toEqual({ name: 'Antes' });
      expect(ev[0].after).toEqual({ name: 'Despues' });
    });

    it('un cliente dado de baja no se edita: 409', async () => {
      const c = await dbClient(db, {
        status: 'DELETED',
        deletedAt: new Date(),
      });
      await http()
        .patch(`/clients/${c.id}`, t.owner, { name: 'nuevo' })
        .expect(409);
    });
  });

  describe('validación', () => {
    const bad = async (body: unknown) =>
      (await http().post('/clients', t.owner, body).expect(400)).body;

    it('rechaza lo inválido con 400 y no crea nada', async () => {
      await bad({});
      await bad({ name: '   ' });
      await bad({ name: 'a'.repeat(121) });
      await bad({ name: 'ok', taxId: 'x'.repeat(31) });
      await bad({ name: 'ok', contactPhone: '1'.repeat(31) });
      await bad({ name: 'ok', notes: 'n'.repeat(2001) });
      await bad({ name: 'ok', contactEmail: 'no-es-email' });
      await bad({ name: 'ok', contactName: 'c'.repeat(121) });
      await bad({ name: 'con\u0000nulo' });
      await bad({ name: 'con\nsalto' });
      await bad({ name: 'ok', notes: 'bell\u0007' });
      await bad({ name: 'ok', status: 'DELETED' });
      await bad({ name: 'ok', id: '00000000-0000-4000-8000-000000000001' });
      await bad({ name: 123 });
      expect(await db.client.count()).toBe(0);
    });

    it('límites exactos válidos y notas con saltos de línea permitidos', async () => {
      await http()
        .post('/clients', t.owner, {
          name: 'a'.repeat(120),
          notes: `${'n'.repeat(1990)}\nlinea`,
        })
        .expect(201);
    });

    it('el texto se guarda tal cual (no se interpreta como HTML)', async () => {
      const c = await http()
        .post('/clients', t.owner, { name: '<img src=x onerror=alert(1)>' })
        .expect(201);
      expect(c.body.name).toBe('<img src=x onerror=alert(1)>');
    });

    it('PATCH: campos extra y name vacío dan 400', async () => {
      const c = await dbClient(db);
      await http()
        .patch(`/clients/${c.id}`, t.owner, { status: 'DELETED' })
        .expect(400);
      await http().patch(`/clients/${c.id}`, t.owner, { name: '' }).expect(400);
      await http()
        .patch(`/clients/${c.id}`, t.owner, { name: null })
        .expect(400);
      expect((await db.client.findUnique({ where: { id: c.id } }))!.name).toBe(
        c.name,
      );
      await http()
        .post('/clients', t.owner, { name: 'evil\u202Ename' })
        .expect(400);
    });

    it('baja: el motivo es obligatorio (3-500) y no admite campos extra', async () => {
      const c = await dbClient(db);
      await http().post(`/clients/${c.id}/delete`, t.owner, {}).expect(400);
      await http()
        .post(`/clients/${c.id}/delete`, t.owner, { reason: 'ab' })
        .expect(400);
      await http()
        .post(`/clients/${c.id}/delete`, t.owner, { reason: 'x'.repeat(501) })
        .expect(400);
      await http()
        .post(`/clients/${c.id}/delete`, t.owner, {
          reason: 'motivo',
          extra: 1,
        })
        .expect(400);
      expect(
        (await db.client.findUnique({ where: { id: c.id } }))!.status,
      ).toBe('ACTIVE');
    });

    it('listado: paginación y filtros inválidos dan 400', async () => {
      await http().get('/clients', t.owner, { page: 0 }).expect(400);
      await http().get('/clients', t.owner, { pageSize: 101 }).expect(400);
      await http().get('/clients', t.owner, { status: 'NOPE' }).expect(400);
      await http()
        .get('/clients', t.owner, { search: 'x'.repeat(101) })
        .expect(400);
    });
  });

  describe('listado', () => {
    it('busca por nombre y filtra por estado con paginación', async () => {
      await dbClient(db, { name: 'Alfa Motor' });
      await dbClient(db, { name: 'Beta Motor' });
      await dbClient(db, {
        name: 'Gamma',
        status: 'DELETED',
        deletedAt: new Date(),
      });
      const all = await http().get('/clients', t.support).expect(200);
      expect(all.body.total).toBe(3);
      const found = await http()
        .get('/clients', t.support, { search: 'motor' })
        .expect(200);
      expect(found.body.items.map((c: any) => c.name).sort()).toEqual([
        'Alfa Motor',
        'Beta Motor',
      ]);
      const del = await http()
        .get('/clients', t.support, { status: 'DELETED' })
        .expect(200);
      expect(del.body.items.map((c: any) => c.name)).toEqual(['Gamma']);
      const page = await http()
        .get('/clients', t.support, { pageSize: 1, page: 2 })
        .expect(200);
      expect(page.body).toMatchObject({ page: 2, pageSize: 1, total: 3 });
      expect(page.body.items).toHaveLength(1);
    });
  });

  describe('baja de cliente', () => {
    it('bloqueada con instancias o talleres sin dar de baja: 409 con detalle y sin auditar', async () => {
      const c = await dbClient(db);
      const saas = await dbSaas(db);
      const inst = await dbDedicated(db, c.id);
      await dbTenant(db, saas.id, c.id, { status: 'ACTIVE' });
      const res = await http()
        .post(`/clients/${c.id}/delete`, t.owner, { reason: 'se va' })
        .expect(409);
      expect(res.body.pending).toEqual({ instances: 1, tenants: 1 });
      expect(
        (await db.client.findUnique({ where: { id: c.id } }))!.status,
      ).toBe('ACTIVE');
      expect(
        await db.auditEvent.count({ where: { action: 'client.deleted' } }),
      ).toBe(0);
      expect(inst.id).toBeDefined();
    });

    it('solo con talleres pendientes (sin instancia propia) también se bloquea', async () => {
      const c = await dbClient(db);
      const saas = await dbSaas(db);
      await dbTenant(db, saas.id, c.id, { status: 'SUSPENDED' });
      const res = await http()
        .post(`/clients/${c.id}/delete`, t.owner, { reason: 'se va' })
        .expect(409);
      expect(res.body.pending).toEqual({ instances: 0, tenants: 1 });
    });

    it('permitida cuando todo está DELETED: motivo, deletedAt y auditoría; segunda baja 409', async () => {
      const c = await dbClient(db);
      const saas = await dbSaas(db);
      await dbDedicated(db, c.id, { status: 'DELETED', deletedAt: new Date() });
      await dbTenant(db, saas.id, c.id, {
        status: 'DELETED',
        deletedAt: new Date(),
      });
      const res = await http()
        .post(`/clients/${c.id}/delete`, t.owner, {
          reason: 'cierre del negocio',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'DELETED',
        statusReason: 'cierre del negocio',
      });
      expect(res.body.deletedAt).toBeTruthy();
      const ev = await db.auditEvent.findMany({
        where: { action: 'client.deleted', entityId: c.id },
      });
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({
        entityType: 'Client',
        actorId: t.owner.id,
      });
      expect(ev[0].before).toEqual({ status: 'ACTIVE' });
      expect(ev[0].after).toEqual({
        status: 'DELETED',
        reason: 'cierre del negocio',
      });
      await http()
        .post(`/clients/${c.id}/delete`, t.owner, { reason: 'otra vez' })
        .expect(409);
      expect(
        await db.auditEvent.count({ where: { action: 'client.deleted' } }),
      ).toBe(1);
    });

    it('carrera: baja del cliente a la vez que un alta de instancia nunca deja huérfanos', async () => {
      for (let i = 0; i < 5; i++) {
        const c = await dbClient(db);
        const [del, create] = await Promise.all([
          http().post(`/clients/${c.id}/delete`, t.owner, {
            reason: 'carrera',
          }),
          http().post('/instances', t.support, {
            name: `Carrera ${i}`,
            clientId: c.id,
          }),
        ]);
        expect([200, 409]).toContain(del.status);
        expect([201, 400]).toContain(create.status);
        // Exactamente uno gana: o el cliente cae y no hay instancia, o la instancia existe y el cliente sigue activo.
        expect(del.status === 200).toBe(create.status === 400);
        const client = await db.client.findUnique({ where: { id: c.id } });
        const live = await db.instance.count({
          where: { clientId: c.id, status: { not: 'DELETED' } },
        });
        expect(client!.status === 'DELETED' && live > 0).toBe(false);
      }
    });
  });
});
