import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import {
  freshCode,
  loginFull,
  loginPartial,
  NEW_PASSWORD,
  reauth,
  signIn,
  uniqueEmail,
} from './support/fixtures';
import { call } from './support/http';
import { codeForStep, wrongCode } from './support/totp';

const UUID = '00000000-0000-4000-8000-0000000000aa';

describe('equipo y re-autenticación (Postgres real)', () => {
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

  const newMember = (email = uniqueEmail('nuevo')) => ({
    email,
    name: 'Nuevo Miembro',
    role: 'SUPPORT',
  });

  describe('re-autenticación', () => {
    it('acción de OWNER sin reauth: 403 REAUTH_REQUIRED y no se hace nada', async () => {
      const owner = await signIn(app, db);
      const res = await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: newMember(),
      }).expect(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
      expect(await db.teamUser.count()).toBe(1);
    });

    it('con reauth recién hecha la acción funciona; /auth/me informa hasta cuándo vale', async () => {
      const owner = await signIn(app, db);
      expect(
        (await call(app, 'get', '/auth/me', { cookie: owner.cookie })).body
          .reauthValidUntil,
      ).toBeNull();
      await reauth(app, owner);
      const me = await call(app, 'get', '/auth/me', {
        cookie: owner.cookie,
      }).expect(200);
      const left = new Date(me.body.reauthValidUntil).getTime() - Date.now();
      expect(left).toBeGreaterThan(4 * 60_000);
      expect(left).toBeLessThanOrEqual(5 * 60_000);
      await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: newMember(),
      }).expect(201);
    });

    it('la reauth caduca a los 5 min: justo antes sigue valiendo, justo después hay que repetirla', async () => {
      const owner = await signIn(app, db);
      await reauth(app, owner);
      clock.advance(5 * 60_000 - 5_000);
      await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: newMember(),
      }).expect(201);
      clock.advance(10_000);
      const res = await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: newMember(),
      }).expect(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
      expect(
        (await call(app, 'get', '/auth/me', { cookie: owner.cookie })).body
          .reauthValidUntil,
      ).toBeNull();
      await reauth(app, owner);
      await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: newMember(),
      }).expect(201);
    });

    it('la reauth es por sesión: otra sesión del mismo OWNER sigue sin ella', async () => {
      const owner = await signIn(app, db);
      const { cookie: partial } = await loginPartial(app, owner.email);
      const other = await call(app, 'post', '/auth/totp', {
        cookie: partial,
        body: { code: freshCode(owner) },
      }).expect(200);
      const otherCookie = other.headers['set-cookie'][0].split(';')[0];
      await reauth(app, owner);
      const res = await call(app, 'post', '/team', {
        cookie: otherCookie,
        body: newMember(),
      }).expect(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
    });

    it('reauth con código incorrecto: 403 TOTP_INVALID y no concede la ventana; el código reutilizado también se rechaza', async () => {
      const owner = await signIn(app, db);
      clock.toStep(owner.lastStep + 1);
      const bad = await call(app, 'post', '/auth/reauth', {
        cookie: owner.cookie,
        body: { code: wrongCode(owner.secret, clock.step()) },
      }).expect(403);
      expect(bad.body.code).toBe('TOTP_INVALID');
      expect(
        (
          await call(app, 'post', '/team', {
            cookie: owner.cookie,
            body: newMember(),
          })
        ).status,
      ).toBe(403);

      const code = codeForStep(owner.secret, clock.step());
      owner.lastStep = clock.step();
      await call(app, 'post', '/auth/reauth', {
        cookie: owner.cookie,
        body: { code },
      }).expect(200);
      const reused = await call(app, 'post', '/auth/reauth', {
        cookie: owner.cookie,
        body: { code },
      }).expect(403);
      expect(reused.body.code).toBe('TOTP_INVALID');
    });
  });

  describe('alta y cambios', () => {
    it('crea un usuario: 201, contraseña temporal una sola vez, forzando cambio y alta del TOTP; sin secretos en la respuesta', async () => {
      const owner = await signIn(app, db);
      await reauth(app, owner);
      const body = newMember('  Nuevo@Example.COM ');
      const res = await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body,
      }).expect(201);
      expect(res.body.temporaryPassword).toHaveLength(24);
      expect(res.body.user).toMatchObject({
        email: 'nuevo@example.com',
        role: 'SUPPORT',
        active: true,
        mustChangePassword: true,
        totpEnabled: false,
      });
      expect(JSON.stringify(res.body.user)).not.toMatch(/hash|Enc/i);
      // La contraseña temporal sirve y obliga a cambiarla.
      const login = await call(app, 'post', '/auth/login', {
        body: {
          email: 'nuevo@example.com',
          password: res.body.temporaryPassword,
        },
      }).expect(200);
      expect(login.body).toEqual({ next: 'setup', mustChangePassword: true });
      // GET /team no vuelve a exponerla.
      const list = await call(app, 'get', '/team', {
        cookie: owner.cookie,
      }).expect(200);
      expect(JSON.stringify(list.body)).not.toContain(
        res.body.temporaryPassword,
      );
    });

    it('email repetido: 409; body inválido: 400; id mal formado: 400; id inexistente: 404', async () => {
      const owner = await signIn(app, db);
      await reauth(app, owner);
      const member = newMember();
      await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: member,
      }).expect(201);
      await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: member,
      }).expect(409);
      for (const bad of [
        {},
        { ...member, role: 'ADMIN' },
        { ...member, email: 'no-es-email' },
        { ...member, name: '' },
        { ...member, extra: 1 },
      ]) {
        await call(app, 'post', '/team', {
          cookie: owner.cookie,
          body: bad,
        }).expect(400);
      }
      await call(app, 'patch', '/team/no-es-uuid/role', {
        cookie: owner.cookie,
        body: { role: 'OWNER' },
      }).expect(400);
      await call(app, 'patch', `/team/${UUID}/role`, {
        cookie: owner.cookie,
        body: { role: 'OWNER' },
      }).expect(404);
      await call(app, 'patch', `/team/${UUID}/role`, {
        cookie: owner.cookie,
        body: { role: 'ROOT' },
      }).expect(400);
      for (const action of [
        'deactivate',
        'reactivate',
        'reset-2fa',
        'revoke-sessions',
      ]) {
        await call(app, 'post', `/team/${UUID}/${action}`, {
          cookie: owner.cookie,
        }).expect(404);
      }
    });

    it('cambiar rol, desactivar, reactivar y restablecer 2FA actúan sobre el usuario y devuelven su vista', async () => {
      const owner = await signIn(app, db);
      const member = await signIn(app, db, { role: 'SUPPORT' });
      await reauth(app, owner);
      const c = { cookie: owner.cookie };

      const promoted = await call(app, 'patch', `/team/${member.id}/role`, {
        ...c,
        body: { role: 'OWNER' },
      }).expect(200);
      expect(promoted.body.role).toBe('OWNER');
      await call(app, 'patch', `/team/${member.id}/role`, {
        ...c,
        body: { role: 'OWNER' },
      }).expect(400); // sin cambio

      const off = await call(
        app,
        'post',
        `/team/${member.id}/deactivate`,
        c,
      ).expect(200);
      expect(off.body.active).toBe(false);
      await call(app, 'post', `/team/${member.id}/deactivate`, c).expect(400);

      const on = await call(
        app,
        'post',
        `/team/${member.id}/reactivate`,
        c,
      ).expect(200);
      expect(on.body.active).toBe(true);
      // Reactivar a alguien ya activo es el desbloqueo de su cuenta: responde 200.
      await call(app, 'post', `/team/${member.id}/reactivate`, c).expect(200);

      const reset = await call(
        app,
        'post',
        `/team/${member.id}/reset-2fa`,
        c,
      ).expect(200);
      expect(reset.body.user).toMatchObject({
        totpEnabled: false,
        mustChangePassword: true,
      });
      expect(reset.body.temporaryPassword).toHaveLength(24);
      expect(JSON.stringify(reset.body.user)).not.toMatch(/hash|Enc/i);
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: member.id },
      });
      expect(row).toMatchObject({
        totpSecretEnc: null,
        lastTotpStep: null,
        recoveryCodeHashes: [],
        mustChangePassword: true,
      });
      expect(row.passwordHash).not.toContain(reset.body.temporaryPassword);
    });

    it('un usuario bloqueado se desbloquea al reactivarlo', async () => {
      const owner = await signIn(app, db);
      const member = await signIn(app, db, { role: 'SUPPORT' });
      await db.teamUser.update({
        where: { id: member.id },
        data: {
          active: false,
          failedAttempts: 7,
          lockedUntil: new Date(Date.now() + 3_600_000),
        },
      });
      await reauth(app, owner);
      await call(app, 'post', `/team/${member.id}/reactivate`, {
        cookie: owner.cookie,
      }).expect(200);
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: member.id },
      });
      expect([row.failedAttempts, row.lockedUntil]).toEqual([0, null]);
    });
  });

  describe('contraseña temporal: caduca a las 72 h', () => {
    const genericFailure = async () =>
      (
        await call(app, 'post', '/auth/login', {
          body: { email: uniqueEmail('nadie'), password: 'mala-contraseña' },
        })
      ).body;

    it.each(['alta', 'reset-2fa'])(
      'tras %s: vale a las 71 h y caduca a las 73 h con el mismo error genérico de credenciales',
      async (origin) => {
        const owner = await signIn(app, db);
        const member = await signIn(app, db, { role: 'SUPPORT' });
        await reauth(app, owner);
        const res =
          origin === 'alta'
            ? await call(app, 'post', '/team', {
                cookie: owner.cookie,
                body: newMember(),
              }).expect(201)
            : await call(app, 'post', `/team/${member.id}/reset-2fa`, {
                cookie: owner.cookie,
              }).expect(200);
        const email = res.body.user.email;
        const password = res.body.temporaryPassword;
        const expires = (await db.teamUser.findUniqueOrThrow({
          where: { email },
        })) as any;
        expect(expires.temporaryPasswordExpiresAt).toBeInstanceOf(Date);

        clock.advance(71 * 3_600_000);
        await call(app, 'post', '/auth/login', {
          body: { email, password },
        }).expect(200);
        clock.advance(2 * 3_600_000);
        const late = await call(app, 'post', '/auth/login', {
          body: { email, password },
        });
        expect(late.status).toBe(401);
        expect(late.body).toEqual(await genericFailure());
        expect(late.headers['set-cookie']).toBeUndefined();
      },
    );

    it('si la persona cambia la contraseña a tiempo, la caducidad desaparece', async () => {
      const owner = await signIn(app, db);
      await reauth(app, owner);
      const created = await call(app, 'post', '/team', {
        cookie: owner.cookie,
        body: newMember(),
      }).expect(201);
      const { email } = created.body.user;
      const { cookie } = await loginPartial(
        app,
        email,
        created.body.temporaryPassword,
      );
      await call(app, 'post', '/auth/password', {
        cookie,
        body: {
          currentPassword: created.body.temporaryPassword,
          newPassword: NEW_PASSWORD,
        },
      }).expect(200);
      const row = (await db.teamUser.findUniqueOrThrow({
        where: { email },
      })) as any;
      expect(row.temporaryPasswordExpiresAt).toBeNull();
      clock.advance(100 * 3_600_000);
      await call(app, 'post', '/auth/login', {
        body: { email, password: NEW_PASSWORD },
      }).expect(200);
    });
  });

  describe('nunca se queda el equipo sin OWNER', () => {
    it('el único OWNER no puede desactivarse a sí mismo ni quitarse el rol (409)', async () => {
      const owner = await signIn(app, db);
      await signIn(app, db, { role: 'SUPPORT' });
      await reauth(app, owner);
      await call(app, 'post', `/team/${owner.id}/deactivate`, {
        cookie: owner.cookie,
      }).expect(409);
      await call(app, 'patch', `/team/${owner.id}/role`, {
        cookie: owner.cookie,
        body: { role: 'SUPPORT' },
      }).expect(409);
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: owner.id },
      });
      expect([row.role, row.active]).toEqual(['OWNER', true]);
    });

    it('con dos OWNER, uno puede degradarse; el que queda ya no puede', async () => {
      const a = await signIn(app, db);
      const b = await signIn(app, db);
      await reauth(app, a);
      await call(app, 'patch', `/team/${a.id}/role`, {
        cookie: a.cookie,
        body: { role: 'SUPPORT' },
      }).expect(200);
      // a ya es SUPPORT: su sesión pierde acceso a /team.
      await call(app, 'get', '/team', { cookie: a.cookie }).expect(403);
      await reauth(app, b);
      await call(app, 'post', `/team/${b.id}/deactivate`, {
        cookie: b.cookie,
      }).expect(409);
      await call(app, 'patch', `/team/${b.id}/role`, {
        cookie: b.cookie,
        body: { role: 'SUPPORT' },
      }).expect(409);
    });

    it('desactivar a otro OWNER sin que quede ninguno más es imposible; si queda otro, sí', async () => {
      const a = await signIn(app, db);
      const b = await signIn(app, db);
      await reauth(app, a);
      await call(app, 'post', `/team/${b.id}/deactivate`, {
        cookie: a.cookie,
      }).expect(200);
      await call(app, 'post', `/team/${a.id}/deactivate`, {
        cookie: a.cookie,
      }).expect(409);
    });

    it('concurrencia: dos OWNER que se desactivan a la vez nunca dejan el equipo vacío', async () => {
      const a = await signIn(app, db);
      const b = await signIn(app, db);
      await reauth(app, a);
      await reauth(app, b);
      const results = await Promise.all([
        call(app, 'post', `/team/${b.id}/deactivate`, { cookie: a.cookie }),
        call(app, 'post', `/team/${a.id}/deactivate`, { cookie: b.cookie }),
      ]);
      // Una gana (200). La otra o bien ve el equipo ya sin su OWNER (409) o ya
      // tiene la sesión revocada por la primera (401): lo que no puede es ganar.
      const statuses = results.map((r) => r.status).sort();
      expect(statuses[0]).toBe(200);
      expect([401, 409]).toContain(statuses[1]);
      expect(
        await db.teamUser.count({ where: { role: 'OWNER', active: true } }),
      ).toBe(1);
    });

    it('concurrencia determinista: con las filas de OWNER bloqueadas, las dos peticiones esperan y se serializan (200 + 409)', async () => {
      const a = await signIn(app, db);
      const b = await signIn(app, db);
      await reauth(app, a);
      await reauth(app, b);
      let pending: Promise<{ status: number }[]>;
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "TeamUser" WHERE "role" = 'OWNER' FOR UPDATE`;
        // Las dos pasan los guards (sesión y reauth ya existen) y se paran en el bloqueo.
        pending = Promise.all([
          call(app, 'post', `/team/${b.id}/deactivate`, {
            cookie: a.cookie,
          }).then((r) => r),
          call(app, 'post', `/team/${a.id}/deactivate`, {
            cookie: b.cookie,
          }).then((r) => r),
        ]);
        await new Promise((resolve) => setTimeout(resolve, 700));
      });
      const results = await pending;
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        await db.teamUser.count({ where: { role: 'OWNER', active: true } }),
      ).toBe(1);
    });

    it('concurrencia: cambios de rol cruzados tampoco vacían el equipo', async () => {
      const a = await signIn(app, db);
      const b = await signIn(app, db);
      await reauth(app, a);
      await reauth(app, b);
      await Promise.all([
        call(app, 'patch', `/team/${b.id}/role`, {
          cookie: a.cookie,
          body: { role: 'SUPPORT' },
        }),
        call(app, 'patch', `/team/${a.id}/role`, {
          cookie: b.cookie,
          body: { role: 'SUPPORT' },
        }),
      ]);
      expect(
        await db.teamUser.count({ where: { role: 'OWNER', active: true } }),
      ).toBe(1);
    });
  });

  it('cambiar la contraseña con sesión completa revoca las demás sesiones y conserva la actual', async () => {
    const user = await signIn(app, db);
    const other = await loginFull(app, user);
    await call(app, 'post', '/auth/password', {
      cookie: user.cookie,
      body: { currentPassword: user.password, newPassword: NEW_PASSWORD },
    }).expect(200);
    expect((await call(app, 'get', '/auth/me', { cookie: other })).status).toBe(
      401,
    );
    expect(
      (await call(app, 'get', '/auth/me', { cookie: user.cookie })).status,
    ).toBe(200);
  });
});
