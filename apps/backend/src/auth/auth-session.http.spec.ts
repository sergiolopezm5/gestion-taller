import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as bcrypt from 'bcryptjs';
import * as request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthSessionsService, REFRESH_GRACE_MS } from './auth-sessions.service';
import { SessionConfig, SESSION_CONFIG } from './session-config';
import {
  SESSION_REQUESTS_PER_MINUTE,
  SessionRateLimiter,
  SessionRequestGuard,
} from './session-request.guard';
import { LoginThrottleService } from './login-throttle.service';
import { LoginIpLimiter } from './login-ip-limiter';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';
import { JwtService } from '@nestjs/jwt';
import { jwtTestConfigProvider } from '../testing/jwt-test-config';
import { createFakeAuthSessionsPrisma } from '../testing/fake-auth-sessions-prisma';
import { PrismaService } from '../prisma/prisma.service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ORIGIN = 'https://taller.example.com';
const UA = 'Mozilla/5.0 (Test)';

const baseConfig: SessionConfig = {
  idleTtlMs: 7 * DAY,
  rememberTtlMs: 30 * DAY,
  appTtlMs: 90 * DAY,
  absoluteTtlMs: 365 * DAY,
  cookieSecure: 'auto',
  cookiePath: '/auth',
};

describe('Sesión de refresco (HTTP)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakeAuthSessionsPrisma>;
  let limiter: SessionRateLimiter;
  let jwt: { sign: jest.Mock };

  async function boot(config: Partial<SessionConfig> = {}, trustProxy = 0) {
    fake = createFakeAuthSessionsPrisma();
    fake.users.set('u1', {
      id: 'u1',
      tenantId: 't1',
      role: 'ADMIN',
      tokenVersion: 3,
    });
    const password = await bcrypt.hash('clave-larga', 4);
    jwt = { sign: jest.fn((p) => `jwt.${p.sub}.${p.ver}`) };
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
        { provide: JwtService, useValue: jwt },
        {
          provide: UsersService,
          useValue: {
            findByEmail: async (email: string) =>
              email === 'a@taller.com'
                ? { ...fake.users.get('u1'), password }
                : null,
          },
        },
        { provide: TenantsService, useValue: {} },
        { provide: SESSION_CONFIG, useValue: { ...baseConfig, ...config } },
        jwtTestConfigProvider('s', { CORS_ALLOWED_ORIGINS: ORIGIN }),
      ],
    }).compile();
    limiter = moduleRef.get(SessionRateLimiter);
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    nest.set('trust proxy', trustProxy);
    await nest.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    app = nest;
  }

  afterEach(() => app.close());

  const server = () => app.getHttpServer();

  const login = (body: object = {}, headers: Record<string, string> = {}) =>
    request(server())
      .post('/auth/login')
      .set('User-Agent', UA)
      .set('X-Requested-With', 'gestion-taller')
      .set(headers)
      .send({ email: 'a@taller.com', password: 'clave-larga', ...body });

  const cookieOf = (res: request.Response): string => {
    const header = (res.headers['set-cookie'] as unknown as string[])[0];
    return header.split(';')[0]; // gt_refresh=<valor>
  };

  const post = (
    path: '/auth/refresh' | '/auth/logout',
    cookie: string | undefined,
    headers: Record<string, string> = {},
  ) => {
    const req = request(server())
      .post(path)
      .set('User-Agent', UA)
      .set('Origin', ORIGIN)
      .set('X-Requested-With', 'gestion-taller')
      .set(headers);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  describe('login', () => {
    beforeEach(() => boot());

    it('responde {access_token} y, sin casilla, pone la cookie persistente de 7 d con no-store', async () => {
      const res = await login();
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ access_token: 'jwt.u1.3' });
      expect(res.headers['cache-control']).toBe('no-store');
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^gt_refresh=[A-Za-z0-9_-]{43}; /);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).toContain('Path=/auth');
      const maxAge = Number(/Max-Age=(\d+)/.exec(cookie)?.[1]);
      expect(maxAge).toBeGreaterThan(7 * 86400 - 5);
      expect(maxAge).toBeLessThanOrEqual(7 * 86400);
      expect(cookie).not.toContain('Domain');
      expect(cookie).not.toContain('Secure'); // auto + HTTP
    });

    it.each([
      ['rememberMe', { rememberMe: true }, 30 * 86400],
      ['isApp', { isApp: true }, 90 * 86400],
    ])('%s → Max-Age persistente', async (_n, body, maxAge) => {
      const res = await login(body);
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      const value = Number(/Max-Age=(\d+)/.exec(cookie)?.[1]);
      expect(value).toBeGreaterThan(maxAge - 5);
      expect(value).toBeLessThanOrEqual(maxAge);
    });

    it('credenciales malas → 401 sin cookie', async () => {
      const res = await login({ password: 'mala' });
      expect(res.status).toBe(401);
      expect(res.headers['set-cookie']).toBeUndefined();
    });
  });

  describe('Secure en modo auto', () => {
    it('HTTP → sin Secure', async () => {
      await boot();
      const res = await login();
      expect(res.headers['set-cookie'][0]).not.toContain('Secure');
    });

    it('HTTPS tras el proxy (X-Forwarded-Proto) → Secure', async () => {
      await boot({}, 1);
      const res = await login({}, { 'X-Forwarded-Proto': 'https' });
      expect(res.headers['set-cookie'][0]).toContain('; Secure');
    });

    it('sin trust proxy se ignora X-Forwarded-Proto', async () => {
      await boot({}, 0);
      const res = await login({}, { 'X-Forwarded-Proto': 'https' });
      expect(res.headers['set-cookie'][0]).not.toContain('Secure');
    });

    it('true fuerza Secure y el Path configurado', async () => {
      await boot({ cookieSecure: true, cookiePath: '/api/auth' });
      const cookie = (await login()).headers['set-cookie'][0];
      expect(cookie).toContain('; Secure');
      expect(cookie).toContain('Path=/api/auth');
    });

    it('false nunca lleva Secure ni con HTTPS', async () => {
      await boot({ cookieSecure: false }, 1);
      const res = await login({}, { 'X-Forwarded-Proto': 'https' });
      expect(res.headers['set-cookie'][0]).not.toContain('Secure');
    });
  });

  describe('refresh', () => {
    beforeEach(() => boot());

    it('rota: devuelve token de acceso nuevo y cookie nueva', async () => {
      const cookie = cookieOf(await login({ rememberMe: true }));
      const res = await post('/auth/refresh', cookie);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ access_token: 'jwt.u1.3' });
      expect(res.headers['cache-control']).toBe('no-store');
      expect(cookieOf(res)).not.toBe(cookie);
      expect(res.headers['set-cookie'][0]).toMatch(/Max-Age=\d+/);
    });

    it('reutilizar el refresh viejo fuera de la gracia revoca la familia', async () => {
      const first = cookieOf(await login());
      const second = cookieOf(await post('/auth/refresh', first));
      const sessions = app.get(AuthSessionsService);
      const real = sessions.now;
      sessions.now = () => new Date(real().getTime() + REFRESH_GRACE_MS + 1000);
      const reuse = await post('/auth/refresh', first);
      expect(reuse.status).toBe(401);
      expect(reuse.headers['set-cookie'][0]).toContain('Max-Age=0');
      expect((await post('/auth/refresh', second)).status).toBe(401);
    });

    it('401 idéntico sin cookie, con cookie inventada o inexistente, y borra la cookie', async () => {
      const bodies = [];
      for (const cookie of [
        undefined,
        'gt_refresh=basura',
        `gt_refresh=${'a'.repeat(43)}`,
      ]) {
        const res = await post('/auth/refresh', cookie);
        expect(res.status).toBe(401);
        expect(res.headers['set-cookie'][0]).toMatch(
          /^gt_refresh=; HttpOnly; SameSite=Strict; Path=\/auth; Max-Age=0$/,
        );
        bodies.push(res.body);
      }
      expect(bodies[1]).toEqual(bodies[0]);
      expect(bodies[2]).toEqual(bodies[0]);
    });

    it('cambio de tokenVersion → 401', async () => {
      const cookie = cookieOf(await login());
      fake.users.get('u1')!.tokenVersion = 4;
      expect((await post('/auth/refresh', cookie)).status).toBe(401);
    });

    it('usuario borrado → 401', async () => {
      const cookie = cookieOf(await login());
      fake.users.delete('u1');
      expect((await post('/auth/refresh', cookie)).status).toBe(401);
    });

    it('sesión de otro taller que el del usuario → 401', async () => {
      const cookie = cookieOf(await login());
      fake.users.get('u1')!.tenantId = 't2';
      expect((await post('/auth/refresh', cookie)).status).toBe(401);
    });

    it('caducidad por inactividad → 401', async () => {
      const cookie = cookieOf(await login());
      const sessions = app.get(AuthSessionsService);
      const real = sessions.now;
      sessions.now = () => new Date(real().getTime() + 7 * DAY + 1000);
      expect((await post('/auth/refresh', cookie)).status).toBe(401);
    });
  });

  describe('cookies y JWT de la renovación', () => {
    beforeEach(() => boot());

    it('refresh sin rememberMe ni isApp: cookie persistente de 7 d y sin Domain (D-427)', async () => {
      const res = await post('/auth/refresh', cookieOf(await login()));
      expect(res.status).toBe(200);
      const header = res.headers['set-cookie'][0];
      const value = Number(/Max-Age=(\d+)/.exec(header)?.[1]);
      expect(value).toBeGreaterThan(7 * 86400 - 5);
      expect(value).toBeLessThanOrEqual(7 * 86400);
      expect(header).not.toContain('Domain');
    });

    it('refresh con {isApp:true} sube una sesión normal a 90 d (D-436)', async () => {
      const res = await post('/auth/refresh', cookieOf(await login())).send({
        isApp: true,
      });
      expect(res.status).toBe(200);
      const value = Number(
        /Max-Age=(\d+)/.exec(res.headers['set-cookie'][0])?.[1],
      );
      expect(value).toBeGreaterThan(90 * 86400 - 5);
      expect(value).toBeLessThanOrEqual(90 * 86400);
      expect([...fake.sessions.values()].find((s) => !s.rotatedAt)?.isApp).toBe(
        true,
      );
    });

    it('refresh con {isApp:false} no baja una sesión de app', async () => {
      const res = await post(
        '/auth/refresh',
        cookieOf(await login({ isApp: true })),
      ).send({ isApp: false });
      expect(res.status).toBe(200);
      const value = Number(
        /Max-Age=(\d+)/.exec(res.headers['set-cookie'][0])?.[1],
      );
      expect(value).toBeGreaterThan(90 * 86400 - 5);
    });

    it('refresh con isApp no booleano → 400 y no consume el refresh', async () => {
      const cookie = cookieOf(await login());
      const bad = await post('/auth/refresh', cookie).send({ isApp: 'sí' });
      expect(bad.status).toBe(400);
      expect([...fake.sessions.values()][0].rotatedAt).toBeNull();
      expect((await post('/auth/refresh', cookie)).status).toBe(200);
    });

    it('refresh con isApp: Max-Age de 90 días y sin Domain', async () => {
      const res = await post(
        '/auth/refresh',
        cookieOf(await login({ isApp: true })),
      );
      const header = res.headers['set-cookie'][0];
      const value = Number(/Max-Age=(\d+)/.exec(header)?.[1]);
      expect(value).toBeGreaterThan(90 * 86400 - 5);
      expect(value).toBeLessThanOrEqual(90 * 86400);
      expect(header).not.toContain('Domain');
    });

    it('el JWT del refresh lleva el rol y el taller de la BD, no los del login', async () => {
      const cookie = cookieOf(await login());
      fake.users.get('u1')!.role = 'MECHANIC'; // cambio de rol sin tocar tokenVersion
      const res = await post('/auth/refresh', cookie);
      expect(res.status).toBe(200);
      expect(jwt.sign).toHaveBeenLastCalledWith({
        sub: 'u1',
        tenantId: 't1',
        role: 'MECHANIC',
        ver: 3,
      });
    });

    it('refresh de un usuario del taller A no toca las sesiones del taller B', async () => {
      fake.users.set('u2', {
        id: 'u2',
        tenantId: 't2',
        role: 'ADMIN',
        tokenVersion: 0,
      });
      await app
        .get(AuthSessionsService)
        .issue({ id: 'u2', tenantId: 't2', tokenVersion: 0 });
      const cookie = cookieOf(await login());
      expect((await post('/auth/refresh', cookie)).status).toBe(200);
      expect((await post('/auth/refresh', cookie)).status).toBe(200); // gracia
      const sessions = app.get(AuthSessionsService);
      const real = sessions.now;
      sessions.now = () => new Date(real().getTime() + 60_000);
      expect((await post('/auth/refresh', cookie)).status).toBe(401); // reutilización
      const b = [...fake.sessions.values()].filter((s) => s.tenantId === 't2');
      expect(b).toHaveLength(1);
      expect(b[0].revokedAt).toBeNull();
    });
  });

  describe('cookie de borrado con Path y Secure configurados', () => {
    it('logout y 401 borran con el mismo Path y Secure que al crearla, sin Domain', async () => {
      await boot({ cookieSecure: true, cookiePath: '/api/auth' });
      const created = (await login()).headers['set-cookie'][0];
      const cookie = created.split(';')[0];
      const clearHeaders = [
        (await post('/auth/logout', cookie)).headers['set-cookie'][0],
        (await post('/auth/refresh', cookie)).headers['set-cookie'][0],
      ];
      for (const header of clearHeaders) {
        expect(header).toBe(
          'gt_refresh=; HttpOnly; SameSite=Strict; Path=/api/auth; Secure; Max-Age=0',
        );
        expect(header).not.toContain('Domain');
      }
      expect(created).toContain('Path=/api/auth');
    });

    it('logout con el Path por defecto borra en /auth', async () => {
      await boot();
      const res = await post('/auth/logout', cookieOf(await login()));
      expect(res.headers['set-cookie'][0]).toBe(
        'gt_refresh=; HttpOnly; SameSite=Strict; Path=/auth; Max-Age=0',
      );
    });
  });

  describe('logout', () => {
    beforeEach(() => boot());

    it('revoca, borra la cookie y responde 204; el refresh viejo da 401', async () => {
      const cookie = cookieOf(await login());
      const res = await post('/auth/logout', cookie);
      expect(res.status).toBe(204);
      expect(res.headers['set-cookie'][0]).toContain('Max-Age=0');
      expect((await post('/auth/refresh', cookie)).status).toBe(401);
    });

    it.each([undefined, 'gt_refresh=basura', `gt_refresh=${'b'.repeat(43)}`])(
      'responde 204 aunque no haya sesión (%p)',
      async (cookie) => {
        expect((await post('/auth/logout', cookie)).status).toBe(204);
      },
    );
  });

  describe('protección CSRF y limitador', () => {
    beforeEach(() => boot());

    it.each(['/auth/refresh', '/auth/logout'] as const)(
      '%s sin X-Requested-With → 403',
      async (path) => {
        const cookie = cookieOf(await login());
        const res = await request(server())
          .post(path)
          .set('Origin', ORIGIN)
          .set('Cookie', cookie);
        expect(res.status).toBe(403);
        expect(res.headers['set-cookie']).toBeUndefined();
      },
    );

    it('X-Requested-With con otro valor → 403', async () => {
      const cookie = cookieOf(await login());
      const res = await post('/auth/refresh', cookie, {
        'X-Requested-With': 'XMLHttpRequest',
      });
      expect(res.status).toBe(403);
    });

    it.each([
      ['sin Origin', undefined],
      ['Origin null', 'null'],
      ['Origin no listado', 'https://evil.com'],
      ['red privada no listada', 'http://192.168.1.20'],
      ['subdominio hermano', 'https://otro.example.com'],
    ])('%s → 403 y no consume el refresh', async (_n, origin) => {
      const cookie = cookieOf(await login());
      const req = request(server())
        .post('/auth/refresh')
        .set('X-Requested-With', 'gestion-taller')
        .set('Cookie', cookie);
      const res = await (origin ? req.set('Origin', origin) : req);
      expect(res.status).toBe(403);
      expect((await post('/auth/refresh', cookie)).status).toBe(200);
    });

    it('Origin con el mismo host que la petición se acepta sin estar en la lista', async () => {
      const cookie = cookieOf(await login());
      const res = await post('/auth/refresh', cookie, {
        Origin: `http://${new URL(await hostUrl()).host}`,
      });
      expect(res.status).toBe(200);
    });

    it('superado el límite por IP → 429 con Retry-After, antes de leer la cookie', async () => {
      for (let i = 0; i < SESSION_REQUESTS_PER_MINUTE; i++) {
        await post('/auth/logout', undefined);
      }
      const res = await post('/auth/refresh', undefined);
      expect(res.status).toBe(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(limiter.size).toBe(1);
    });
  });

  async function hostUrl(): Promise<string> {
    const address = server().address() as { port: number };
    return `http://127.0.0.1:${address.port}`;
  }
});

describe('Origin del mismo host tras un proxy', () => {
  it('con trust proxy se compara con X-Forwarded-Host, no con Host', async () => {
    const guard = (trust: boolean) => {
      const g = new SessionRequestGuard(
        { get: () => '' } as never,
        new SessionRateLimiter(),
      );
      const ctx = (headers: Record<string, string>) =>
        ({
          switchToHttp: () => ({
            getRequest: () => ({
              ip: '1.1.1.1',
              headers: {
                'x-requested-with': 'gestion-taller',
                origin: 'https://gestion.example.com',
                host: 'backend:3000',
                ...headers,
              },
              app: { get: () => trust },
            }),
            getResponse: () => ({ setHeader: jest.fn() }),
          }),
        }) as never;
      return { g, ctx };
    };
    const withProxy = guard(true);
    expect(
      withProxy.g.canActivate(
        withProxy.ctx({ 'x-forwarded-host': 'gestion.example.com' }),
      ),
    ).toBe(true);
    const noProxy = guard(false);
    expect(() =>
      noProxy.g.canActivate(
        noProxy.ctx({ 'x-forwarded-host': 'gestion.example.com' }),
      ),
    ).toThrow();
  });
});
