import { INestApplication } from '@nestjs/common';
import { AuditEvent, PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import {
  createUser,
  freshCode,
  loginFull,
  loginPartial,
  NEW_PASSWORD,
  PASSWORD,
  reauth,
  signIn,
  uniqueEmail,
} from './support/fixtures';
import { call, sessionCookie } from './support/http';
import { wrongCode } from './support/totp';

const UA = 'AuditTest/1.0 (+jest)';
const IP = '203.0.113.77';

describe('auditoría (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;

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
  beforeEach(() => resetData(db));

  const events = (action: string) =>
    db.auditEvent.findMany({
      where: { action },
      orderBy: { createdAt: 'asc' },
    });
  const only = async (action: string) => {
    const rows = await events(action);
    expect([action, rows.length]).toEqual([action, 1]);
    return rows[0];
  };
  const meta = { ip: IP, ua: UA };

  describe('cada acción deja su evento', () => {
    it('login correcto: actor, método, IP y user-agent', async () => {
      const user = await signIn(app, db); // alta TOTP → login_ok con método totp_setup
      const setupOk = await only('auth.login_ok');
      expect(setupOk).toMatchObject({
        actorId: user.id,
        after: { method: 'totp_setup' },
      });

      const { cookie } = await loginPartial(app, user.email);
      await call(app, 'post', '/auth/totp', {
        cookie,
        body: { code: freshCode(user) },
        ...meta,
      }).expect(200);
      const rows = await events('auth.login_ok');
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatchObject({
        actorId: user.id,
        ip: IP,
        userAgent: UA,
        after: { method: 'totp' },
      });
    });

    it('login fallido: contraseña errónea, email inexistente, usuario inactivo y cuenta bloqueada', async () => {
      const user = await createUser(db);
      const inactive = await createUser(db, { active: false });
      const ghost = uniqueEmail('fantasma');
      const bad = (email: string, password = 'mala') =>
        call(app, 'post', '/auth/login', {
          body: { email, password },
          ...meta,
        });
      await bad(user.email);
      await bad(ghost);
      await bad(inactive.email, PASSWORD);
      for (let i = 0; i < 4; i++) await bad(user.email); // 5.º fallo bloquea
      await bad(user.email); // ya bloqueada

      const rows = await events('auth.login_failed');
      const reasons = rows.map((r) => (r.after as any).reason);
      expect(reasons).toEqual([
        'bad_password',
        'unknown_email',
        'inactive',
        'bad_password',
        'bad_password',
        'bad_password',
        'bad_password',
        'locked',
      ]);
      expect(rows[0]).toMatchObject({
        actorId: user.id,
        ip: IP,
        userAgent: UA,
      });
      expect(rows[1].actorId).toBeNull(); // email inexistente: sin actor
      expect(rows[1].after).toMatchObject({ email: ghost });
    });

    it('TOTP incorrecto, código de recuperación usado, contraseña cambiada y reauth ok/fallida', async () => {
      const user = await signIn(app, db);
      clock.toStep(user.lastStep + 1);
      const { cookie } = await loginPartial(app, user.email);
      await call(app, 'post', '/auth/totp', {
        cookie,
        body: { code: wrongCode(user.secret, clock.step()) },
      }).expect(401);
      expect(await only('auth.totp_failed')).toMatchObject({
        actorId: user.id,
        after: { method: 'totp' },
      });

      await call(app, 'post', '/auth/totp', {
        cookie,
        body: { recoveryCode: user.recoveryCodes[0] },
      }).expect(200);
      await only('auth.recovery_code_used');

      const full = await loginFull(app, user);
      await call(app, 'post', '/auth/reauth', {
        cookie: full,
        body: { code: wrongCode(user.secret, clock.step()) },
      }).expect(403);
      await only('auth.reauth_failed');
      await call(app, 'post', '/auth/reauth', {
        cookie: full,
        body: { code: freshCode(user) },
      }).expect(200);
      await only('auth.reauth_ok');

      await call(app, 'post', '/auth/password', {
        cookie: full,
        body: { currentPassword: 'mala', newPassword: NEW_PASSWORD },
      }).expect(403);
      await only('auth.password_change_failed');
      await call(app, 'post', '/auth/password', {
        cookie: full,
        body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      }).expect(200);
      await only('auth.password_changed');
    });

    it('alta de TOTP, logout y logout-all', async () => {
      const user = await signIn(app, db);
      expect(await only('auth.totp_enabled')).toMatchObject({
        actorId: user.id,
      });
      const second = await loginFull(app, user);
      await call(app, 'post', '/auth/logout', { cookie: second }).expect(204);
      expect(await only('auth.logout')).toMatchObject({ actorId: user.id });
      await call(app, 'post', '/auth/logout-all', {
        cookie: user.cookie,
      }).expect(204);
      expect(await only('auth.logout_all')).toMatchObject({
        actorId: user.id,
        entityType: 'TeamUser',
        entityId: user.id,
      });
    });

    it('cambios de equipo: alta, rol, desactivar, reactivar, baja del TOTP y revocación de sesiones', async () => {
      const owner = await signIn(app, db);
      const member = await signIn(app, db, { role: 'SUPPORT' });
      await reauth(app, owner);
      const c = { cookie: owner.cookie, ...meta };
      const created = await call(app, 'post', '/team', {
        ...c,
        body: { email: uniqueEmail('alta'), name: 'Alta', role: 'SUPPORT' },
      }).expect(201);
      await call(app, 'patch', `/team/${member.id}/role`, {
        ...c,
        body: { role: 'OWNER' },
      }).expect(200);
      await call(app, 'post', `/team/${member.id}/revoke-sessions`, c).expect(
        200,
      );
      await call(app, 'post', `/team/${member.id}/reset-2fa`, c).expect(200);
      await call(app, 'post', `/team/${member.id}/deactivate`, c).expect(200);
      await call(app, 'post', `/team/${member.id}/reactivate`, c).expect(200);

      const createdEvent = await only('team.created');
      expect(createdEvent).toMatchObject({
        actorId: owner.id,
        entityType: 'TeamUser',
        entityId: created.body.user.id,
        ip: IP,
        userAgent: UA,
      });
      expect(createdEvent.after).toMatchObject({ role: 'SUPPORT' });
      expect(await only('team.role_changed')).toMatchObject({
        actorId: owner.id,
        entityId: member.id,
        before: { role: 'SUPPORT' },
        after: { role: 'OWNER' },
      });
      expect(await only('team.sessions_revoked')).toMatchObject({
        entityId: member.id,
      });
      expect(await only('team.2fa_reset')).toMatchObject({
        entityId: member.id,
      });
      expect(await only('team.deactivated')).toMatchObject({
        entityId: member.id,
      });
      expect(await only('team.reactivated')).toMatchObject({
        entityId: member.id,
      });
    });

    it('una acción rechazada (409 último OWNER, 403 sin reauth) no deja evento de cambio', async () => {
      const owner = await signIn(app, db);
      await call(app, 'post', `/team/${owner.id}/deactivate`, {
        cookie: owner.cookie,
      }).expect(403);
      await reauth(app, owner);
      await call(app, 'post', `/team/${owner.id}/deactivate`, {
        cookie: owner.cookie,
      }).expect(409);
      expect(await events('team.deactivated')).toHaveLength(0);
    });

    it('el cambio y su evento van en la misma transacción: si la auditoría falla, el cambio se revierte', async () => {
      // Se simula con un trigger que rechaza ese evento concreto (el dueño puede crearlo).
      const owner = await signIn(app, db);
      const member = await signIn(app, db, { role: 'SUPPORT' });
      await reauth(app, owner);
      await db.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION test_block_audit() RETURNS trigger AS $$
        BEGIN
          IF NEW.action = 'team.role_changed' THEN RAISE EXCEPTION 'auditoría caída'; END IF;
          RETURN NEW;
        END $$ LANGUAGE plpgsql`);
      await db.$executeRawUnsafe(
        `CREATE TRIGGER test_block_audit BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION test_block_audit()`,
      );
      try {
        const res = await call(app, 'patch', `/team/${member.id}/role`, {
          cookie: owner.cookie,
          body: { role: 'OWNER' },
        });
        expect(res.status).toBe(500);
        const row = await db.teamUser.findUniqueOrThrow({
          where: { id: member.id },
        });
        expect(row.role).toBe('SUPPORT');
      } finally {
        await db.$executeRawUnsafe(
          'DROP TRIGGER test_block_audit ON "AuditEvent"',
        );
        await db.$executeRawUnsafe('DROP FUNCTION test_block_audit()');
      }
    });
  });

  describe('sin secretos', () => {
    it('tras recorrer todos los flujos, ningún before/after contiene contraseñas, hashes, secretos TOTP, códigos ni tokens', async () => {
      const owner = await signIn(app, db);
      const member = await signIn(app, db, { role: 'SUPPORT' });
      const sensitive = new Set<string>([
        owner.password,
        NEW_PASSWORD,
        owner.secret,
        member.secret,
        ...owner.recoveryCodes,
        ...member.recoveryCodes,
      ]);
      // Flujos con credenciales y códigos de por medio.
      await call(app, 'post', '/auth/login', {
        body: { email: owner.email, password: 'contraseña-secreta-mala' },
      });
      sensitive.add('contraseña-secreta-mala');
      const { cookie } = await loginPartial(app, owner.email);
      const code = freshCode(owner);
      sensitive.add(code);
      await call(app, 'post', '/auth/totp', { cookie, body: { code } }).expect(
        200,
      );
      const full = await loginFull(app, owner);
      sensitive.add(full.split('=')[1]);
      sensitive.add(cookie.split('=')[1]);
      await call(app, 'post', '/auth/password', {
        cookie: full,
        body: { currentPassword: owner.password, newPassword: NEW_PASSWORD },
      }).expect(200);
      await reauth(app, owner, full);
      const created = await call(app, 'post', '/team', {
        cookie: full,
        body: { email: uniqueEmail('x'), name: 'X', role: 'SUPPORT' },
      }).expect(201);
      sensitive.add(created.body.temporaryPassword);
      const reset = await call(app, 'post', `/team/${member.id}/reset-2fa`, {
        cookie: full,
      }).expect(200);
      sensitive.add(reset.body.temporaryPassword);
      await call(app, 'post', `/team/${member.id}/deactivate`, {
        cookie: full,
      }).expect(200);

      // Valores guardados en la propia BD (hashes y secretos cifrados).
      for (const u of await db.teamUser.findMany()) {
        sensitive.add(u.passwordHash);
        if (u.totpSecretEnc) sensitive.add(u.totpSecretEnc);
        u.recoveryCodeHashes.forEach((h) => sensitive.add(h));
      }
      for (const s of await db.teamSession.findMany())
        sensitive.add(s.tokenHmac);

      const all = await db.auditEvent.findMany();
      expect(all.length).toBeGreaterThan(10);
      for (const ev of all) {
        const dump = JSON.stringify({
          b: ev.before,
          a: ev.after,
          e: ev.entityId,
        });
        for (const secret of sensitive) {
          if (!secret || secret.length < 6) continue;
          expect([ev.action, dump.includes(secret)]).toEqual([
            ev.action,
            false,
          ]);
        }
        expect(dump).not.toMatch(/\$2[aby]\$\d\d\$/); // formato bcrypt
        assertKeysRedacted(ev);
      }
    });
  });

  describe('GET /audit', () => {
    it('lista paginada y ordenada de más reciente a más antigua, con el actor sin datos sensibles', async () => {
      const owner = await signIn(app, db);
      for (let i = 0; i < 5; i++) {
        await call(app, 'post', '/auth/login', {
          body: { email: uniqueEmail('lista'), password: 'x' },
        });
        clock.advance(1000);
      }
      const first = await call(app, 'get', '/audit', {
        cookie: owner.cookie,
        query: { page: 1, pageSize: 3 },
      }).expect(200);
      expect(first.body).toMatchObject({ page: 1, pageSize: 3 });
      expect(first.body.items).toHaveLength(3);
      expect(first.body.total).toBeGreaterThanOrEqual(7);
      const dates = first.body.items.map((i: any) =>
        new Date(i.createdAt).getTime(),
      );
      expect([...dates].sort((a, b) => b - a)).toEqual(dates);
      const second = await call(app, 'get', '/audit', {
        cookie: owner.cookie,
        query: { page: 2, pageSize: 3 },
      }).expect(200);
      const ids = new Set(
        [...first.body.items, ...second.body.items].map((i: any) => i.id),
      );
      expect(ids.size).toBe(6);
      const withActor = first.body.items
        .concat(second.body.items)
        .find((i: any) => i.actor);
      expect(Object.keys(withActor.actor).sort()).toEqual([
        'email',
        'id',
        'name',
      ]);
    });

    it('filtra por actor, por acción y por fechas', async () => {
      const owner = await signIn(app, db);
      const other = await signIn(app, db, { role: 'SUPPORT' });
      const reader = await signIn(app, db, { role: 'SUPPORT' });
      await call(app, 'post', '/auth/logout', { cookie: other.cookie }).expect(
        204,
      );
      await call(app, 'post', '/auth/logout-all', {
        cookie: owner.cookie,
      }).expect(204);
      // createdAt lo pone la BD con su propio reloj: se fijan fechas conocidas (el dueño sí puede).
      await db.auditEvent.updateMany({
        where: { action: 'auth.logout' },
        data: { createdAt: new Date('2031-05-05T10:00:00Z') },
      });
      await db.auditEvent.updateMany({
        where: { action: 'auth.logout_all' },
        data: { createdAt: new Date('2031-05-07T10:00:00Z') },
      });

      const ask = (query: Record<string, string>) =>
        call(app, 'get', '/audit', { cookie: reader.cookie, query }).then(
          (r) => r,
        );

      const byActor = await ask({ actorId: other.id });
      expect(byActor.status).toBe(200);
      expect(byActor.body.items.every((i: any) => i.actorId === other.id)).toBe(
        true,
      );

      const byAction = await ask({ action: 'auth.logout' });
      expect(byAction.body.items.map((i: any) => i.action)).toEqual([
        'auth.logout',
      ]);

      const since = await ask({
        from: '2031-05-04T00:00:00Z',
        to: '2031-05-06T00:00:00Z',
      });
      expect(since.body.items.map((i: any) => i.action)).toEqual([
        'auth.logout',
      ]);

      const none = await ask({ from: '2032-01-01T00:00:00Z' });
      expect(none.body).toMatchObject({ items: [], total: 0 });
    });

    it.each([
      ['page=0', { page: '0' }],
      ['pageSize=101', { pageSize: '101' }],
      ['actorId no UUID', { actorId: 'abc' }],
      ['fecha inválida', { from: 'ayer' }],
      ['parámetro desconocido', { foo: 'bar' }],
    ])('filtro inválido (%s): 400', async (_n, query) => {
      const owner = await signIn(app, db);
      await call(app, 'get', '/audit', { cookie: owner.cookie, query }).expect(
        400,
      );
    });

    it('un SUPPORT puede leer la auditoría pero esta API no ofrece ninguna forma de escribirla ni borrarla', async () => {
      const support = await signIn(app, db, { role: 'SUPPORT' });
      await call(app, 'get', '/audit', { cookie: support.cookie }).expect(200);
      for (const method of ['post', 'patch', 'put', 'delete'] as const) {
        const res = await call(app, method, '/audit', {
          cookie: support.cookie,
          body: {},
        });
        expect([method, res.status]).toEqual([method, 404]);
      }
    });
  });

  it('sessionCookie sirve para mantener la sesión en los helpers (sanidad)', async () => {
    const user = await signIn(app, db);
    const res = await call(app, 'post', '/auth/totp', {
      cookie: (await loginPartial(app, user.email)).cookie,
      body: { code: freshCode(user) },
    });
    expect(sessionCookie(res)).toContain('__Host-platform_session=');
  });
});

/**
 * Cualquier clave con aspecto de secreto debe haber quedado como [FILTRADO].
 * Los booleanos (totpEnabled, mustChangePassword…) no son secretos y se conservan.
 */
function assertKeysRedacted(ev: AuditEvent) {
  const sensitiveKey =
    /pass|secret|token|hash|recover|totp|otp|cookie|authoriz|credential|key/i;
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        if (sensitiveKey.test(key) && typeof inner !== 'boolean') {
          expect([`${ev.action} ${path}.${key}`, inner]).toEqual([
            `${ev.action} ${path}.${key}`,
            '[FILTRADO]',
          ]);
        } else walk(inner, `${path}.${key}`);
      }
    }
  };
  walk(ev.before, 'before');
  walk(ev.after, 'after');
}
