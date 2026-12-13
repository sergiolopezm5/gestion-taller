import {
  HttpException,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { DisplayScreensService } from './display-screens.service';
import { PublicDisplayController } from './display-screens.controller';

const TOKEN = 'a1b2c3d4e5f6';
const LOGO = Buffer.from('PNG-LOGO');

function setup(
  opts: {
    screen?: Record<string, unknown> | null;
    logoVersion?: number | null;
    companyLogoUrl?: string | null;
    logoBytes?: Buffer | null;
  } = {},
) {
  const screen =
    opts.screen === undefined
      ? {
          id: 'scr-1',
          tenantId: 't1',
          name: 'TV',
          theme: 'DARK',
          sizeInches: 55,
          revokedAt: null,
          lastSeenAt: new Date(),
        }
      : opts.screen;
  const prisma: any = {
    displayScreen: {
      findUnique: jest.fn().mockResolvedValue(screen),
      update: jest.fn(),
    },
    tenantBranding: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          opts.logoVersion == null ? null : { logoVersion: opts.logoVersion },
        ),
      findUnique: jest
        .fn()
        .mockResolvedValue(
          opts.logoBytes === undefined
            ? { logoPng: LOGO }
            : opts.logoBytes
              ? { logoPng: opts.logoBytes }
              : null,
        ),
    },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({
        companyName: 'Taller',
        companyLogoUrl: opts.companyLogoUrl ?? null,
        brandColor: '#112233',
        tvShowCustomerName: false,
        tvRotationSeconds: 15,
      }),
    },
  };
  const shopDay: any = {
    getDay: jest.fn().mockResolvedValue({
      date: '2026-12-07',
      arrivals: [],
      arrivalsWithoutTime: [],
      vehicles: [],
    }),
  };
  return { prisma, service: new DisplayScreensService(prisma, shopDay) };
}

describe('TV: shop.logoUrl', () => {
  it('con logo subido apunta a la ruta de la propia TV con la versión', async () => {
    const { service, prisma } = setup({
      logoVersion: 4,
      companyLogoUrl: 'https://old.example/l.png',
    });
    const res = await service.getTodayForToken(TOKEN);
    expect(res.shop.logoUrl).toBe(`/api/display/${TOKEN}/logo.png?v=4`);
    // Solo se pide la versión, nunca los Bytes, y del taller de la pantalla.
    const call = prisma.tenantBranding.findFirst.mock.calls[0][0];
    expect(call.select).toEqual({ logoVersion: true });
    expect(call.where.tenantId).toBe('t1');
  });

  it('el token se codifica en la URL', async () => {
    const { service } = setup({ logoVersion: 1 });
    const res = await service.getTodayForToken('a b/c?d');
    expect(res.shop.logoUrl).toBe('/api/display/a%20b%2Fc%3Fd/logo.png?v=1');
  });

  it('sin logo subido, companyLogoUrl solo si es https:', async () => {
    const ok = setup({ companyLogoUrl: 'https://old.example/l.png' });
    expect((await ok.service.getTodayForToken(TOKEN)).shop.logoUrl).toBe(
      'https://old.example/l.png',
    );
  });

  it.each([
    'http://old.example/l.png',
    'javascript:alert(1)',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'ftp://x.example/l.png',
    '//old.example/l.png',
    '/relativa/l.png',
    'no es una url',
    '',
  ])('companyLogoUrl %p → logoUrl null', async (url) => {
    const { service } = setup({ companyLogoUrl: url });
    expect((await service.getTodayForToken(TOKEN)).shop.logoUrl).toBeNull();
  });

  it('sin logo ni URL → null', async () => {
    const { service } = setup();
    expect((await service.getTodayForToken(TOKEN)).shop.logoUrl).toBeNull();
  });
});

