import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { BrandingService } from './branding.service';
import {
  LogoUploadRateLimiter,
  PublicPwaRateLimiter,
} from './lib/rate-limiters';
import { PublicPwaController } from './public-pwa.controller';
import { createFakePrisma } from './testing/fake-branding-prisma';

const KEY = 'AbCdEfGhIjKlMnOpQrStUvWx'; // 24 caracteres base64url
const OTHER = 'xWvUtSrQpOnMlKjIhGfEdCbA';
const LOGO = Buffer.from('PNG-A');

const emptyBranding = {
  appShortName: null,
  logoVersion: 0,
  logoPng: null,
  icon192Png: null,
  icon512Png: null,
  maskable512Png: null,
  appleTouch180Png: null,
  favicon32Png: null,
  logoUpdatedAt: null,
  logoUpdatedByUserId: null,
};

async function createApp(fake: ReturnType<typeof createFakePrisma>) {
  const module = await Test.createTestingModule({
    controllers: [PublicPwaController],
    providers: [
      BrandingService,
      PublicPwaRateLimiter,
      LogoUploadRateLimiter,
      { provide: PrismaService, useValue: fake.prisma },
    ],
  }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
  return app;
}

describe('GET /public/pwa/:key/logo.png (HTTP real, sin guardas)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let limiter: PublicPwaRateLimiter;

  beforeEach(async () => {
    fake = createFakePrisma({
      'tenant-a': { name: 'A' },
      'tenant-b': { name: 'B' },
      'tenant-c': { name: 'C' },
    });
    const base = {
      shortName: null,
      logoVersion: 0,
      logoPng: null,
      icon192Png: null,
      icon512Png: null,
      maskable512Png: null,
      appleTouch180Png: null,
      favicon32Png: null,
      logoUpdatedAt: null,
      logoUpdatedByUserId: null,
      appShortName: null,
    };
    fake.rows.set('tenant-a', {
      ...base,
      id: 'a',
      tenantId: 'tenant-a',
      appKey: KEY,
      logoVersion: 3,
      logoPng: LOGO,
    });
    // Taller con clave pero sin logo (subió y quitó: la versión sigue subiendo).
    fake.rows.set('tenant-b', {
      ...base,
      id: 'b',
      tenantId: 'tenant-b',
      appKey: OTHER,
      logoVersion: 2,
    });
    const module = await Test.createTestingModule({
      controllers: [PublicPwaController],
      providers: [
        BrandingService,
        PublicPwaRateLimiter,
        LogoUploadRateLimiter,
        { provide: PrismaService, useValue: fake.prisma },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    limiter = app.get(PublicPwaRateLimiter);
  });
  afterEach(() => app.close());

  const get = (path: string) => request(app.getHttpServer()).get(path);

  it('sirve el logo con las cabeceras de seguridad y caché inmutable si v es la actual', async () => {
    const res = await get(`/public/pwa/${KEY}/logo.png?v=3`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(res.headers['x-robots-tag']).toBe('noindex');
    expect(res.headers.etag).toBe('"logo-3"');
    expect(Buffer.from(res.body).equals(LOGO)).toBe(true);
  });

  it('v antigua, ausente o basura: se sirve el actual con max-age=300', async () => {
    for (const q of ['?v=1', '', '?v=abc', '?v[]=3', '?v=3&v=3']) {
      const res = await get(`/public/pwa/${KEY}/logo.png${q}`);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('public, max-age=300');
    }
  });

  it('If-None-Match con el ETag actual → 304 sin cuerpo', async () => {
    const res = await get(`/public/pwa/${KEY}/logo.png?v=3`).set(
      'If-None-Match',
      '"logo-3"',
    );
    expect(res.status).toBe(304);
    expect(res.text ?? '').toBe('');
    const stale = await get(`/public/pwa/${KEY}/logo.png`).set(
      'If-None-Match',
      '"logo-1"',
    );
    expect(stale.status).toBe(200);
  });

  describe('404 idéntico', () => {
    const cases: [string, string][] = [
      ['clave mal formada (corta)', 'corta'],
      ['clave mal formada (caracteres)', `${KEY.slice(0, 23)}!`],
      ['clave mal formada (larga)', `${KEY}A`],
      ['clave inexistente', 'ZZZZZZZZZZZZZZZZZZZZZZZZ'],
      ['clave de un taller sin logo', OTHER],
    ];

    it('mismo estado, cuerpo y cabeceras en los cuatro casos, con no-store', async () => {
      const responses = [];
      for (const [, key] of cases)
        responses.push(
          await get(`/public/pwa/${encodeURIComponent(key)}/logo.png?v=1`),
        );
      const strip = (h: Record<string, string>) => {
        const rest = { ...h };
        delete rest.date;
        return rest;
      };
      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(res.text).toBe('{"message":"Not found"}');
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
        expect(res.headers['x-robots-tag']).toBe('noindex');
        expect(strip(res.headers)).toEqual(strip(responses[0].headers));
      }
    });

    it('una clave mal formada no consulta la BD', async () => {
      fake.calls.length = 0;
      for (const key of [
        'corta',
        `${KEY.slice(0, 23)}!`,
        `${KEY}A`,
        '..%2f..%2fetc',
      ]) {
        await get(`/public/pwa/${key}/logo.png`);
      }
      expect(fake.calls).toHaveLength(0);
    });
  });

  describe('BD y caché LRU', () => {
    it('la consulta del público nunca lee Bytes sin select y una segunda petición no los vuelve a leer', async () => {
      fake.calls.length = 0;
      await get(`/public/pwa/${KEY}/logo.png`);
      await get(`/public/pwa/${KEY}/logo.png`);
      await get(`/public/pwa/${KEY}/logo.png`);
      for (const call of fake.calls) expect(call.args.select).toBeDefined();
      const byteReads = fake.calls.filter((c) => c.args.select?.logoPng);
      expect(byteReads).toHaveLength(1);
    });

    it('una subida nueva (otra versión) no sirve el logo antiguo de la caché', async () => {
      await get(`/public/pwa/${KEY}/logo.png`);
      const row = fake.rows.get('tenant-a')!;
      row.logoPng = Buffer.from('PNG-NUEVO');
      row.logoVersion = 4;
      const res = await get(`/public/pwa/${KEY}/logo.png?v=4`);
      expect(Buffer.from(res.body).toString()).toBe('PNG-NUEVO');
      expect(res.headers.etag).toBe('"logo-4"');
    });
  });

  describe('limitador por IP', () => {
    it('120 peticiones por minuto; la 121.ª → 429 con Retry-After y no-store, también para 404', async () => {
      for (let i = 0; i < 120; i++) {
        expect((await get('/public/pwa/corta/logo.png')).status).toBe(404);
      }
      const res = await get(`/public/pwa/${KEY}/logo.png`);
      expect(res.status).toBe(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(limiter.size).toBe(1);
    });
  });
});

describe('manifiesto e iconos públicos (HTTP real, sin guardas)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;

  const ICONS: Record<string, string> = {
    'icon-192.png': 'icon192Png',
    'icon-512.png': 'icon512Png',
    'maskable-512.png': 'maskable512Png',
    'apple-touch-icon.png': 'appleTouch180Png',
    'favicon-32.png': 'favicon32Png',
  };

  beforeEach(async () => {
    fake = createFakePrisma({
      'tenant-a': {
        name: 'Taller A',
        companyName: '  Talleres Hermanos García S.L.  ',
        brandColor: '#12AB34',
        tenantExtra: { taxId: 'B12345678', email: 'taller@secreto.test' },
        settingsExtra: {
          taxId: 'B12345678',
          email: 'contacto@secreto.test',
          phone: '+34 600 111 222',
          address: 'Calle Secreta 7',
        },
      },
      'tenant-b': { name: 'Corto', brandColor: 'rojo' },
    });
    fake.rows.set('tenant-a', {
      ...emptyBranding,
      id: 'brand-a',
      tenantId: 'tenant-a',
      appKey: KEY,
      logoVersion: 3,
      logoPng: LOGO,
      icon192Png: Buffer.from('I192'),
      icon512Png: Buffer.from('I512'),
      maskable512Png: Buffer.from('M512'),
      appleTouch180Png: Buffer.from('A180'),
      favicon32Png: Buffer.from('F32'),
    });
    // Sin logo (bytes a null): el manifiesto apunta a los iconos por defecto.
    fake.rows.set('tenant-b', {
      ...emptyBranding,
      id: 'brand-b',
      tenantId: 'tenant-b',
      appKey: OTHER,
      logoVersion: 2,
    });
    app = await createApp(fake);
  });
  afterEach(() => app.close());

  const get = (path: string) => request(app.getHttpServer()).get(path);
  const manifest = (key: string) =>
    get(`/public/pwa/${key}/manifest.webmanifest`);

  describe('manifiesto', () => {
    it('tiene exactamente las claves de §5.3 y los valores del taller', async () => {
      const res = await manifest(KEY);
      expect(res.status).toBe(200);
      const body = JSON.parse(res.text);
      expect(Object.keys(body)).toEqual([
        'id',
        'name',
        'short_name',
        'start_url',
        'scope',
        'display',
        'lang',
        'dir',
        'theme_color',
        'background_color',
        'icons',
      ]);
      expect(body).toMatchObject({
        id: '/app/brand-a',
        name: 'Talleres Hermanos García S.L.',
        short_name: 'Talleres',
        start_url: `/?source=pwa&k=${KEY}`,
        scope: '/',
        display: 'standalone',
        lang: 'es',
        dir: 'ltr',
        theme_color: '#12AB34',
        background_color: '#FFFFFF',
      });
      expect(body.icons).toEqual([
        {
          src: `/api/public/pwa/${KEY}/icons/icon-192.png?v=3`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/public/pwa/${KEY}/icons/icon-512.png?v=3`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/public/pwa/${KEY}/icons/maskable-512.png?v=3`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ]);
      for (const icon of body.icons) {
        expect(Object.keys(icon)).toEqual(['src', 'sizes', 'type', 'purpose']);
      }
    });

    it('cabeceras: manifest+json, max-age=300, ETag y seguridad', async () => {
      const res = await manifest(KEY);
      expect(res.headers['content-type']).toBe(
        'application/manifest+json; charset=utf-8',
      );
      expect(res.headers['cache-control']).toBe('public, max-age=300');
      expect(res.headers.etag).toMatch(/^"3-[0-9a-f]{16}"$/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(res.headers['x-robots-tag']).toBe('noindex');
    });

    it('no contiene tenantId, CIF, correo, teléfono ni dirección', async () => {
      const text = (await manifest(KEY)).text;
      for (const secret of [
        'tenant-a',
        'tenantId',
        'B12345678',
        'secreto.test',
        '+34 600 111 222',
        'Calle Secreta',
      ]) {
        expect(text).not.toContain(secret);
      }
    });

    it('consulta con select explícito y sin Bytes', async () => {
      fake.calls.length = 0;
      await manifest(KEY);
      expect(fake.calls.length).toBeGreaterThan(0);
      for (const call of fake.calls) {
        expect(call.args.select).toBeDefined();
        expect(JSON.stringify(call.args.select)).not.toMatch(/Png/);
      }
    });

    it('sin logo: iconos por defecto del front; nombre corto = nombre; color inválido → #2575FF', async () => {
      const body = JSON.parse((await manifest(OTHER)).text);
      expect(body.name).toBe('Corto');
      expect(body.short_name).toBe('Corto');
      expect(body.theme_color).toBe('#2575FF');
      expect(body.icons.map((i: { src: string }) => i.src)).toEqual([
        '/icons/default-192.png',
        '/icons/default-512.png',
        '/icons/default-maskable-512.png',
      ]);
    });

    it('short_name configurado manda sobre el derivado', async () => {
      fake.rows.get('tenant-a')!.appShortName = 'García';
      expect(JSON.parse((await manifest(KEY)).text).short_name).toBe('García');
    });

    it('ETag y 304; el ETag cambia con el nombre corto', async () => {
      const first = await manifest(KEY);
      const same = await manifest(KEY).set('If-None-Match', first.headers.etag);
      expect(same.status).toBe(304);
      expect(same.text ?? '').toBe('');
      const stale = await manifest(KEY).set('If-None-Match', '"3-0000"');
      expect(stale.status).toBe(200);
      fake.rows.get('tenant-a')!.appShortName = 'Nuevo';
      const changed = await manifest(KEY);
      expect(changed.headers.etag).not.toBe(first.headers.etag);
    });

    it('clave mal formada: 404 sin consultar la BD; inexistente: mismo 404', async () => {
      fake.calls.length = 0;
      const bad = await manifest('corta');
      expect(fake.calls).toHaveLength(0);
      const missing = await manifest('ZZZZZZZZZZZZZZZZZZZZZZZZ');
      expect(bad.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(missing.text).toBe(bad.text);
      expect(missing.headers).toEqual(
        expect.objectContaining({ 'cache-control': 'no-store' }),
      );
    });
  });

  describe('iconos', () => {
    it.each(Object.entries(ICONS))(
      '%s sirve su columna con caché inmutable si v es la actual',
      async (file) => {
        const res = await get(`/public/pwa/${KEY}/icons/${file}?v=3`);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toBe('image/png');
        expect(res.headers['cache-control']).toBe(
          'public, max-age=31536000, immutable',
        );
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
        expect(res.headers['x-robots-tag']).toBe('noindex');
        const row = fake.rows.get('tenant-a') as any;
        expect(Buffer.from(res.body).equals(row[ICONS[file]])).toBe(true);
      },
    );

    it('v antigua o ausente: max-age=300; ETag y 304', async () => {
      for (const q of ['', '?v=1', '?v=abc']) {
        const res = await get(`/public/pwa/${KEY}/icons/icon-192.png${q}`);
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('public, max-age=300');
      }
      const first = await get(`/public/pwa/${KEY}/icons/icon-192.png?v=3`);
      const cached = await get(`/public/pwa/${KEY}/icons/icon-192.png`).set(
        'If-None-Match',
        first.headers.etag,
      );
      expect(cached.status).toBe(304);
      // Cada fichero tiene su ETag.
      const other = await get(`/public/pwa/${KEY}/icons/icon-512.png`);
      expect(other.headers.etag).not.toBe(first.headers.etag);
    });

    it('una segunda petición del mismo icono no lee Bytes de la BD (LRU)', async () => {
      fake.calls.length = 0;
      await get(`/public/pwa/${KEY}/icons/icon-512.png`);
      await get(`/public/pwa/${KEY}/icons/icon-512.png`);
      for (const call of fake.calls) expect(call.args.select).toBeDefined();
      const byteReads = fake.calls.filter(
        (c) => c.op === 'tenantBranding.findUnique' && c.args.select.icon512Png,
      );
      expect(byteReads).toHaveLength(1);
    });
  });

  describe('404 idéntico (manifiesto no incluido: sirve datos)', () => {
    const strip = (h: Record<string, string>) => {
      const rest = { ...h };
      delete rest.date;
      return rest;
    };

    it('clave mal formada, inexistente, :file desconocido y logo sin subir: mismo cuerpo y cabeceras', async () => {
      const paths = [
        '/public/pwa/corta/icons/icon-192.png',
        `/public/pwa/${KEY}/icons/otro.png`,
        `/public/pwa/${KEY}/icons/constructor`,
        `/public/pwa/${KEY}/icons/..%2f..%2fx`,
        `/public/pwa/ZZZZZZZZZZZZZZZZZZZZZZZZ/icons/icon-192.png`,
        `/public/pwa/${OTHER}/icons/icon-192.png`,
        `/public/pwa/${OTHER}/logo.png`,
        '/public/pwa/corta/logo.png',
      ];
      const responses = [];
      for (const p of paths) responses.push(await get(p));
      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(res.text).toBe('{"message":"Not found"}');
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(strip(res.headers)).toEqual(strip(responses[0].headers));
      }
    });

    it('clave mal formada y :file desconocido no consultan la BD', async () => {
      fake.calls.length = 0;
      await get('/public/pwa/corta/icons/icon-192.png');
      await get('/public/pwa/corta/manifest.webmanifest');
      await get(`/public/pwa/${KEY}/icons/otro.png`);
      await get(`/public/pwa/${KEY}/icons/__proto__`);
      expect(fake.calls).toHaveLength(0);
    });
  });

  describe('limitador', () => {
    it('manifiesto e iconos comparten el contador: la 121.ª → 429', async () => {
      for (let i = 0; i < 60; i++) {
        expect(
          (await get('/public/pwa/corta/manifest.webmanifest')).status,
        ).toBe(404);
        expect((await get('/public/pwa/corta/icons/icon-192.png')).status).toBe(
          404,
        );
      }
      for (const path of [
        `/public/pwa/${KEY}/manifest.webmanifest`,
        `/public/pwa/${KEY}/icons/icon-192.png`,
      ]) {
        const res = await get(path);
        expect(res.status).toBe(429);
        expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
        expect(res.headers['cache-control']).toBe('no-store');
      }
    });
  });
});

describe('T-0036 casos hostiles de la superficie pública', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;

  const strip = (h: Record<string, string>) => {
    const rest = { ...h };
    delete rest.date;
    return rest;
  };

  beforeEach(async () => {
    fake = createFakePrisma({
      'tenant-a': { name: 'A' },
      'tenant-b': { name: 'B' },
    });
    fake.rows.set('tenant-a', {
      ...emptyBranding,
      id: 'brand-a',
      tenantId: 'tenant-a',
      appKey: KEY,
      logoVersion: 3,
      logoPng: LOGO,
      icon192Png: Buffer.from('I192'),
    });
    fake.rows.set('tenant-b', {
      ...emptyBranding,
      id: 'brand-b',
      tenantId: 'tenant-b',
      appKey: OTHER,
      logoVersion: 2,
    });
    const module = await Test.createTestingModule({
      controllers: [PublicPwaController],
      providers: [
        BrandingService,
        PublicPwaRateLimiter,
        LogoUploadRateLimiter,
        { provide: PrismaService, useValue: fake.prisma },
      ],
    }).compile();
    app = module.createNestApplication();
    // Como en producción detrás del proxy: la IP sale de X-Forwarded-For.
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
  });
  afterEach(() => app.close());

  const get = (path: string) => request(app.getHttpServer()).get(path);

  it('clave mal formada, inexistente, :file desconocido (incl. __proto__/constructor/../) y logo sin subir: mismo 404 en los 4 casos, cuerpo y cabeceras', async () => {
    const paths = [
      // clave mal formada
      '/public/pwa/corta/logo.png',
      '/public/pwa/corta/manifest.webmanifest',
      '/public/pwa/corta/icons/icon-192.png',
      // clave inexistente
      '/public/pwa/ZZZZZZZZZZZZZZZZZZZZZZZZ/logo.png',
      '/public/pwa/ZZZZZZZZZZZZZZZZZZZZZZZZ/manifest.webmanifest',
      '/public/pwa/ZZZZZZZZZZZZZZZZZZZZZZZZ/icons/icon-192.png',
      // logo sin subir
      `/public/pwa/${OTHER}/logo.png`,
      `/public/pwa/${OTHER}/icons/icon-512.png`,
      // :file desconocido
      `/public/pwa/${KEY}/icons/__proto__`,
      `/public/pwa/${KEY}/icons/constructor`,
      `/public/pwa/${KEY}/icons/toString`,
      `/public/pwa/${KEY}/icons/hasOwnProperty`,
      `/public/pwa/${KEY}/icons/..%2f..%2fetc%2fpasswd`,
      `/public/pwa/${KEY}/icons/icon-192.png%00`,
      `/public/pwa/${KEY}/icons/ICON-192.PNG`,
      `/public/pwa/${KEY}/icons/logo.png`,
    ];
    const responses = [];
    for (const p of paths) responses.push({ p, res: await get(p) });
    for (const { p, res } of responses) {
      expect({ p, status: res.status }).toEqual({ p, status: 404 });
      expect(res.text).toBe('{"message":"Not found"}');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(res.headers['x-robots-tag']).toBe('noindex');
      expect(strip(res.headers)).toEqual(strip(responses[0].res.headers));
    }
  });

  it('clave mal formada no toca Prisma en manifiesto, iconos y logo', async () => {
    fake.calls.length = 0;
    for (const key of [
      'corta',
      `${KEY}A`,
      `${KEY.slice(0, 23)}!`,
      '..%2f..%2fx',
      '%00',
      '__proto__',
    ]) {
      for (const tail of [
        'manifest.webmanifest',
        'icons/icon-192.png',
        'logo.png',
      ]) {
        const res = await get(`/public/pwa/${key}/${tail}`);
        expect(res.status).toBe(404);
      }
    }
    expect(fake.calls).toHaveLength(0);
  });

  it('121 peticiones/min desde la misma IP → 429 con Retry-After y no-store (manifiesto)', async () => {
    for (let i = 0; i < 120; i++) {
      expect(
        (await get(`/public/pwa/${KEY}/manifest.webmanifest`)).status,
      ).toBe(200);
    }
    const res = await get(`/public/pwa/${KEY}/manifest.webmanifest`);
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    // Otra IP sigue pudiendo.
    const other = await get(`/public/pwa/${KEY}/manifest.webmanifest`).set(
      'X-Forwarded-For',
      '203.0.113.9',
    );
    expect(other.status).toBe(200);
  });

  it('dos IPv6 del mismo /64 comparten contador por HTTP; otro /64 no', async () => {
    const ipv6 = (ip: string, path = '/public/pwa/corta/logo.png') =>
      get(path).set('X-Forwarded-For', ip);
    for (let i = 0; i < 120; i++) {
      expect((await ipv6('2001:db8:1:2::1')).status).toBe(404);
    }
    // Misma /64 con otra forma de escribirla y otro sufijo.
    expect((await ipv6('2001:0DB8:1:2:ffff:ffff:ffff:ffff')).status).toBe(429);
    expect((await ipv6('2001:db8:1:2:0:0:0:5')).status).toBe(429);
    expect((await ipv6('2001:db8:1:3::1')).status).toBe(404);
  });

  it('el manifiesto con todos los datos sensibles del taller no los filtra (tenantId, CIF, correo, teléfono, dirección)', async () => {
    const f = createFakePrisma({
      'tenant-zeta': {
        name: 'Zeta',
        tenantExtra: { taxId: 'B99999999', email: 'z@zeta.test' },
        settingsExtra: {
          taxId: 'B99999999',
          email: 'info@zeta.test',
          phone: '911222333',
          address: 'Avenida Zeta 1',
        },
      },
    });
    f.rows.set('tenant-zeta', {
      ...emptyBranding,
      id: 'brand-z',
      tenantId: 'tenant-zeta',
      appKey: KEY,
      logoVersion: 1,
      logoPng: LOGO,
    });
    const other = await createApp(f);
    try {
      const res = await request(other.getHttpServer()).get(
        `/public/pwa/${KEY}/manifest.webmanifest`,
      );
      expect(res.status).toBe(200);
      for (const secret of [
        'tenant-zeta',
        'tenantId',
        'B99999999',
        'zeta.test',
        '911222333',
        'Avenida Zeta',
      ])
        expect(res.text).not.toContain(secret);
      // El id del manifiesto es el de la marca, no el del tenant.
      expect(JSON.parse(res.text).id).toBe('/app/brand-z');
    } finally {
      await other.close();
    }
  });
});
