import { INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService } from '@nestjs/core';
import { ModulesContainer } from '@nestjs/core/injector/modules-container';
import { PrismaClient } from '@prisma/client';
import {
  ALLOW_PARTIAL,
  IS_PUBLIC,
  REQUIRE_REAUTH,
  ROLES,
} from '../../src/common/decorators';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import { createUser, loginPartial, signIn } from './support/fixtures';
import { call } from './support/http';

interface RouteInfo {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string; // con :params
  isPublic: boolean;
  partial: boolean;
  reauth: boolean;
  roles: string[];
  label: string;
}

const UUID = '00000000-0000-4000-8000-000000000001';
const METHODS: Record<number, RouteInfo['method']> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.DELETE]: 'delete',
};

/** Rutas desde los metadatos de Nest (decoradores). */
function routesFromNest(app: INestApplication): RouteInfo[] {
  const out: RouteInfo[] = [];
  for (const wrapper of new DiscoveryService(
    app.get(ModulesContainer, { strict: false }),
  ).getControllers()) {
    const type = wrapper.metatype;
    if (!type) continue;
    const prefix = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
    const proto = type.prototype;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (typeof handler !== 'function') continue;
      const verb = Reflect.getMetadata(METHOD_METADATA, handler);
      if (verb === undefined) continue;
      const sub = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
      const path = `/${[prefix, sub === '/' ? '' : sub]
        .map((p) => p.replace(/^\/|\/$/g, ''))
        .filter(Boolean)
        .join('/')}`;
      const meta = <T>(key: string) =>
        (Reflect.getMetadata(key, handler) ??
          Reflect.getMetadata(key, type)) as T | undefined;
      const method = METHODS[verb as number];
      out.push({
        method,
        path,
        isPublic: !!meta<boolean>(IS_PUBLIC),
        partial: !!meta<boolean>(ALLOW_PARTIAL),
        reauth: !!meta<boolean>(REQUIRE_REAUTH),
        roles: meta<string[]>(ROLES) ?? [],
        label: `${method.toUpperCase()} ${path}`,
      });
    }
  }
  return out;
}

/** Rutas realmente registradas en Express (lo que de verdad atiende peticiones). */
function routesFromExpress(app: INestApplication): string[] {
  const router = (app.getHttpAdapter().getInstance() as any)._router;
  return router.stack
    .filter((layer: any) => layer.route)
    .flatMap((layer: any) =>
      Object.keys(layer.route.methods).map(
        (m) => `${m.toUpperCase()} ${layer.route.path}`,
      ),
    );
}

