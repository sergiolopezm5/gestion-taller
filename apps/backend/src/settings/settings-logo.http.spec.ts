import { INestApplication, Injectable, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { PrismaService } from '../prisma/prisma.service';
import { BrandingService } from './branding.service';
import * as logoLib from './lib/logo';
import {
  LOGO_UPLOADS_PER_HOUR,
  LogoUploadRateLimiter,
} from './lib/rate-limiters';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { createFakePrisma } from './testing/fake-branding-prisma';
import {
  noisyPng,
  PDF_AS_PNG,
  pngBomb,
  solidJpeg,
  solidPng,
  solidWebp,
  SVG,
} from './testing/logo-fixtures';

/**
 * Controlador REAL con multer REAL, `RolesGuard` REAL y `BrandingService` real sobre una BD en
 * memoria. El JWT se sustituye por un guard que lee usuario, taller y rol de cabeceras.
 */
@Injectable()
class HeaderAuth {
  canActivate(context: any) {
    const req = context.switchToHttp().getRequest();
    req.user = {
      userId: req.headers['x-user'] ?? 'user-a',
      tenantId: req.headers['x-tenant'] ?? 'tenant-a',
      role: req.headers['x-role'] ?? 'ADMIN',
    };
    return true;
  }
}

const settingsMock = {
  getAppearanceByTenant: jest.fn(),
  upsertByTenant: jest.fn(),
  getOrCreateByTenant: jest.fn(),
  getLaborDefaultsByTenant: jest.fn(),
};

describe('/settings/logo y /settings/branding (HTTP real)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let limiter: LogoUploadRateLimiter;
  let userSeq = 0;
  let png: Buffer;

  beforeAll(async () => {
    png = await solidPng(256, 256);
  });

  beforeEach(async () => {
    fake = createFakePrisma({
      'tenant-a': { name: 'Taller A' },
      'tenant-b': { name: 'Taller B', companyName: '  Talleres Bravo  ' },
    });
    const module = await Test.createTestingModule({
      controllers: [SettingsController],
      providers: [
        BrandingService,
        LogoUploadRateLimiter,
        { provide: SettingsService, useValue: settingsMock },
        { provide: PrismaService, useValue: fake.prisma },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderAuth)
      .overrideGuard(TenantGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    limiter = app.get(LogoUploadRateLimiter);
    jest.restoreAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    userSeq += 1;
  });
  afterEach(() => app.close());

  const user = () => `user-${userSeq}`;
  const put = (
    buffer: Buffer,
    contentType: string,
    headers: Record<string, string> = {},
  ) => {
    const req = request(app.getHttpServer())
      .put('/settings/logo')
      .set({ 'x-user': user(), ...headers })
      .attach('logo', buffer, { filename: 'logo.png', contentType });
    return req;
  };

  describe('subida válida', () => {
    it.each([
      ['PNG', () => solidPng(300, 200), 'image/png'],
      ['JPEG', () => solidJpeg(300, 200), 'image/jpeg'],
      ['WebP', () => solidWebp(300, 200), 'image/webp'],
    ])('%s → 200 y logoVersion +1', async (_name, make, type) => {
      const first = await put(await make(), type);
      expect(first.status).toBe(200);
      expect(first.body).toEqual({ logoVersion: 1 });
      const second = await put(await make(), type);
      expect(second.body).toEqual({ logoVersion: 2 });
    });

    it('guarda todos los derivados en UNA sola update y pone companyLogoUrl a null', async () => {
      const res = await put(png, 'image/png');
      expect(res.status).toBe(200);
      const updates = fake.calls.filter(
        (c) => c.op === 'tenantBranding.update',
      );
      expect(updates).toHaveLength(1);
      const { where, data } = updates[0].args;
      expect(where).toEqual({ tenantId: 'tenant-a' });
      expect(Object.keys(data).sort()).toEqual(
        [
          'appleTouch180Png',
          'favicon32Png',
          'icon192Png',
          'icon512Png',
          'logoPng',
          'logoUpdatedAt',
          'logoUpdatedByUserId',
          'logoVersion',
          'maskable512Png',
        ].sort(),
      );
      expect(data.logoVersion).toEqual({ increment: 1 });
      expect(data.logoUpdatedByUserId).toBe(user());
      expect(fake.settingsLogoUrl.get('tenant-a')).toBeNull();
      expect(fake.settingsLogoUrl.get('tenant-b')).toBe(
        'https://old.example/logo.png',
      );
    });
  });

  describe('rechazos', () => {
    it('SVG → 415, PDF renombrado → 415, PNG declarado como JPEG → 415', async () => {
      const svg = await put(SVG, 'image/svg+xml');
      expect(svg.status).toBe(415);
      expect(svg.body.message).toBe(
        'El logo debe ser una imagen PNG, JPEG o WebP',
      );
      expect((await put(PDF_AS_PNG, 'image/png')).status).toBe(415);
      expect((await put(png, 'image/jpeg')).status).toBe(415);
    });

    it('2 MB + 1 byte → 413 con mensaje en español', async () => {
      const big = Buffer.concat([
        png,
        Buffer.alloc(2 * 1024 * 1024 - png.length + 1),
      ]);
      const res = await put(big, 'image/png');
      expect(res.status).toBe(413);
      expect(res.body.message).toBe('El logo no puede pasar de 2 MB');
    });

    it('100×100 y 5000×10 → 422', async () => {
      for (const [w, h] of [
        [100, 100],
        [5000, 10],
      ]) {
        const res = await put(await solidPng(w, h), 'image/png');
        expect(res.status).toBe(422);
        expect(res.body.message).toBe(
          'El logo debe medir entre 128 y 4096 píxeles por lado',
        );
      }
    });

    it('bomba de 20000×20000 → 422 sin llamar a processLogo (no se decodifica)', async () => {
      const process = jest.spyOn(logoLib, 'processLogo');
      const res = await put(pngBomb(), 'image/png');
      expect(res.status).toBe(422);
      expect(process).not.toHaveBeenCalled();
    });

    it('PNG truncado → 422 y el warn no lleva texto de libvips ni bytes', async () => {
      const warn = Logger.prototype.warn as jest.Mock;
      const whole = await noisyPng(300, 300);
      const res = await put(
        whole.subarray(0, Math.floor(whole.length / 2)),
        'image/png',
      );
      expect(res.status).toBe(422);
      expect(res.body.message).toBe('No se ha podido leer la imagen');
      expect(warn).toHaveBeenCalledTimes(1);
      const logged = String(warn.mock.calls[0][0]);
      expect(logged).toContain('tenant-a');
      expect(logged).toContain(user());
      expect(logged).toMatch(/\d+ bytes/);
      expect(logged).not.toMatch(
        /vips|libvips|png|IDAT|Input|buffer|premature/i,
      );
      expect(warn.mock.calls[0]).toHaveLength(1);
      expect(fake.calls.some((c) => c.op === 'tenantBranding.update')).toBe(
        false,
      );
    });

    it('multipart con dos partes (logo y otro campo) → 400 sin procesar', async () => {
      const process = jest.spyOn(logoLib, 'processLogo');
      const res = await request(app.getHttpServer())
        .put('/settings/logo')
        .set('x-user', user())
        .field('nombre', 'x')
        .attach('logo', png, { filename: 'l.png', contentType: 'image/png' });
      expect([400, 413]).toContain(res.status);
      expect(process).not.toHaveBeenCalled();
      expect(fake.calls).toHaveLength(0);
    });

    it('dos ficheros, otro nombre de campo o sin fichero → 400', async () => {
      const two = await request(app.getHttpServer())
        .put('/settings/logo')
        .set('x-user', user())
        .attach('logo', png, { filename: 'a.png', contentType: 'image/png' })
        .attach('logo', png, { filename: 'b.png', contentType: 'image/png' });
      expect(two.status).toBe(400);
      const other = await request(app.getHttpServer())
        .put('/settings/logo')
        .set('x-user', user())
        .attach('file', png, { filename: 'a.png', contentType: 'image/png' });
      expect(other.status).toBe(400);
      const none = await request(app.getHttpServer())
        .put('/settings/logo')
        .set('x-user', user())
        .send({});
      expect(none.status).toBe(400);
      expect(none.body.message).toBe(
        'Falta el fichero del logo (campo «logo»)',
      );
      expect(fake.calls).toHaveLength(0);
    });
  });

  describe('limitador y semáforo', () => {
    it('la 11.ª subida de la hora → 429 con Retry-After', async () => {
      for (let i = 0; i < 10; i++) {
        expect((await put(png, 'image/png')).status).toBe(200);
      }
      const res = await put(png, 'image/png');
      expect(res.status).toBe(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(res.headers['cache-control']).toBe('no-store');
      // Otro usuario del mismo taller sigue pudiendo.
      expect((await put(png, 'image/png', { 'x-user': 'otro' })).status).toBe(
        200,
      );
      expect(limiter).toBeDefined();
    });

    it('dos subidas simultáneas de talleres distintos se procesan una detrás de otra', async () => {
      const events: string[] = [];
      let n = 0;
      const real = logoLib.processLogo;
      jest.spyOn(logoLib, 'processLogo').mockImplementation(async (data) => {
        const id = ++n;
        events.push(`start${id}`);
        await new Promise((r) => setTimeout(r, 80));
        events.push(`end${id}`);
        return real(data);
      });
      const [a, b] = await Promise.all([
        put(png, 'image/png'),
        put(png, 'image/png', { 'x-user': 'otro', 'x-tenant': 'tenant-b' }),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(events).toEqual(['start1', 'end1', 'start2', 'end2']);
      expect([a.body.logoVersion, b.body.logoVersion]).toEqual([1, 1]);
    });

    it('SEC-36 (T-0039): un segundo logo del mismo taller con el primero en la cola → 429 con Retry-After, sin gastar cupo', async () => {
      const real = logoLib.processLogo;
      jest.spyOn(logoLib, 'processLogo').mockImplementation(async (data) => {
        await new Promise((r) => setTimeout(r, 80));
        return real(data);
      });
      const [a, b] = await Promise.all([
        put(png, 'image/png'),
        put(png, 'image/png', { 'x-user': 'otro' }),
      ]);
      const statuses = [a.status, b.status].sort();
      expect(statuses).toEqual([200, 429]);
      const busy = a.status === 429 ? a : b;
      expect(busy.headers['retry-after']).toBe('10');
      expect(busy.headers['cache-control']).toBe('no-store');
      expect(busy.body.message).toMatch(/Ya se está procesando un logo/);
      // El rechazo por cola no cuenta como subida: el usuario rechazado aún tiene sus 10.
      const rejectedUser = busy === a ? user() : 'otro';
      for (let i = 0; i < LOGO_UPLOADS_PER_HOUR; i += 1) {
        const ok = await put(png, 'image/png', { 'x-user': rejectedUser });
        expect(ok.status).toBe(200);
      }
      // Liberado el hueco, el taller vuelve a poder subir.
      expect(
        (await put(png, 'image/png', { 'x-user': 'tercero' })).status,
      ).toBe(200);
    });
  });

  describe('roles (RolesGuard real)', () => {
    const calls: [string, (r: request.Test) => request.Test][] = [
      ['PUT /settings/logo', () => put(png, 'image/png')],
      [
        'DELETE /settings/logo',
        () => request(app.getHttpServer()).delete('/settings/logo'),
      ],
      [
        'PATCH /settings/branding',
        () =>
          request(app.getHttpServer())
            .patch('/settings/branding')
            .send({ appShortName: 'Taller' }),
      ],
    ] as any;

    it.each(['RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'])(
      '%s recibe 403 en los tres endpoints y no se escribe nada',
      async (role) => {
        for (const [, make] of calls) {
          const res = await (make as any)().set('x-role', role);
          expect(res.status).toBe(403);
        }
        expect(fake.calls).toHaveLength(0);
      },
    );

    it.each(['ADMIN', 'SUPERADMIN'])(
      '%s puede subir, quitar y renombrar',
      async (role) => {
        const up = await put(png, 'image/png', { 'x-role': role });
        expect(up.status).toBe(200);
        const patch = await request(app.getHttpServer())
          .patch('/settings/branding')
          .set('x-role', role)
          .send({ appShortName: 'Taller' });
        expect(patch.status).toBe(200);
        const del = await request(app.getHttpServer())
          .delete('/settings/logo')
          .set('x-role', role);
        expect(del.status).toBe(200);
        expect(del.body).toEqual({ logoVersion: 2 });
      },
    );
  });

  describe('aislamiento entre talleres', () => {
    it('el taller A no toca ni lee el logo de B: el taller sale solo del JWT', async () => {
      await put(await solidPng(300, 300), 'image/png', {
        'x-tenant': 'tenant-b',
        'x-user': 'ub',
      });
      const bBytes = fake.rows.get('tenant-b')!.logoPng;
      expect(bBytes).not.toBeNull();

      // A sube y borra, intentando colar el taller de B por cabecera, query y cuerpo.
      const up = await request(app.getHttpServer())
        .put('/settings/logo?tenantId=tenant-b')
        .set({
          'x-user': 'ua',
          'x-tenant': 'tenant-a',
          'x-tenant-id': 'tenant-b',
        })
        .attach('logo', png, { filename: 'l.png', contentType: 'image/png' });
      expect(up.status).toBe(200);
      await request(app.getHttpServer())
        .delete('/settings/logo?tenantId=tenant-b')
        .set({ 'x-tenant': 'tenant-a' });
      await request(app.getHttpServer())
        .patch('/settings/branding')
        .set({ 'x-tenant': 'tenant-a' })
        .send({ appShortName: 'A', tenantId: 'tenant-b' });

      const b = fake.rows.get('tenant-b')!;
      expect(b.logoPng).toBe(bBytes);
      expect(b.logoVersion).toBe(1);
      expect(b.appShortName).toBeNull();
      const writes = fake.calls.filter(
        (c) => c.op.endsWith('.update') && c.args.where.tenantId,
      );
      expect(
        writes.filter((c) => c.args.where.tenantId === 'tenant-b'),
      ).toHaveLength(1); // solo la subida de B
    });

    it('cada taller recibe su propia clave y no la del otro', async () => {
      const a = await request(app.getHttpServer()).get('/settings/appearance');
      const b = await request(app.getHttpServer())
        .get('/settings/appearance')
        .set('x-tenant', 'tenant-b');
      expect(a.body.branding.appKey).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(b.body.branding.appKey).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(a.body.branding.appKey).not.toBe(b.body.branding.appKey);
    });
  });

  describe('GET /settings/appearance', () => {
    beforeEach(() => {
      settingsMock.getAppearanceByTenant.mockResolvedValue({
        brandColor: '#2575FF',
        ctaColor: '#2575FF',
      });
    });

    it('devuelve branding y crea la fila de forma perezosa (una sola vez)', async () => {
      const first = await request(app.getHttpServer())
        .get('/settings/appearance')
        .set('x-role', 'MECHANIC');
      expect(first.status).toBe(200);
      expect(first.body).toEqual({
        brandColor: '#2575FF',
        ctaColor: '#2575FF',
        branding: {
          appKey: expect.stringMatching(/^[A-Za-z0-9_-]{24}$/),
          appName: 'Taller A',
          appShortName: null,
          logoVersion: 0,
          hasLogo: false,
        },
      });
      const second = await request(app.getHttpServer()).get(
        '/settings/appearance',
      );
      expect(second.body.branding.appKey).toBe(first.body.branding.appKey);
      expect(
        fake.calls.filter((c) => c.op === 'tenantBranding.create'),
      ).toHaveLength(1);
    });

    it('appName: companyName sin espacios sobrantes (recortado a 45) o el nombre del taller', async () => {
      const b = await request(app.getHttpServer())
        .get('/settings/appearance')
        .set('x-tenant', 'tenant-b');
      expect(b.body.branding.appName).toBe('Talleres Bravo');
    });

    it('hasLogo sigue la realidad: sube con el logo y baja al quitarlo, aunque logoVersion siga subiendo', async () => {
      await put(png, 'image/png');
      const withLogo = await request(app.getHttpServer()).get(
        '/settings/appearance',
      );
      expect(withLogo.body.branding).toMatchObject({
        logoVersion: 1,
        hasLogo: true,
      });
      await request(app.getHttpServer()).delete('/settings/logo');
      const without = await request(app.getHttpServer()).get(
        '/settings/appearance',
      );
      expect(without.body.branding).toMatchObject({
        logoVersion: 2,
        hasLogo: false,
      });
    });

    it('un MECHANIC puede leerla (lectura abierta a todos los roles)', async () => {
      const res = await request(app.getHttpServer())
        .get('/settings/appearance')
        .set('x-role', 'MECHANIC');
      expect(res.status).toBe(200);
    });
  });

  describe('PATCH /settings/branding y PUT /settings', () => {
    it('appShortName de 13 caracteres → 400', async () => {
      const res = await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({ appShortName: 'a'.repeat(13) });
      expect(res.status).toBe(400);
      expect(fake.calls).toHaveLength(0);
    });

    it('recorta espacios y vacío → null', async () => {
      const ok = await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({ appShortName: '  Taller  ' });
      expect(ok.body).toEqual({ appShortName: 'Taller' });
      const empty = await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({ appShortName: '   ' });
      expect(empty.body).toEqual({ appShortName: null });
      expect(fake.rows.get('tenant-a')!.appShortName).toBeNull();
    });

    it('sin appShortName no cambia nada y devuelve el valor actual; con null lo borra', async () => {
      await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({ appShortName: 'Taller' });
      const keep = await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({});
      expect(keep.status).toBe(200);
      expect(keep.body).toEqual({ appShortName: 'Taller' });
      expect(fake.rows.get('tenant-a')!.appShortName).toBe('Taller');
      const clear = await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({ appShortName: null });
      expect(clear.body).toEqual({ appShortName: null });
      expect(fake.rows.get('tenant-a')!.appShortName).toBeNull();
    });

    it('un PUT /settings que envía companyLogoUrl no la cambia (el DTO la descarta)', async () => {
      settingsMock.upsertByTenant.mockResolvedValue({});
      const res = await request(app.getHttpServer())
        .put('/settings')
        .send({ companyName: 'Taller', companyLogoUrl: 'javascript:alert(1)' });
      expect(res.status).toBe(200);
      const dto = settingsMock.upsertByTenant.mock.calls[0][1];
      expect(dto).not.toHaveProperty('companyLogoUrl');
      expect(dto.companyName).toBe('Taller');
    });
  });

  describe('select explícito', () => {
    it('ninguna consulta de BrandingService lee TenantBranding sin select', async () => {
      await put(png, 'image/png');
      await request(app.getHttpServer()).get('/settings/appearance');
      await request(app.getHttpServer())
        .patch('/settings/branding')
        .send({ appShortName: 'X' });
      await request(app.getHttpServer()).delete('/settings/logo');
      const branding = fake.calls.filter((c) =>
        c.op.startsWith('tenantBranding.'),
      );
      expect(branding.length).toBeGreaterThan(0);
      for (const call of branding) expect(call.args.select).toBeDefined();
      for (const call of branding) {
        const select = call.args.select ?? {};
        expect(Object.keys(select).filter((k) => /Png$/.test(k))).toEqual([]);
      }
    });
  });
});
