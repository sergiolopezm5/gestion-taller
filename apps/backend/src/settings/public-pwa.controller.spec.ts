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
    await app.init();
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
