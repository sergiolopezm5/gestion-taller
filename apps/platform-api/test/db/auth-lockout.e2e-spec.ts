import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import {
  createUser,
  freshCode,
  loginPartial,
  PASSWORD,
  signIn,
  uniqueEmail,
} from './support/fixtures';
import { call, nextIp } from './support/http';
import { wrongCode } from './support/totp';

describe('bloqueo y rate limit (Postgres real)', () => {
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

  const badLogin = (email: string) =>
    call(app, 'post', '/auth/login', {
      body: { email, password: 'contraseña-incorrecta' },
    });

  describe('bloqueo con espera creciente', () => {
    it('4 fallos dan 401; el 5.º da 423 ACCOUNT_LOCKED con retryAfter; mientras dura, ni la contraseña buena entra', async () => {
      const user = await createUser(db);
      const statuses: number[] = [];
      let last: Awaited<ReturnType<typeof badLogin>>;
      for (let i = 0; i < 5; i++) {
        last = await badLogin(user.email);
        statuses.push(last.status);
      }
      expect(statuses).toEqual([401, 401, 401, 401, 423]);
      expect(last.body).toMatchObject({ code: 'ACCOUNT_LOCKED' });
      expect(last.body.retryAfter).toBeGreaterThan(55);
      expect(last.body.retryAfter).toBeLessThanOrEqual(60);

      const right = await call(app, 'post', '/auth/login', {
        body: { email: user.email, password: PASSWORD },
      });
      expect(right.status).toBe(423);
      expect(right.headers['set-cookie']).toBeUndefined();
      expect(await db.teamSession.count()).toBe(0);
    });

    it('cada bloqueo es más largo que el anterior (1 min, 2 min, 4 min...)', async () => {
      const user = await createUser(db);
      for (let i = 0; i < 4; i++) await badLogin(user.email);
      const waits: number[] = [];
      for (let round = 0; round < 3; round++) {
        const res = await badLogin(user.email);
        expect(res.status).toBe(423);
        waits.push(res.body.retryAfter);
        clock.advance((res.body.retryAfter + 1) * 1000);
      }
      expect(waits[1]).toBeGreaterThan(waits[0]);
      expect(waits[2]).toBeGreaterThan(waits[1]);
      expect(waits[0]).toBeLessThanOrEqual(60);
      expect(waits[1]).toBeGreaterThan(100);
      expect(waits[2]).toBeGreaterThan(200);
    });

    it('pasado el bloqueo se puede volver a entrar con la contraseña buena', async () => {
      const user = await createUser(db);
      for (let i = 0; i < 5; i++) await badLogin(user.email);
      clock.advance(61_000);
      await call(app, 'post', '/auth/login', {
        body: { email: user.email, password: PASSWORD },
      }).expect(200);
    });

    it('completar el 2FA con éxito pone los fallos a cero', async () => {
      const user = await signIn(app, db);
      for (let i = 0; i < 3; i++) await badLogin(user.email);
      expect(
        (await db.teamUser.findUniqueOrThrow({ where: { id: user.id } }))
          .failedAttempts,
      ).toBe(3);
      const { cookie } = await loginPartial(app, user.email);
      await call(app, 'post', '/auth/totp', {
        cookie,
        body: { code: freshCode(user) },
      }).expect(200);
      const row = await db.teamUser.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row.failedAttempts).toBe(0);
      expect(row.lockedUntil).toBeNull();
    });

    it('un email inexistente se bloquea igual: la secuencia de estados no delata si la cuenta existe', async () => {
      const real = await createUser(db);
      const sequence = async (email: string) => {
        const out: number[] = [];
        for (let i = 0; i < 6; i++) out.push((await badLogin(email)).status);
        return out;
      };
      const known = await sequence(real.email);
      const unknown = await sequence(uniqueEmail('fantasma'));
      expect(unknown).toEqual(known);
      expect(known).toEqual([401, 401, 401, 401, 423, 423]);
    });

    it('los fallos de TOTP también bloquean la cuenta (y entonces tampoco se puede iniciar sesión)', async () => {
      const user = await signIn(app, db);
      const { cookie } = await loginPartial(app, user.email);
      clock.toStep(user.lastStep + 1);
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await call(app, 'post', '/auth/totp', {
          cookie,
          body: { code: wrongCode(user.secret, clock.step()) },
        });
        statuses.push(res.status);
      }
      expect(statuses).toEqual([401, 401, 401, 401, 423]);
      // Con la cuenta bloqueada ni siquiera el código bueno vale...
      const good = await call(app, 'post', '/auth/totp', {
        cookie,
        body: { code: freshCode(user) },
      });
      expect(good.status).toBe(423);
      expect(good.body.retryAfter).toBeGreaterThan(0);
      // ...ni se puede abrir otra sesión parcial.
      await call(app, 'post', '/auth/login', {
        body: { email: user.email, password: PASSWORD },
      }).expect(423);
      // Tras la espera, vuelve a funcionar.
      clock.advance(61_000);
      await call(app, 'post', '/auth/totp', {
        cookie,
        body: { code: freshCode(user) },
      }).expect(200);
    });
  });

  describe('rate limit en /auth/*', () => {
    it('por email: la petición 11 en la ventana recibe 429 con Retry-After, aunque venga de otra IP', async () => {
      const email = uniqueEmail('limite');
      const statuses: number[] = [];
      let last: Awaited<ReturnType<typeof badLogin>>;
      // Cuerpo sin contraseña: el guard cuenta, y el 400 evita pagar bcrypt.
      for (let i = 0; i < 11; i++) {
        last = await call(app, 'post', '/auth/login', {
          body: { email },
          ip: nextIp(),
        });
        statuses.push(last.status);
      }
      expect(statuses).toEqual([...Array(10).fill(400), 429]);
      expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
      expect(last.body.retryAfter).toBeGreaterThan(0);
      // Pasada la ventana (15 min) vuelve a responder normal.
      clock.advance(15 * 60_000 + 1000);
      await call(app, 'post', '/auth/login', { body: { email } }).expect(400);
    });

    it('por IP: la petición 31 desde la misma IP recibe 429 aunque cambie el email', async () => {
      const ip = nextIp();
      const statuses: number[] = [];
      for (let i = 0; i < 31; i++) {
        const res = await call(app, 'post', '/auth/login', {
          body: { email: uniqueEmail('ip') },
          ip,
        });
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 30).every((s) => s === 400)).toBe(true);
      expect(statuses[30]).toBe(429);
      // Otra IP no se ve afectada.
      await call(app, 'post', '/auth/login', {
        body: { email: uniqueEmail('ip') },
      }).expect(400);
    });

    it('el 429 llega antes que la validación y no revela si la cuenta existe', async () => {
      const real = await createUser(db);
      const ghost = uniqueEmail('ghost');
      const run = async (email: string) => {
        let res;
        for (let i = 0; i < 11; i++) {
          res = await call(app, 'post', '/auth/login', { body: { email } });
        }
        return res;
      };
      const [a, b] = [await run(real.email), await run(ghost)];
      expect(a.status).toBe(429);
      expect(b.status).toBe(429);
      expect(Object.keys(a.body).sort()).toEqual(Object.keys(b.body).sort());
    });

    it('/auth/reauth también limita por usuario (10 por ventana, contando las del alta del 2FA)', async () => {
      const user = await signIn(app, db);
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++) {
        const res = await call(app, 'post', '/auth/reauth', {
          cookie: user.cookie,
          body: { code: '12345' },
        });
        statuses.push(res.status);
      }
      // El alta del 2FA (signIn) ya gastó una del cupo de 10 de este usuario.
      expect(statuses).toEqual([...Array(9).fill(400), 429, 429]);
    });
  });
});
