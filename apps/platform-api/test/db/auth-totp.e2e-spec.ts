import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import {
  createUser,
  enrollTotp,
  freshCode,
  loginPartial,
  NEW_PASSWORD,
  PASSWORD,
  signIn,
  TestUser,
} from './support/fixtures';
import { call, sessionCookie } from './support/http';
import { codeForStep, wrongCode } from './support/totp';

describe('TOTP (Postgres real)', () => {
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

  const totpLogin = async (user: TestUser, body: object) => {
    const { cookie } = await loginPartial(app, user.email);
    return call(app, 'post', '/auth/totp', { cookie, body });
  };

  describe('alta del segundo factor', () => {
    it('setup devuelve el otpauth y el secreto; enable con código correcto da 10 códigos de recuperación y rota el token', async () => {
      const user = await createUser(db);
      const { cookie: partial } = await loginPartial(app, user.email);
      const setup = await call(app, 'post', '/auth/2fa/setup', {
        cookie: partial,
      }).expect(200);
      expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      expect(setup.body.otpauthUri).toContain(setup.body.secret);

      const enable = await call(app, 'post', '/auth/2fa/enable', {
        cookie: partial,
        body: { code: codeForStep(setup.body.secret, clock.step()) },
      }).expect(200);
      expect(enable.body.recoveryCodes).toHaveLength(10);
      expect(new Set(enable.body.recoveryCodes).size).toBe(10);
      const full = sessionCookie(enable);
      expect(full).not.toBe(partial);

      // El token parcial ya no vale (anti fijación de sesión); el nuevo sí.
      await call(app, 'get', '/auth/me', { cookie: partial }).expect(401);
      await call(app, 'post', '/auth/2fa/setup', { cookie: partial }).expect(
        401,
      );
      const me = await call(app, 'get', '/auth/me', { cookie: full }).expect(
        200,
      );
      expect(me.body).toMatchObject({ email: user.email, role: 'OWNER' });
    });

    it('en la BD el secreto va cifrado y los códigos de recuperación solo como hash', async () => {
      const user = await signIn(app, db);
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row.totpSecretEnc).toBeTruthy();
      expect(row.totpSecretEnc).not.toContain(user.secret);
      expect(row.totpPendingSecretEnc).toBeNull();
      expect(row.recoveryCodeHashes).toHaveLength(10);
      const dump = JSON.stringify(row);
      for (const code of user.recoveryCodes) expect(dump).not.toContain(code);
      expect(dump).not.toContain(user.secret);
    });

    it('enable con un código incorrecto: 403 TOTP_INVALID y el 2FA no queda activo', async () => {
      const user = await createUser(db);
      const { cookie } = await loginPartial(app, user.email);
      const setup = await call(app, 'post', '/auth/2fa/setup', { cookie });
      const res = await call(app, 'post', '/auth/2fa/enable', {
        cookie,
        body: { code: wrongCode(setup.body.secret, clock.step()) },
      }).expect(403);
      expect(res.body.code).toBe('TOTP_INVALID');
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row.totpSecretEnc).toBeNull();
    });

    it('enable sin pedir antes el setup: 400; setup con el 2FA ya activo: 409', async () => {
      const user = await createUser(db);
      const { cookie } = await loginPartial(app, user.email);
      await call(app, 'post', '/auth/2fa/enable', {
        cookie,
        body: { code: '123456' },
      }).expect(400);
      const active = await signIn(app, db);
      const { cookie: partial } = await loginPartial(app, active.email);
      await call(app, 'post', '/auth/2fa/setup', { cookie: partial }).expect(
        409,
      );
    });
  });

  describe('verificación en el login', () => {
    it('código válido: 200, cookie nueva completa y la parcial queda revocada', async () => {
      const user = await signIn(app, db);
      const { cookie: partial } = await loginPartial(app, user.email);
      const res = await call(app, 'post', '/auth/totp', {
        cookie: partial,
        body: { code: freshCode(user) },
      }).expect(200);
      const full = sessionCookie(res);
      expect(full).not.toBe(partial);
      await call(app, 'get', '/auth/me', { cookie: full }).expect(200);
      await call(app, 'get', '/auth/me', { cookie: partial }).expect(401);
    });

    it('código inválido: 401 TOTP_INVALID, sin cookie nueva, y suma un fallo', async () => {
      const user = await signIn(app, db);
      clock.toStep(user.lastStep + 1);
      const res = await totpLogin(user, {
        code: wrongCode(user.secret, clock.step()),
      }).then((r) => r);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('TOTP_INVALID');
      expect(res.headers['set-cookie']).toBeUndefined();
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row.failedAttempts).toBe(1);
    });

    it('el mismo código dos veces: la segunda se rechaza (anti reutilización)', async () => {
      const user = await signIn(app, db);
      const code = freshCode(user);
      await totpLogin(user, { code }).then((r) => expect(r.status).toBe(200));
      const second = await totpLogin(user, { code });
      expect(second.status).toBe(401);
      expect(second.body.code).toBe('TOTP_INVALID');
    });

    it('un código de un paso anterior al último usado tampoco vale', async () => {
      const user = await signIn(app, db);
      // lastStep = paso actual + 1 (código del futuro, dentro de la deriva).
      clock.toStep(user.lastStep + 3);
      const ahead = clock.step() + 1;
      await totpLogin(user, { code: codeForStep(user.secret, ahead) }).then(
        (r) => expect(r.status).toBe(200),
      );
      const older = await totpLogin(user, {
        code: codeForStep(user.secret, clock.step()),
      });
      expect(older.status).toBe(401);
    });

    it('acepta ±1 paso de deriva', async () => {
      const behind = await signIn(app, db);
      const ahead = await signIn(app, db);
      clock.toStep(Math.max(behind.lastStep, ahead.lastStep) + 4);
      const now = clock.step();
      expect(
        (await totpLogin(behind, { code: codeForStep(behind.secret, now - 1) }))
          .status,
      ).toBe(200);
      expect(
        (await totpLogin(ahead, { code: codeForStep(ahead.secret, now + 1) }))
          .status,
      ).toBe(200);
    });

    it('rechaza ±2 pasos, y después el código del paso actual sigue valiendo', async () => {
      const user = await signIn(app, db);
      clock.toStep(user.lastStep + 5);
      const now = clock.step();
      for (const offset of [-2, 2, -3, 3]) {
        const res = await totpLogin(user, {
          code: codeForStep(user.secret, now + offset),
        });
        expect([offset, res.status]).toEqual([offset, 401]);
      }
      expect(
        (await totpLogin(user, { code: codeForStep(user.secret, now) })).status,
      ).toBe(200);
    });

    it('un código TOTP no se acepta si cambia el paso y el reloj pasa de ±1 (código caducado)', async () => {
      const user = await signIn(app, db);
      clock.toStep(user.lastStep + 2);
      const stale = codeForStep(user.secret, clock.step());
      clock.advance(3 * 30_000);
      expect((await totpLogin(user, { code: stale })).status).toBe(401);
    });

    it.each([
      ['sin código ni recoveryCode', {}],
      [
        'código y recoveryCode a la vez',
        { code: '123456', recoveryCode: 'abc' },
      ],
      ['código de 5 dígitos', { code: '12345' }],
      ['código con letras', { code: '12345a' }],
      ['campo desconocido', { code: '123456', extra: 1 }],
    ])('body inválido (%s): 400', async (_n, body) => {
      const user = await signIn(app, db);
      expect((await totpLogin(user, body)).status).toBe(400);
    });

    it('código de recuperación: entra una vez y no se puede reutilizar', async () => {
      const user = await signIn(app, db);
      const [first, second] = user.recoveryCodes;
      expect((await totpLogin(user, { recoveryCode: first })).status).toBe(200);
      const reused = await totpLogin(user, { recoveryCode: first });
      expect(reused.status).toBe(401);
      expect((await totpLogin(user, { recoveryCode: second })).status).toBe(
        200,
      );
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row.recoveryCodeHashes).toHaveLength(8);
    });

    it('un recoveryCode inventado se rechaza igual que un TOTP incorrecto', async () => {
      const user = await signIn(app, db);
      const res = await totpLogin(user, {
        recoveryCode: 'AAAA-BBBB-CCCC-DDDD',
      });
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('TOTP_INVALID');
    });

    it('una sesión completa no puede volver a pasar por /auth/totp', async () => {
      const user = await signIn(app, db);
      await call(app, 'post', '/auth/totp', {
        cookie: user.cookie,
        body: { code: freshCode(user) },
      }).expect(409);
    });
  });

  describe('contraseña temporal', () => {
    it('con contraseña temporal no se puede dar de alta el 2FA ni verificarlo hasta cambiarla', async () => {
      const user = await createUser(db, { mustChangePassword: true });
      const { res, cookie } = await loginPartial(app, user.email);
      expect(res.body.mustChangePassword).toBe(true);
      const setup = await call(app, 'post', '/auth/2fa/setup', {
        cookie,
      }).expect(403);
      expect(setup.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

      await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      }).expect(200);

      await call(app, 'post', '/auth/2fa/setup', { cookie }).expect(200);
      // La contraseña vieja ya no entra; la nueva sí.
      await call(app, 'post', '/auth/login', {
        body: { email: user.email, password: PASSWORD },
      }).expect(401);
      await call(app, 'post', '/auth/login', {
        body: { email: user.email, password: NEW_PASSWORD },
      }).expect(200);
    });

    it('el alta del 2FA ya no se pide por GET (404) y límite de 72 BYTES en la contraseña nueva', async () => {
      const user = await createUser(db, { mustChangePassword: true });
      const { cookie } = await loginPartial(app, user.email);
      await call(app, 'get', '/auth/2fa/setup', { cookie }).expect(404);
      // 37 'ñ' = 37 caracteres pero 74 bytes: bcrypt truncaría en 72.
      await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: 'ñ'.repeat(37) },
      }).expect(400);
      // Exactamente 72 bytes sí vale.
      await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: 'a'.repeat(72) },
      }).expect(200);
    });

    it('rechaza la contraseña actual errónea, una nueva corta y una nueva igual', async () => {
      const user = await createUser(db, { mustChangePassword: true });
      const { cookie } = await loginPartial(app, user.email);
      const wrong = await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: 'mala', newPassword: NEW_PASSWORD },
      }).expect(403);
      expect(wrong.body.code).toBe('CURRENT_PASSWORD_INVALID');
      await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: 'corta' },
      }).expect(400);
      await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: PASSWORD },
      }).expect(400);
    });

    it('un usuario con sesión parcial normal no puede cambiar la contraseña antes del 2FA', async () => {
      const user = await signIn(app, db);
      const { cookie } = await loginPartial(app, user.email);
      await call(app, 'post', '/auth/password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      }).expect(403);
    });
  });

  it('enrollTotp devuelve un paso consumible una sola vez', async () => {
    const user = await createUser(db);
    const { cookie } = await loginPartial(app, user.email);
    const enrolled = await enrollTotp(app, cookie);
    const { cookie: again } = await loginPartial(app, user.email);
    // El código del mismo paso con el que se dio de alta ya no sirve para entrar.
    const res = await call(app, 'post', '/auth/totp', {
      cookie: again,
      body: { code: codeForStep(enrolled.secret, enrolled.step) },
    });
    expect(res.status).toBe(401);
  });
});
