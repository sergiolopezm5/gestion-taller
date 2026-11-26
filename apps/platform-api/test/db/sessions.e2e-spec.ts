import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import {
  createUser,
  loginFull,
  loginPartial,
  PASSWORD,
  reauth,
  signIn,
} from './support/fixtures';
import { call, setCookies, SESSION_COOKIE } from './support/http';

describe('sesiones revocables (Postgres real)', () => {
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

  const me = (cookie: string) => call(app, 'get', '/auth/me', { cookie });

  it('logout: 204, borra la cookie y el token deja de valer; las demás sesiones del usuario siguen', async () => {
    const user = await signIn(app, db);
    const other = await loginFull(app, user);
    const res = await call(app, 'post', '/auth/logout', {
      cookie: user.cookie,
    }).expect(204);
    const cleared = setCookies(res).find((c) =>
      c.startsWith(`${SESSION_COOKIE}=`),
    );
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect((await me(user.cookie)).status).toBe(401);
    expect((await me(other)).status).toBe(200);
    const row = await db.teamSession.findMany({
      where: { userId: user.id, stage: 'FULL' },
    });
    expect(row.filter((s) => s.revokedAt).length).toBe(1);
  });

  it('logout-all: todas las sesiones del usuario dejan de valer, las de otros no', async () => {
    const user = await signIn(app, db);
    const second = await loginFull(app, user);
    const bystander = await signIn(app, db);
    await call(app, 'post', '/auth/logout-all', { cookie: user.cookie }).expect(
      204,
    );
    expect((await me(user.cookie)).status).toBe(401);
    expect((await me(second)).status).toBe(401);
    expect((await me(bystander.cookie)).status).toBe(200);
  });

  it('un OWNER revoca las sesiones de otro usuario (con reauth): la de la víctima muere, la suya no, y la víctima puede volver a entrar', async () => {
    const owner = await signIn(app, db, { role: 'OWNER' });
    const victim = await signIn(app, db, { role: 'SUPPORT' });
    await reauth(app, owner);
    const res = await call(app, 'post', `/team/${victim.id}/revoke-sessions`, {
      cookie: owner.cookie,
    }).expect(200);
    expect(res.body.id).toBe(victim.id);
    expect((await me(victim.cookie)).status).toBe(401);
    expect((await me(owner.cookie)).status).toBe(200);
    expect((await me(await loginFull(app, victim))).status).toBe(200);
  });

  it('un SUPPORT no puede revocar sesiones de nadie (403) ni un OWNER sin reauth (403 REAUTH_REQUIRED)', async () => {
    const owner = await signIn(app, db, { role: 'OWNER' });
    const support = await signIn(app, db, { role: 'SUPPORT' });
    await call(app, 'post', `/team/${owner.id}/revoke-sessions`, {
      cookie: support.cookie,
    }).expect(403);
    const res = await call(app, 'post', `/team/${support.id}/revoke-sessions`, {
      cookie: owner.cookie,
    }).expect(403);
    expect(res.body.code).toBe('REAUTH_REQUIRED');
    expect((await me(support.cookie)).status).toBe(200);
  });

  it('desactivar a un usuario mata sus sesiones y no puede volver a entrar (misma respuesta que contraseña errónea)', async () => {
    const owner = await signIn(app, db, { role: 'OWNER' });
    const victim = await signIn(app, db, { role: 'SUPPORT' });
    await reauth(app, owner);
    await call(app, 'post', `/team/${victim.id}/deactivate`, {
      cookie: owner.cookie,
    }).expect(200);
    expect((await me(victim.cookie)).status).toBe(401);
    const login = await call(app, 'post', '/auth/login', {
      body: { email: victim.email, password: PASSWORD },
    });
    const wrong = await call(app, 'post', '/auth/login', {
      body: { email: owner.email, password: 'mala' },
    });
    expect(login.status).toBe(401);
    expect(login.body).toEqual(wrong.body);
  });

  it('restablecer el 2FA de alguien revoca sus sesiones y vuelve a pedir el alta del TOTP', async () => {
    const owner = await signIn(app, db, { role: 'OWNER' });
    const victim = await signIn(app, db, { role: 'SUPPORT' });
    await reauth(app, owner);
    const reset = await call(app, 'post', `/team/${victim.id}/reset-2fa`, {
      cookie: owner.cookie,
    }).expect(200);
    expect((await me(victim.cookie)).status).toBe(401);
    // La contraseña anterior ya no vale: entra con la temporal, que obliga a cambiarla y a dar de alta el 2FA.
    expect(reset.body.temporaryPassword).toHaveLength(24);
    await call(app, 'post', '/auth/login', {
      body: { email: victim.email, password: PASSWORD },
    }).expect(401);
    const login = await call(app, 'post', '/auth/login', {
      body: { email: victim.email, password: reset.body.temporaryPassword },
    }).expect(200);
    expect(login.body).toEqual({ next: 'setup', mustChangePassword: true });
  });

  it('la sesión completa caduca a las 8 h', async () => {
    const user = await signIn(app, db);
    clock.advance(8 * 3_600_000 - 60_000);
    expect((await me(user.cookie)).status).toBe(200);
    clock.advance(2 * 60_000);
    expect((await me(user.cookie)).status).toBe(401);
  });

  it('la sesión parcial caduca a los 5 min', async () => {
    const user = await signIn(app, db);
    const { cookie } = await loginPartial(app, user.email);
    await call(app, 'post', '/auth/2fa/setup', { cookie }).expect(409); // la ve (ruta parcial)
    clock.advance(5 * 60_000 + 1000);
    await call(app, 'post', '/auth/2fa/setup', { cookie }).expect(401);
  });

  it('cookies manipuladas, vacías o con otro nombre no entran', async () => {
    const user = await signIn(app, db);
    const [name, value] = user.cookie.split('=');
    for (const cookie of [
      `${name}=${value}x`,
      `${name}=${value.slice(0, -2)}`,
      `${name}=`,
      `platform_session=${value}`, // sin el prefijo __Host-
      `${name}=${value.toUpperCase()}`,
    ]) {
      expect([cookie, (await me(cookie)).status]).toEqual([cookie, 401]);
    }
  });

  describe('sesión parcial (contraseña correcta, falta el 2FA)', () => {
    it('no entra en ninguna ruta completa pero sí en las de alta del 2FA', async () => {
      const fresh = await createUser(db);
      const { cookie } = await loginPartial(app, fresh.email);
      await call(app, 'get', '/auth/me', { cookie }).expect(401);
      await call(app, 'get', '/team', { cookie }).expect(401);
      await call(app, 'get', '/audit', { cookie }).expect(401);
      await call(app, 'post', '/auth/logout', { cookie }).expect(401);
      await call(app, 'post', '/auth/reauth', {
        cookie,
        body: { code: '123456' },
      }).expect(401);
      await call(app, 'post', '/auth/2fa/setup', { cookie }).expect(200);
    });
  });
});