describe('control de acceso (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let routes: RouteInfo[];

  beforeAll(async () => {
    clock.start();
    db = ownerDb();
    app = await createApp();
    routes = routesFromNest(app);
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
    clock.stop();
  });
  beforeEach(() => resetData(db));

  const concrete = (r: RouteInfo) => r.path.replace(/:\w+/g, UUID);
  const hit = (r: RouteInfo, opts: Parameters<typeof call>[3] = {}) =>
    call(app, r.method, concrete(r), { body: {}, ...opts });

  describe('inventario de rutas', () => {
    it('los decoradores cubren exactamente las rutas que registra Express (no hay ruta fuera del inventario)', () => {
      const fromExpress = routesFromExpress(app).sort();
      const fromNest = routes.map((r) => r.label).sort();
      expect(fromNest.length).toBeGreaterThan(10);
      expect(fromNest).toEqual(fromExpress);
    });

    it('toda ruta es @Public o declara @Roles() explícito (si no, el test falla)', () => {
      const unprotected = routes
        .filter((r) => !r.isPublic && r.roles.length === 0)
        .map((r) => r.label);
      expect(unprotected).toEqual([]);
    });

    it('@PartialSession solo existe en rutas con @Roles y nunca junto a @Public', () => {
      for (const r of routes.filter((x) => x.partial)) {
        expect([r.label, r.isPublic, r.roles.length > 0]).toEqual([
          r.label,
          false,
          true,
        ]);
      }
    });

    it('la lista blanca de rutas públicas es exactamente /health y /auth/login (añadir otra obliga a revisar este test)', () => {
      expect(
        routes
          .filter((r) => r.isPublic)
          .map((r) => r.label)
          .sort(),
      ).toEqual(['GET /health', 'POST /auth/login']);
    });

    it('las rutas de equipo son solo OWNER y las que cambian algo piden reauth; /audit y /auth/* admiten SUPPORT', () => {
      const team = routes.filter((r) => r.path.startsWith('/team'));
      expect(team.length).toBeGreaterThan(5);
      for (const r of team) {
        expect([r.label, r.roles]).toEqual([r.label, ['OWNER']]);
        if (r.method !== 'get')
          expect([r.label, r.reauth]).toEqual([r.label, true]);
      }
      const audit = routes.find((r) => r.label === 'GET /audit');
      expect(audit.roles.sort()).toEqual(['OWNER', 'SUPPORT']);
    });
  });

  describe('deniega por defecto', () => {
    it('sin cookie: 401 en cada ruta no pública', async () => {
      for (const r of routes.filter((x) => !x.isPublic)) {
        const res = await hit(r);
        expect([r.label, res.status]).toEqual([r.label, 401]);
      }
    });

    it('con una cookie inválida: 401 en cada ruta no pública', async () => {
      for (const r of routes.filter((x) => !x.isPublic)) {
        const res = await hit(r, {
          cookie: '__Host-platform_session=inventado',
        });
        expect([r.label, res.status]).toEqual([r.label, 401]);
      }
    });

    it('CSRF: todo método que no es GET sin X-Platform-Request da 403 (incluso en rutas públicas)', async () => {
      for (const r of routes.filter((x) => x.method !== 'get')) {
        const res = await hit(r, { csrf: false });
        expect([r.label, res.status]).toEqual([r.label, 403]);
      }
    });

    it('sesión parcial: 401 en todas las rutas salvo las @PartialSession', async () => {
      const user = await createUser(db);
      const { cookie } = await loginPartial(app, user.email);
      for (const r of routes.filter((x) => !x.isPublic)) {
        const res = await hit(r, { cookie });
        if (r.partial) {
          expect([r.label, res.status === 401]).toEqual([r.label, false]);
        } else {
          expect([r.label, res.status]).toEqual([r.label, 401]);
        }
      }
    });
  });

  describe('matriz OWNER / SUPPORT', () => {
    it('SUPPORT: 403 en todas las rutas solo-OWNER (/team*), y valida el rol antes que el cuerpo', async () => {
      const support = await signIn(app, db, { role: 'SUPPORT' });
      const ownerOnly = routes.filter(
        (r) => !r.isPublic && r.roles.length === 1 && r.roles[0] === 'OWNER',
      );
      expect(ownerOnly.length).toBeGreaterThan(5);
      for (const r of ownerOnly) {
        const res = await hit(r, { cookie: support.cookie });
        expect([r.label, res.status]).toEqual([r.label, 403]);
      }
    });

    it('SUPPORT: 200 en GET /audit y en sus rutas /auth propias', async () => {
      const support = await signIn(app, db, { role: 'SUPPORT' });
      const audit = await call(app, 'get', '/audit', {
        cookie: support.cookie,
      }).expect(200);
      expect(audit.body).toMatchObject({ page: 1, pageSize: 50 });
      const me = await call(app, 'get', '/auth/me', {
        cookie: support.cookie,
      }).expect(200);
      expect(me.body.role).toBe('SUPPORT');
    });

    it('OWNER: 200 en GET /team y /audit, y la lista no trae hashes ni secretos', async () => {
      const owner = await signIn(app, db, { role: 'OWNER' });
      await signIn(app, db, { role: 'SUPPORT' });
      const team = await call(app, 'get', '/team', {
        cookie: owner.cookie,
      }).expect(200);
      expect(team.body).toHaveLength(2);
      for (const key of [
        'passwordHash',
        'totpSecretEnc',
        'totpPendingSecretEnc',
        'recoveryCodeHashes',
      ]) {
        expect(JSON.stringify(team.body)).not.toContain(key);
      }
      expect(team.body[0]).toHaveProperty('totpEnabled', true);
      await call(app, 'get', '/audit', { cookie: owner.cookie }).expect(200);
    });

    it('OWNER sin reauth: 403 REAUTH_REQUIRED en cada ruta que lo exige', async () => {
      const owner = await signIn(app, db, { role: 'OWNER' });
      for (const r of routes.filter((x) => x.reauth)) {
        const res = await hit(r, { cookie: owner.cookie });
        expect([r.label, res.status, res.body.code]).toEqual([
          r.label,
          403,
          'REAUTH_REQUIRED',
        ]);
      }
    });
  });
});
