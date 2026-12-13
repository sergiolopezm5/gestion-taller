import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as bcrypt from 'bcryptjs';
import * as request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthSessionsService } from './auth-sessions.service';
import { LoginThrottleService } from './login-throttle.service';
import { LoginIpLimiter } from './login-ip-limiter';
import { SESSION_CONFIG } from './session-config';
import {
  SessionRateLimiter,
  SessionRequestGuard,
} from './session-request.guard';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';
import { PrismaService } from '../prisma/prisma.service';
import { configureHttp } from '../config/configure-http';
import { jwtTestConfigProvider } from '../testing/jwt-test-config';
import { createFakeAuthSessionsPrisma } from '../testing/fake-auth-sessions-prisma';

const MSG = 'Demasiados intentos. Prueba de nuevo en unos minutos';

/** Fuerza bruta contra `POST /auth/login` (T-0042, SEC-02 y SEC-14). */
describe('Límite de intentos del login (HTTP)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakeAuthSessionsPrisma>;
  let throttle: LoginThrottleService;
  let ipLimiter: LoginIpLimiter;

  async function boot(trustProxy: string) {
    fake = createFakeAuthSessionsPrisma();
    fake.users.set('u1', {
      id: 'u1',
      tenantId: 't1',
      role: 'ADMIN',
      tokenVersion: 1,
    });
    const password = await bcrypt.hash('clave-larga', 4);
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        AuthSessionsService,
        SessionRateLimiter,
        SessionRequestGuard,
        LoginThrottleService,
        LoginIpLimiter,
        { provide: PrismaService, useValue: fake.prisma },
        { provide: JwtService, useValue: { sign: () => 'jwt' } },
        {
          provide: UsersService,
          useValue: {
            findByEmail: async (email: string) =>
              email.toLowerCase() === 'a@taller.com'
                ? { ...fake.users.get('u1'), password }
                : null,
          },
        },
        { provide: TenantsService, useValue: {} },
        {
          provide: SESSION_CONFIG,
          useValue: {
            idleTtlMs: 3_600_000,
            rememberTtlMs: 3_600_000,
            appTtlMs: 3_600_000,
            absoluteTtlMs: 86_400_000,
            cookieSecure: 'auto',
            cookiePath: '/auth',
          },
        },
        jwtTestConfigProvider('s'),
      ],
    }).compile();
    throttle = moduleRef.get(LoginThrottleService);
    ipLimiter = moduleRef.get(LoginIpLimiter);
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    configureHttp(nest, { TRUST_PROXY: trustProxy });
    await nest.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    app = nest;
  }

  afterEach(() => app.close());

  const login = (
    email: string,
    password: string,
    headers: Record<string, string> = {},
  ) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Requested-With', 'gestion-taller')
      .set(headers)
      .send({ email, password });

  describe('por cuenta', () => {
    beforeEach(() => boot('0'));

    it('9 fallos dan 401, el 10.º ya da 429 con Retry-After y la contraseña buena también espera', async () => {
      for (let i = 1; i <= 9; i++) {
        const res = await login('a@taller.com', `mala-${i}`);
        expect(res.status).toBe(401);
        expect(res.headers['retry-after']).toBeUndefined();
      }
      const tenth = await login('a@taller.com', 'mala-10');
      expect(tenth.status).toBe(429);
      expect(tenth.headers['retry-after']).toBe('60');
      expect(tenth.headers['cache-control']).toBe('no-store');
      expect(tenth.body).toEqual({
        statusCode: 429,
        message: MSG,
        retryAfterSeconds: 60,
      });

      const eleventh = await login('a@taller.com', 'mala-11');
      expect(eleventh.status).toBe(429);

      const good = await login('a@taller.com', 'clave-larga');
      expect(good.status).toBe(429);
      expect(good.headers['set-cookie']).toBeUndefined();
      expect(Number(good.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('un email inexistente recibe exactamente las mismas respuestas', async () => {
      const statuses: number[] = [];
      let last!: request.Response;
      for (let i = 1; i <= 11; i++) {
        last = await login('nadie@taller.com', `mala-${i}`);
        statuses.push(last.status);
      }
      expect(statuses).toEqual([...Array(9).fill(401), 429, 429]);
      expect(last.headers['retry-after']).toBeDefined();
      expect(last.body).toEqual({
        statusCode: 429,
        message: MSG,
        retryAfterSeconds: expect.any(Number),
      });
    });

    it('el bloqueo se levanta al pasar la espera y un login correcto reinicia el contador', async () => {
      for (let i = 0; i < 10; i++) await login('a@taller.com', 'mala');
      const real = throttle.now;
      throttle.now = () => new Date(real().getTime() + 61_000);
      const ok = await login('a@taller.com', 'clave-larga');
      expect(ok.status).toBe(201);
      expect(fake.throttles.size).toBe(0);
      // vuelve a empezar de cero: 9 fallos más no bloquean
      for (let i = 0; i < 9; i++) {
        expect((await login('a@taller.com', 'mala')).status).toBe(401);
      }
    });

    it('los fallos de hace más de 24 h no cuentan: el contador vuelve a empezar', async () => {
      for (let i = 0; i < 9; i++) await login('a@taller.com', 'mala');
      const real = throttle.now;
      throttle.now = () => new Date(real().getTime() + 24 * 3_600_000 + 1_000);
      expect((await login('a@taller.com', 'mala')).status).toBe(401);
      expect([...fake.throttles.values()][0].failedCount).toBe(1);
    });

    it('la clave no guarda el email en claro y no distingue mayúsculas', async () => {
      await login('A@Taller.com', 'mala');
      await login('a@taller.com', 'mala');
      expect(fake.throttles.size).toBe(1);
      const [key] = [...fake.throttles.keys()];
      expect(key).toMatch(/^[0-9a-f]{64}$/);
      expect([...fake.throttles.values()][0].failedCount).toBe(2);
    });

    it('la limpieza borra las filas con el último fallo de hace más de 24 h (para entonces ningún bloqueo sigue vigente)', async () => {
      for (let i = 0; i < 10; i++) await login('a@taller.com', 'mala'); // bloqueada
      await login('b@taller.com', 'mala'); // un fallo, sin bloqueo
      const real = throttle.now;
      throttle.now = () => new Date(real().getTime() + 25 * 3_600_000);
      expect(await throttle.deleteStale()).toBe(2);
      expect(fake.throttles.size).toBe(0);
    });
  });

  describe('ráfaga en paralelo (carrera de la reserva)', () => {
    /** `findByEmail` espera en una barrera: así todas las peticiones llegan a la vez a la comprobación. */
    let compares: jest.SpyInstance;

    beforeEach(async () => {
      await boot('0');
      compares = jest.spyOn(bcrypt, 'compare');
    });
    afterEach(() => compares.mockRestore());

    it('60 intentos a la vez: como mucho 10 comparaciones y la contraseña buena de la ráfaga no entra', async () => {
      const bad = Array.from({ length: 40 }, (_, i) =>
        login('a@taller.com', `mala-${i}`),
      );
      const good = Array.from({ length: 20 }, () =>
        login('a@taller.com', 'clave-larga'),
      );
      const all = await Promise.all([
        ...bad.slice(0, 20),
        ...good,
        ...bad.slice(20),
      ]);
      const row = [...fake.throttles.values()][0];
      expect(row.failedCount).toBeLessThanOrEqual(10);
      expect(compares.mock.calls.length).toBeLessThanOrEqual(10);
      // las que no llegaron a comparar esperan; las 201 solo pueden ser buenas reservadas antes del 10.º
      const sessions = all.filter((r) => r.status === 201).length;
      expect(sessions).toBeLessThanOrEqual(10);
      expect(all.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(
        60 - 10,
      );
      // ya bloqueada: la buena también espera
      const after = await login('a@taller.com', 'clave-larga');
      expect(after.status).toBe(429);
    });

    it('por IP: una ráfaga de fallos no pasa del límite', async () => {
      ipLimiter.limit = 5;
      const all = await Promise.all(
        Array.from({ length: 30 }, (_, i) => login(`z${i}@taller.com`, 'mala')),
      );
      expect(all.filter((r) => r.status === 401)).toHaveLength(5);
      expect(all.filter((r) => r.status === 429)).toHaveLength(25);
      expect(compares.mock.calls.length).toBe(5);
    });
  });

  describe('por IP', () => {
    /** Falla con emails distintos para no activar el bloqueo por cuenta. */
    const fail = (n: number, headers: Record<string, string>) =>
      login(`x${n}@taller.com`, 'mala', headers);

    it('TRUST_PROXY=1: X-Forwarded-For decide la IP', async () => {
      await boot('1');
      ipLimiter.limit = 3;
      const a = { 'X-Forwarded-For': '203.0.113.7' };
      for (let i = 0; i < 3; i++) {
        expect((await fail(i, a)).status).toBe(401);
      }
      const blocked = await fail(10, a);
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();
      expect(blocked.body.message).toBe(MSG);
      // la contraseña buena de la IP bloqueada también espera
      expect((await login('a@taller.com', 'clave-larga', a)).status).toBe(429);
      // otra IP no se ve afectada
      const other = await fail(11, { 'X-Forwarded-For': '203.0.113.8' });
      expect(other.status).toBe(401);
    });

    it('TRUST_PROXY=0: un X-Forwarded-For falseado no cambia la IP', async () => {
      await boot('0');
      ipLimiter.limit = 3;
      for (let i = 0; i < 3; i++) {
        expect(
          (await fail(i, { 'X-Forwarded-For': `198.51.100.${i}` })).status,
        ).toBe(401);
      }
      const blocked = await fail(10, { 'X-Forwarded-For': '198.51.100.99' });
      expect(blocked.status).toBe(429);
    });

    it('solo suman los fallos: muchos logins correctos no bloquean la IP', async () => {
      await boot('0');
      ipLimiter.limit = 3;
      for (let i = 0; i < 6; i++) {
        expect((await login('a@taller.com', 'clave-larga')).status).toBe(201);
      }
    });
  });
});