describe('TV: GET /display/:token/logo.png', () => {
  it('devuelve los bytes del logo del taller de la pantalla', async () => {
    const { service, prisma } = setup();
    const png = await service.getLogoForToken(TOKEN);
    expect(png.equals(LOGO)).toBe(true);
    expect(prisma.tenantBranding.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      select: { logoPng: true },
    });
  });

  it('token revocado o inexistente → el mismo error que today', async () => {
    for (const screen of [
      null,
      { id: 's', tenantId: 't1', revokedAt: new Date() },
    ]) {
      const { service } = setup({ screen });
      const logoError = await service.getLogoForToken(TOKEN).catch((e) => e);
      const todayError = await service.getTodayForToken(TOKEN).catch((e) => e);
      expect(logoError).toBeInstanceOf(UnauthorizedException);
      expect(logoError.getResponse()).toEqual(todayError.getResponse());
    }
  });

  it('sin logo → 404; con token revocado no llega a leer el logo', async () => {
    const none = setup({ logoBytes: null });
    await expect(none.service.getLogoForToken(TOKEN)).rejects.toMatchObject({
      status: 404,
    });
    const revoked = setup({ screen: null });
    await revoked.service.getLogoForToken(TOKEN).catch(() => undefined);
    expect(revoked.prisma.tenantBranding.findUnique).not.toHaveBeenCalled();
  });

  it('comparte el limitador con today: 120 por minuto y token', async () => {
    const { service } = setup();
    for (let i = 0; i < 60; i++) await service.getLogoForToken(TOKEN);
    for (let i = 0; i < 60; i++) await service.getTodayForToken(TOKEN);
    const error = await service.getLogoForToken(TOKEN).catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(429);
    // Otro token no se ve afectado.
    await expect(service.getLogoForToken('otro-token')).resolves.toBeDefined();
  });

  it('el mapa queda acotado aunque lleguen muchos tokens distintos y la clave es el hash, no el token', async () => {
    const { service } = setup();
    service.limiter.maxEntries = 50;
    for (let i = 0; i < 120; i++) await service.getLogoForToken(TOKEN);
    await expect(service.getLogoForToken(TOKEN)).rejects.toMatchObject({
      status: 429,
    });
    // Cientos de tokens distintos llenan y desbordan el mapa varias veces.
    for (let i = 0; i < 300; i++) await service.getLogoForToken(`otro-${i}`);
    expect(service.limiter.size).toBeLessThanOrEqual(50);
    // Un token enorme ocupa en el mapa lo mismo que uno normal (hash de longitud fija).
    await service.getLogoForToken('x'.repeat(16_000)).catch(() => undefined);
    const keys = [...(service.limiter as any).windows.keys()] as string[];
    expect(Math.max(...keys.map((k) => k.length))).toBeLessThanOrEqual(64);
  });

  it('expulsa por antigüedad: el token que entró primero es el que se libera', async () => {
    const { service } = setup();
    service.limiter.maxEntries = 3;
    for (const t of ['a', 'b', 'c']) await service.getLogoForToken(t);
    await service.getLogoForToken('d'); // expulsa 'a', no vacía el mapa
    expect(service.limiter.size).toBe(3);
  });

  describe('HTTP', () => {
    let app: INestApplication;
    const service = { getLogoForToken: jest.fn(), getTodayForToken: jest.fn() };
    beforeAll(async () => {
      const module = await Test.createTestingModule({
        controllers: [PublicDisplayController],
        providers: [{ provide: DisplayScreensService, useValue: service }],
      }).compile();
      app = module.createNestApplication();
      await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    });
    afterAll(() => app.close());

    it('image/png con Cache-Control private, max-age=86400 (nunca public ni immutable)', async () => {
      service.getLogoForToken.mockResolvedValue(LOGO);
      const res = await request(app.getHttpServer()).get(
        `/display/${TOKEN}/logo.png?v=2`,
      );
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['cache-control']).toBe('private, max-age=86400');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(service.getLogoForToken).toHaveBeenCalledWith(TOKEN);
    });

    it('token revocado → 401 igual que today y sin Cache-Control de logo', async () => {
      service.getLogoForToken.mockRejectedValue(
        new UnauthorizedException('Pantalla no autorizada o revocada'),
      );
      const res = await request(app.getHttpServer()).get(
        `/display/${TOKEN}/logo.png`,
      );
      expect(res.status).toBe(401);
      expect(res.headers['cache-control']).toBeUndefined();
    });
  });
});
