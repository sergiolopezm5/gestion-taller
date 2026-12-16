import { HttpException, Logger, NotFoundException } from '@nestjs/common';
import { sharp } from '../common/image/sharp';
import { solidJpeg, solidPng, SVG } from '../settings/testing/logo-fixtures';
import { FluidImageService } from './fluid-image.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { FLUIDS_LIMITS } from './lib/fluid-profile.types';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import {
  FakeImageResponse,
  fakeImageTransport,
} from './testing/fake-image-transport';

const T1 = 'tenant-a';
const T2 = 'tenant-b';
const PLATE = '5502NCV';
const URL_IMG = 'https://img.example.com/oil/12.png';
const START = 1_800_000_000_000;
const PAGE_HOST = 'www.iada.test';
const html = (body: string, status = 200): FakeImageResponse => ({
  status,
  headers: { 'content-type': 'text/html; charset=UTF-8' },
  body: Buffer.from(body),
});
const DAY = 24 * 60 * 60 * 1000;

const product = (extra: object) => ({
  name: 'Aceite',
  role: 'RECOMMENDED',
  ...extra,
});
const component = (kind: string, products: object[]) => ({
  kind,
  label: kind,
  capacityText: '5 L',
  notes: [],
  products,
});

describe('FluidImageService', () => {
  let png: Buffer;
  let prisma: FakeFluidsPrisma;
  let clock: { now: number };
  let limiter: FluidsLimiterService;
  let service: FluidImageService;
  let transport: ReturnType<typeof fakeImageTransport>;
  let respond: (options: any) => FakeImageResponse;
  let warn: jest.SpyInstance;
  let page: () => FakeImageResponse;
  const saved = { ...process.env };

  const addProfile = (
    tenantId: string,
    source: string,
    components: object[],
    plate = PLATE,
  ) =>
    prisma.profiles.push({
      id: `p-${prisma.profiles.length}`,
      tenantId,
      plate,
      source,
      sourceVehicleId: 'v',
      vehicleLabel: 'Coche',
      fetchedAt: new Date(START),
      createdById: 'u',
      data: { v: 2, components },
    });
  const castrolProfile = (tenantId = T1, plate = PLATE) =>
    addProfile(
      tenantId,
      'CASTROL',
      [
        component('ENGINE_OIL', [
          product({ productId: '12', imageUrl: URL_IMG }),
        ]),
        component('COOLANT', [product({ productId: '99', imageUrl: URL_IMG })]),
        component('BRAKE', [product({ productId: '98', imageUrl: URL_IMG })]),
      ],
      plate,
    );
  const iadaProfile = (tenantId = T1) =>
    addProfile(tenantId, 'IADA', [
      component('ENGINE_OIL', [product({ productId: 'techplus-0w30' })]),
    ]);

  const build = (deps: object | undefined = { request: transport.request }) => {
    const now = () => clock.now;
    limiter = new FluidsLimiterService(now);
    const store = new FluidProfileStore(prisma as never, now);
    service = new FluidImageService(
      prisma as never,
      store,
      limiter,
      deps as never,
      now,
    );
  };
  const setTransport = (r: typeof respond, gated = false) => {
    respond = r;
    transport = fakeImageTransport(
      (o) => (o.hostname === PAGE_HOST ? page() : respond(o)),
      gated,
    );
    build();
  };
  const get = (
    tenant = T1,
    source: 'CASTROL' | 'TOTALENERGIES' | 'IADA' = 'CASTROL',
    productId = '12',
    inm?: string,
    plate = PLATE,
  ) => service.getImage(tenant, plate, source, productId, inm);
  const notFound = async (p: Promise<unknown>) => {
    const error = await p.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotFoundException);
    expect((error as NotFoundException).getResponse()).toEqual({
      statusCode: 404,
      code: 'FLUIDS_IMAGE_NOT_FOUND',
      message: 'Imagen no disponible',
    });
  };
  const pageCalls = () =>
    transport.calls.filter((c) => c.hostname === PAGE_HOST);
  const imageCalls = () =>
    transport.calls.filter((c) => c.hostname !== PAGE_HOST);
  const imageRows = () => prisma.images.map((i) => ({ ...i, data: undefined }));

  beforeAll(async () => {
    png = await solidPng(800, 600);
  });
  beforeEach(() => {
    process.env.FLUIDS_IMAGE_HOSTS = 'img.example.com';
    process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.test/';
    prisma = new FakeFluidsPrisma();
    prisma.setSettings(T1, true, true);
    prisma.setSettings(T2, true, true);
    clock = { now: START };
    page = () =>
      html(
        '<html><head><meta property="og:image" content="https://img.example.com/iada/t.png"></head></html>',
      );
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    setTransport(() => ({ body: png }));
  });
  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  describe('descarga y guardado', () => {
    it('Castrol: descarga, guarda WebP ≤ 512 px y la segunda vez sirve de la BD sin red', async () => {
      castrolProfile();
      const first = await get();
      expect(imageCalls()).toHaveLength(1);
      expect(transport.calls[0]).toMatchObject({
        protocol: 'https:',
        hostname: 'img.example.com',
        path: '/oil/12.png',
      });
      const meta = await sharp(first.data as Buffer).metadata();
      expect(meta).toMatchObject({ format: 'webp', width: 512, height: 384 });
      expect(prisma.images).toHaveLength(1);
      expect(prisma.images[0]).toMatchObject({
        source: 'CASTROL',
        productId: '12',
        status: 'OK',
        contentType: 'image/webp',
        etag: first.etag,
      });
      const second = await get();
      expect(imageCalls()).toHaveLength(1);
      expect(second.etag).toBe(first.etag);
      expect(Buffer.compare(second.data as Buffer, first.data as Buffer)).toBe(
        0,
      );
    });

    it('solo se envían User-Agent, Accept y Accept-Encoding: nada del taller', async () => {
      castrolProfile();
      await get();
      const sent = transport.calls[0];
      expect(Object.keys(sent.headers).sort()).toEqual([
        'Accept',
        'Accept-Encoding',
        'User-Agent',
      ]);
      expect(JSON.stringify(sent)).not.toContain(T1);
      expect(JSON.stringify(sent)).not.toContain(PLATE);
    });

    it('IADA: lee og:image de la página de producto (descarga segura) y descarga esa imagen', async () => {
      iadaProfile();
      const result = await get(T1, 'IADA', 'techplus-0w30');
      expect(result.data).toBeDefined();
      expect(pageCalls()).toHaveLength(1);
      expect(pageCalls()[0]).toMatchObject({
        protocol: 'https:',
        hostname: PAGE_HOST,
        path: '/product/techplus-0w30/',
      });
      expect(Object.keys(pageCalls()[0].headers).sort()).toEqual([
        'Accept',
        'Accept-Encoding',
        'User-Agent',
      ]);
      expect(imageCalls()[0]).toMatchObject({
        hostname: 'img.example.com',
        path: '/iada/t.png',
      });
      expect(prisma.images[0]).toMatchObject({
        source: 'IADA',
        productId: 'techplus-0w30',
        status: 'OK',
      });
    });

    it('Castrol con castrol.com: sigue el 301 a www.castrol.com y guarda la imagen (T-0085)', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 'castrol.com,www.castrol.com';
      addProfile(T1, 'CASTROL', [
        component('ENGINE_OIL', [
          product({
            productId: '463737',
            imageUrl: 'https://castrol.com/dam/edge_0w30.jpg?variant=1',
          }),
        ]),
      ]);
      setTransport((o) =>
        o.hostname === 'castrol.com'
          ? {
              status: 301,
              headers: {
                location: 'https://www.castrol.com/dam/edge_0w30.jpg?variant=1',
              },
            }
          : { body: png },
      );
      const result = await get(T1, 'CASTROL', '463737');
      expect(result.etag).toBeTruthy();
      expect(transport.calls.map((c) => `${c.hostname}${c.path}`)).toEqual([
        'castrol.com/dam/edge_0w30.jpg?variant=1',
        'www.castrol.com/dam/edge_0w30.jpg?variant=1',
      ]);
      expect(prisma.images[0]).toMatchObject({
        productId: '463737',
        status: 'OK',
      });
    });

    it('IADA: la página de producto que redirige a /en/ se sigue (GLYCO eCOOL, T-0085)', async () => {
      addProfile(T1, 'IADA', [
        component('COOLANT', [product({ productId: 'glyco-e-cool' })]),
      ]);
      let pageHits = 0;
      page = () =>
        pageHits++ === 0
          ? {
              status: 301,
              headers: {
                location: 'https://www.iada.test/en/product/glyco-e-cool/',
              },
            }
          : html(
              '<html><head><meta property="og:image" content="https://img.example.com/iada/g.png"></head></html>',
            );
      setTransport(() => ({ body: png }));
      const result = await get(T1, 'IADA', 'glyco-e-cool');
      expect(result.etag).toBeTruthy();
      expect(pageCalls().map((c) => c.path)).toEqual([
        '/product/glyco-e-cool/',
        '/en/product/glyco-e-cool/',
      ]);
      expect(prisma.images[0]).toMatchObject({
        productId: 'glyco-e-cool',
        status: 'OK',
      });
    });

    it('redirección a un host fuera de la lista: 404 sin seguirla y sin caché negativa (D-464)', async () => {
      castrolProfile();
      setTransport(() => ({
        status: 302,
        headers: { location: 'https://evil.example.com/x.png' },
      }));
      await notFound(get());
      expect(imageCalls()).toHaveLength(1);
      expect(prisma.images).toHaveLength(0);
    });

    it('JPEG de la fuente también se convierte a WebP', async () => {
      castrolProfile();
      const jpeg = await solidJpeg(600, 600);
      setTransport(() => ({
        body: jpeg,
        headers: { 'content-type': 'image/jpeg' },
      }));
      const { data } = await get();
      expect((await sharp(data as Buffer).metadata()).format).toBe('webp');
    });
  });

  describe('autorización por perfil del taller (SEC-58)', () => {
    it('producto de otro taller: 404 y no se consulta la tabla global', async () => {
      castrolProfile(T2);
      await notFound(get(T1));
      expect(prisma.fluidProductImage.findUnique).not.toHaveBeenCalled();
      expect(imageCalls()).toHaveLength(0);
    });

    it('otra matrícula, producto desconocido u otra fuente: 404 sin tabla global', async () => {
      castrolProfile();
      await notFound(get(T1, 'CASTROL', '12', undefined, '1234BBB'));
      await notFound(get(T1, 'CASTROL', '777'));
      await notFound(get(T1, 'TOTALENERGIES', '12'));
      await notFound(get(T1, 'IADA', '12'));
      expect(prisma.fluidProductImage.findUnique).not.toHaveBeenCalled();
      expect(imageCalls()).toHaveLength(0);
    });

    it('aunque la imagen ya esté en la tabla global, otro taller sin perfil no la recibe', async () => {
      castrolProfile();
      await get();
      await notFound(get(T2));
    });

    it('refrigerante (T-0085): se descarga y se sirve como el aceite', async () => {
      castrolProfile();
      const result = await get(T1, 'CASTROL', '99');
      expect(result.etag).toBeTruthy();
      expect(imageCalls()).toHaveLength(1);
    });

    it('producto que no es aceite de motor ni refrigerante: 404 sin tabla ni red', async () => {
      castrolProfile();
      await notFound(get(T1, 'CASTROL', '98'));
      expect(prisma.fluidProductImage.findUnique).not.toHaveBeenCalled();
      expect(imageCalls()).toHaveLength(0);
    });

    it('matrícula inválida: 400', async () => {
      const error = await get(T1, 'CASTROL', '12', undefined, 'HOLA').catch(
        (e: unknown) => e,
      );
      expect((error as HttpException).getStatus()).toBe(400);
    });

    it('toda consulta a vehicleFluidProfile lleva el tenantId del que pide', async () => {
      castrolProfile();
      castrolProfile(T2);
      await get(T1);
      await get(T2);
      await notFound(get('tenant-x'));
      const profileCalls = prisma.wheres.filter((w) =>
        w.op.startsWith('profile.'),
      );
      expect(profileCalls.length).toBeGreaterThanOrEqual(3);
      expect(profileCalls.map((w) => w.where.tenantId)).toEqual([
        T1,
        T2,
        'tenant-x',
      ]);
      for (const w of profileCalls) expect(w.where.tenantId).toBeTruthy();
    });

    it('reutilización entre talleres: el segundo, con su propio perfil, no sale a la red', async () => {
      castrolProfile(T1);
      castrolProfile(T2);
      const a = await get(T1);
      const b = await get(T2);
      expect(imageCalls()).toHaveLength(1);
      expect(b.etag).toBe(a.etag);
      expect(prisma.images).toHaveLength(1);
      // El segundo taller no gasta cupo de descargas.
      const spy = jest.spyOn(limiter, 'acquireImage');
      await get(T2);
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('If-None-Match', () => {
    it('ETag igual: sin cuerpo y sin leer los bytes; débil y lista también casan', async () => {
      castrolProfile();
      const { etag } = await get();
      prisma.fluidProductImage.findUnique.mockClear();
      for (const header of [etag, `W/${etag}`, `"x", ${etag}`, '*']) {
        const r = await get(T1, 'CASTROL', '12', header);
        expect(r).toEqual({ etag });
      }
      for (const [args] of prisma.fluidProductImage.findUnique.mock.calls)
        expect(args.select.data).toBeUndefined();
      const other = await get(T1, 'CASTROL', '12', '"otro"');
      expect(other.data).toBeDefined();
    });

    it('304 también tras una descarga nueva', async () => {
      castrolProfile();
      const first = await get();
      prisma.images.length = 0;
      const again = await get(T1, 'CASTROL', '12', first.etag);
      expect(again).toEqual({ etag: first.etag });
    });
  });

  describe('fallos definitivos y caché negativa MISSING (7 días)', () => {
    it('og:image ausente: fila MISSING, 404, y sin red hasta pasados 7 días', async () => {
      iadaProfile();
      page = () => html('<html><head></head></html>');
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(imageRows()).toHaveLength(1);
      expect(prisma.images[0]).toMatchObject({
        status: 'MISSING',
        data: null,
        etag: null,
      });
      expect(imageCalls()).toHaveLength(0);

      const pagesBefore = pageCalls().length;
      clock.now += 7 * DAY - 1000;
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(pageCalls()).toHaveLength(pagesBefore);

      clock.now += 2000;
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(pageCalls()).toHaveLength(pagesBefore + 1);
    });

    it('MISSING se recupera: pasados 7 días y con imagen válida pasa a OK', async () => {
      iadaProfile();
      page = () => html('<html></html>');
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      page = () =>
        html(
          '<meta property="og:image" content="https://img.example.com/ok.png">',
        );
      clock.now += 7 * DAY + 1;
      const r = await get(T1, 'IADA', 'techplus-0w30');
      expect(r.data).toBeDefined();
      expect(prisma.images).toHaveLength(1);
      expect(prisma.images[0].status).toBe('OK');
    });

    it('404 de la fuente (Castrol): MISSING', async () => {
      castrolProfile();
      setTransport(() => ({ status: 404 }));
      await notFound(get());
      expect(prisma.images[0]).toMatchObject({ status: 'MISSING' });
      await notFound(get());
      expect(imageCalls()).toHaveLength(1);
    });

    it('el contenido no es una imagen válida (SVG como image/png, firma ≠ tipo, enorme): MISSING', async () => {
      castrolProfile();
      setTransport(() => ({ body: SVG }));
      await notFound(get());
      expect(prisma.images[0].status).toBe('MISSING');

      prisma.images.length = 0;
      setTransport(() => ({
        body: png,
        headers: { 'content-type': 'image/jpeg' },
      }));
      await notFound(get());
      expect(prisma.images[0].status).toBe('MISSING');
    });

    it('cuerpo de más de 1 MB o Content-Length mayor: MISSING', async () => {
      castrolProfile();
      setTransport(() => ({
        headers: { 'content-type': 'image/png', 'content-length': '2000000' },
      }));
      await notFound(get());
      expect(prisma.images[0].status).toBe('MISSING');
    });

    it('3xx de la fuente: definitivo, no se sigue', async () => {
      castrolProfile();
      setTransport(() => ({
        status: 302,
        headers: { location: 'https://127.0.0.1/' },
      }));
      await notFound(get());
      expect(imageCalls()).toHaveLength(1);
      expect(prisma.images[0].status).toBe('MISSING');
    });

    it('og:image con host fuera de la lista: 404, sin fila y sin descargar', async () => {
      iadaProfile();
      page = () =>
        html(
          '<meta property="og:image" content="https://evil.example.org/a.png">',
        );
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(prisma.images).toHaveLength(0);
      expect(imageCalls()).toHaveLength(0);
    });

    it('og:image inseguro (http: o con credenciales): MISSING sin descargar', async () => {
      iadaProfile();
      page = () =>
        html(
          '<meta property="og:image" content="http://img.example.com/a.png">',
        );
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(imageCalls()).toHaveLength(0);
      expect(prisma.images[0]?.status).toBe('MISSING');
    });

    it('página de IADA con 404 o 410: MISSING', async () => {
      iadaProfile();
      page = () => html('', 410);
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(prisma.images[0]?.status).toBe('MISSING');
    });
  });

  describe('fallos transitorios: sin fila y enfriamiento de 15 min', () => {
    it.each([
      ['5xx', { status: 503 }],
      ['403 (WAF)', { status: 403 }],
      ['429', { status: 429 }],
      ['error de red', { netError: true }],
    ])('%s', async (_n, response) => {
      castrolProfile();
      setTransport(() => response);
      await notFound(get());
      expect(prisma.images).toHaveLength(0);
      expect(imageCalls()).toHaveLength(1);

      clock.now += FLUIDS_LIMITS.IMAGE_TRANSIENT_COOLDOWN_MS - 1000;
      await notFound(get());
      expect(imageCalls()).toHaveLength(1);

      clock.now += 2000;
      respond = () => ({ body: png });
      const ok = await get();
      expect(ok.data).toBeDefined();
      expect(imageCalls()).toHaveLength(2);
    });

    it('el enfriamiento no gasta cupo de descargas', async () => {
      castrolProfile();
      setTransport(() => ({ status: 503 }));
      await notFound(get());
      const spy = jest.spyOn(limiter, 'acquireImage');
      await notFound(get());
      expect(spy).not.toHaveBeenCalled();
    });

    it('la página de IADA con 5xx o 403 es transitoria (sin fila)', async () => {
      iadaProfile();
      page = () => html('', 503);
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      page = () => html('', 403);
      clock.now += 16 * 60 * 1000;
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(prisma.images).toHaveLength(0);
    });

    it('página de IADA que falla (red): transitorio, sin fila', async () => {
      iadaProfile();
      page = () => ({ netError: true });
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(prisma.images).toHaveLength(0);
    });
  });

  describe('página de IADA y cola de descargas', () => {
    it.each([
      ['http', 'http://www.iada.test'],
      ['IP literal', 'https://8.8.8.8'],
      ['sin esquema', 'www.iada.test'],
    ])('FLUIDS_IADA_SITE_URL %s: 404 sin red ni fila', async (_n, url) => {
      iadaProfile();
      process.env.FLUIDS_IADA_SITE_URL = url;
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(transport.calls).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
    });

    it('la página de IADA se pide solo a su host y con tope de 2 MB', async () => {
      iadaProfile();
      page = () => ({
        headers: {
          'content-type': 'text/html',
          'content-length': String(2_000_001),
        },
        body: Buffer.from('x'),
      });
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(pageCalls()).toHaveLength(1);
      expect(imageCalls()).toHaveLength(0);
      expect(prisma.images[0]?.status).toBe('MISSING');
    });

    it('cola de imágenes llena: 404 sin gastar cupo, sin red y sin fila', async () => {
      castrolProfile();
      jest.spyOn(limiter, 'imageQueueFull').mockReturnValue(true);
      const spy = jest.spyOn(limiter, 'acquireImage');
      await notFound(get());
      expect(spy).not.toHaveBeenCalled();
      expect(transport.calls).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
    });

    it('la descarga de imagen no ocupa los huecos de run (lookup/select)', async () => {
      castrolProfile();
      setTransport(() => ({ body: png }), true);
      const pending = get();
      await new Promise((r) => setTimeout(r, 20));
      let ran = false;
      await limiter.run('T1', async () => {
        ran = true;
      });
      expect(ran).toBe(true);
      transport.release();
      await pending;
    });
  });

  describe('deduplicación en vuelo', () => {
    it('dos peticiones simultáneas: una sola descarga y un solo cupo', async () => {
      castrolProfile();
      setTransport(() => ({ body: png }), true);
      const spy = jest.spyOn(limiter, 'acquireImage');
      const a = get();
      const b = get();
      await new Promise((r) => setTimeout(r, 20));
      transport.release();
      const [ra, rb] = await Promise.all([a, b]);
      expect(imageCalls()).toHaveLength(1);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(rb.etag).toBe(ra.etag);
      expect(prisma.fluidProductImage.upsert).toHaveBeenCalledTimes(1);
    });

    it('el que se une desde otro taller tampoco consume cupo', async () => {
      castrolProfile(T1);
      castrolProfile(T2);
      setTransport(() => ({ body: png }), true);
      const spy = jest.spyOn(limiter, 'acquireImage');
      const a = get(T1);
      const b = get(T2);
      await new Promise((r) => setTimeout(r, 20));
      transport.release();
      await Promise.all([a, b]);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith(T1);
      expect(imageCalls()).toHaveLength(1);
    });

    it('si la descarga en vuelo falla, ambos reciben 404 y el siguiente reintento sale limpio', async () => {
      castrolProfile();
      setTransport(() => ({ status: 404 }), true);
      const a = get();
      const b = get();
      await new Promise((r) => setTimeout(r, 20));
      transport.release();
      await notFound(a);
      await notFound(b);
      expect(imageCalls()).toHaveLength(1);
    });
  });

  describe('interruptores y configuración', () => {
    it.each([
      ['plan apagado', [false, true]],
      ['taller apagado', [true, false]],
      ['sin ajustes', null],
    ])('%s: sin request ni fetch si hay que descargar', async (_n, flags) => {
      castrolProfile();
      iadaProfile();
      if (flags) prisma.setSettings(T1, flags[0], flags[1]);
      else prisma.settings = [];
      await notFound(get());
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(imageCalls()).toHaveLength(0);
      expect(pageCalls()).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
    });

    it('con los interruptores apagados lo ya guardado se sigue sirviendo (y el 304)', async () => {
      castrolProfile();
      const first = await get();
      prisma.setSettings(T1, false, false);
      const again = await get();
      expect(again.etag).toBe(first.etag);
      expect(again.data).toBeDefined();
      expect(await get(T1, 'CASTROL', '12', first.etag)).toEqual({
        etag: first.etag,
      });
      expect(imageCalls()).toHaveLength(1);
    });

    it('FLUIDS_IMAGE_HOSTS vacía o ausente: 404 sin red ni fila', async () => {
      castrolProfile();
      iadaProfile();
      for (const value of ['', '  ,, ']) {
        process.env.FLUIDS_IMAGE_HOSTS = value;
        await notFound(get());
        await notFound(get(T1, 'IADA', 'techplus-0w30'));
      }
      delete process.env.FLUIDS_IMAGE_HOSTS;
      await notFound(get());
      expect(imageCalls()).toHaveLength(0);
      expect(pageCalls()).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
    });

    it('imageUrl guardada con host fuera de la lista: 404 sin red ni fila; cambiar el entorno surte efecto', async () => {
      castrolProfile();
      process.env.FLUIDS_IMAGE_HOSTS = 'otro.example.com';
      await notFound(get());
      expect(imageCalls()).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
      process.env.FLUIDS_IMAGE_HOSTS = 'IMG.example.com , otro.example.com';
      expect((await get()).data).toBeDefined();
    });

    it('imageUrl http: o ausente en el perfil: 404 sin red', async () => {
      addProfile(T1, 'CASTROL', [
        component('ENGINE_OIL', [
          product({
            productId: '12',
            imageUrl: 'http://img.example.com/a.png',
          }),
          product({ productId: '13' }),
        ]),
      ]);
      await notFound(get(T1, 'CASTROL', '12'));
      await notFound(get(T1, 'CASTROL', '13'));
      expect(imageCalls()).toHaveLength(0);
    });

    it('IADA sin FLUIDS_IADA_SITE_URL: 404 sin red ni fila', async () => {
      iadaProfile();
      delete process.env.FLUIDS_IADA_SITE_URL;
      await notFound(get(T1, 'IADA', 'techplus-0w30'));
      expect(pageCalls()).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
    });

    it('slug de IADA no válido en el perfil guardado (mayúsculas, "/"): 404 sin fetch', async () => {
      addProfile(T1, 'IADA', [
        component('ENGINE_OIL', [
          product({ productId: 'Tech_Plus' }),
          product({ productId: '..-x' }),
        ]),
      ]);
      await notFound(get(T1, 'IADA', 'Tech_Plus'));
      await notFound(get(T1, 'IADA', '..-x'));
      expect(pageCalls()).toHaveLength(0);
    });
  });

  describe('límite por taller', () => {
    // Un componente admite 10 productos como mucho: se reparten en varios de aceite de motor.
    const many = (n: number) =>
      addProfile(
        T1,
        'CASTROL',
        Array.from({ length: Math.ceil(n / 10) }, (_c, c) =>
          component(
            'ENGINE_OIL',
            Array.from({ length: Math.min(10, n - c * 10) }, (_v, k) => {
              const id = c * 10 + k + 1;
              return product({
                name: `Aceite ${id}`,
                productId: String(id),
                imageUrl: `https://img.example.com/oil/${id}.png`,
              });
            }),
          ),
        ),
      );

    it('60 descargas nuevas por hora y la 61 da 429 con Retry-After; servir lo guardado no cuenta', async () => {
      many(61);
      for (let i = 1; i <= 60; i++) await get(T1, 'CASTROL', String(i));
      expect(imageCalls()).toHaveLength(60);
      const error = (await get(T1, 'CASTROL', '61').catch(
        (e: unknown) => e,
      )) as HttpException;
      expect(error.getStatus()).toBe(429);
      expect(error.getResponse()).toMatchObject({
        code: 'FLUIDS_RATE_LIMITED',
        retryAfterSeconds: expect.any(Number),
      });
      expect(imageCalls()).toHaveLength(60);
      // Servir lo ya guardado sigue funcionando con el cupo agotado.
      expect((await get(T1, 'CASTROL', '1')).data).toBeDefined();
      // Otro taller no se ve afectado.
      addProfile(T2, 'CASTROL', [
        component('ENGINE_OIL', [
          product({
            productId: '61',
            imageUrl: 'https://img.example.com/oil/61.png',
          }),
        ]),
      ]);
      expect((await get(T2, 'CASTROL', '61')).data).toBeDefined();
    }, 30_000);

    it('pasada la hora vuelve a haber cupo', async () => {
      many(61);
      for (let i = 1; i <= 60; i++) await get(T1, 'CASTROL', String(i));
      await expect(get(T1, 'CASTROL', '61')).rejects.toMatchObject({
        status: 429,
      });
      clock.now += 3_600_001;
      expect((await get(T1, 'CASTROL', '61')).data).toBeDefined();
    }, 30_000);

    it('una descarga transitoria sí gasta cupo (salió a la red)', async () => {
      castrolProfile();
      setTransport(() => ({ status: 503 }));
      const spy = jest.spyOn(limiter, 'acquireImage');
      await notFound(get());
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Motul (T-0088)', () => {
    const MOTUL_IMG =
      'https://azupim01.motul.com/media/motulData/IM/bigweb/motul_111657_8100_X-clean+%20EFE_1L_0W30__png.png';
    const motulProfile = (tenantId = T1) =>
      addProfile(tenantId, 'MOTUL', [
        component('ENGINE_OIL', [
          product({ productId: '17724', imageUrl: MOTUL_IMG }),
        ]),
      ]);
    const getMotul = (tenant = T1) =>
      service.getImage(tenant, PLATE, 'MOTUL', '17724', undefined);

    it('host de Motul fuera de FLUIDS_IMAGE_HOSTS: 404 sin red ni fila', async () => {
      motulProfile();
      await notFound(getMotul());
      expect(transport.calls).toHaveLength(0);
      expect(prisma.images).toHaveLength(0);
    });

    it('host fuera de FLUIDS_IMAGE_HOSTS: avisa una vez en el log con fuente y host, sin matrícula', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        motulProfile();
        await notFound(getMotul());
        await notFound(getMotul());
        const messages = warn.mock.calls.map((c) => String(c[0]));
        const hostWarnings = messages.filter((m) =>
          m.includes('host=azupim01.motul.com'),
        );
        expect(hostWarnings).toHaveLength(1);
        expect(hostWarnings[0]).toContain('fuente=MOTUL');
        expect(hostWarnings[0]).toContain('FLUIDS_IMAGE_HOSTS');
        expect(hostWarnings[0]).not.toContain(PLATE);
        expect(hostWarnings[0]).not.toContain(T1);
      } finally {
        warn.mockRestore();
      }
    });

    it('con azupim01.motul.com permitido: se descarga con la ruta y la consulta tal cual y se guarda', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 'img.example.com,azupim01.motul.com';
      motulProfile();
      const result = await getMotul();
      expect(result.data).toBeDefined();
      expect(transport.calls).toHaveLength(1);
      expect(transport.calls[0]).toMatchObject({
        protocol: 'https:',
        hostname: 'azupim01.motul.com',
      });
      expect(transport.calls[0].path).toContain('motul_111657_8100');
      expect(prisma.images[0]).toMatchObject({
        source: 'MOTUL',
        productId: '17724',
        status: 'OK',
      });
      // La segunda vez sale de la BD.
      await getMotul();
      expect(transport.calls).toHaveLength(1);
    });

    it('la imagen es del perfil del taller: otro taller sin perfil MOTUL recibe 404', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 'azupim01.motul.com';
      motulProfile(T1);
      await getMotul(T1);
      transport.calls.length = 0;
      await notFound(getMotul(T2));
      expect(transport.calls).toHaveLength(0);
    });

    it('un perfil CASTROL no autoriza una imagen pedida como MOTUL', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 'img.example.com,azupim01.motul.com';
      castrolProfile();
      await notFound(service.getImage(T1, PLATE, 'MOTUL', '12', undefined));
      expect(transport.calls).toHaveLength(0);
    });
  });

  describe('Shell: FLUIDS_IMAGE_HOSTS con prefijo de ruta (T-0089, D-490)', () => {
    const PREFIX = 's3.amazonaws.com/oats.packshots/';
    const SHELL_IMG =
      'https://s3.amazonaws.com/oats.packshots/shell/lubematch/shell/001F2651.png';
    const shellProfile = (imageUrl = SHELL_IMG, tenantId = T1) =>
      addProfile(tenantId, 'SHELL', [
        component('ENGINE_OIL', [product({ productId: '001F2651', imageUrl })]),
      ]);
    const getShell = (tenant = T1) =>
      service.getImage(tenant, PLATE, 'SHELL', '001F2651', undefined);
    const messages = (spy: jest.SpyInstance) =>
      spy.mock.calls.map((c) => String(c[0]));

    beforeEach(() => {
      process.env.FLUIDS_IMAGE_HOSTS = `img.example.com,${PREFIX}`;
    });

    it('dentro del prefijo: se descarga, se guarda y la segunda vez sale de la BD', async () => {
      shellProfile();
      setTransport(() => ({ body: png }));
      const result = await getShell();
      expect(result.data).toBeDefined();
      expect(transport.calls).toHaveLength(1);
      expect(transport.calls[0]).toMatchObject({
        hostname: 's3.amazonaws.com',
        path: '/oats.packshots/shell/lubematch/shell/001F2651.png',
      });
      expect(prisma.images[0]).toMatchObject({
        source: 'SHELL',
        productId: '001F2651',
        status: 'OK',
      });
      await getShell();
      expect(transport.calls).toHaveLength(1);
    });

    it.each([
      'https://s3.amazonaws.com/otro-bucket/a.png',
      'https://s3.amazonaws.com/oats.packshots-otro/a.png',
      'https://s3.amazonaws.com/oats.packshots/../otro/a.png',
      'https://s3.amazonaws.com/oats.packshots/%2e%2e/otro/a.png',
      'https://s3.amazonaws.com/oats.packshots%2f..%2fotro/a.png',
      'https://s3.amazonaws.com/oats.packshots//a.png',
    ])(
      'imageUrl guardada fuera del prefijo (%s): 404 sin red ni fila',
      async (url) => {
        shellProfile(url);
        setTransport(() => ({ body: png }));
        await notFound(getShell());
        expect(transport.calls).toHaveLength(0);
        expect(prisma.images).toHaveLength(0);
      },
    );

    it('solo el host en la lista (sin ruta): cualquier ruta del host, como antes', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 'cdn.example.com';
      shellProfile('https://cdn.example.com/otro-bucket/a.png');
      setTransport(() => ({ body: png }));
      expect((await getShell()).data).toBeDefined();
    });

    it('s3.amazonaws.com solo host se ignora: 404 sin red (host compartido)', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 's3.amazonaws.com';
      shellProfile();
      setTransport(() => ({ body: png }));
      await notFound(getShell());
      expect(transport.calls).toHaveLength(0);
    });

    it('redirección a otro prefijo del mismo host: 404 sin seguirla y sin caché negativa', async () => {
      shellProfile();
      setTransport(() => ({
        status: 302,
        headers: { location: 'https://s3.amazonaws.com/otro-bucket/a.png' },
      }));
      await notFound(getShell());
      expect(transport.calls).toHaveLength(1);
      expect(prisma.images).toHaveLength(0);
    });

    it('redirección a otro host: 404 sin seguirla y sin caché negativa', async () => {
      shellProfile();
      setTransport(() => ({
        status: 302,
        headers: { location: 'https://evil.example.net/oats.packshots/a.png' },
      }));
      await notFound(getShell());
      expect(transport.calls).toHaveLength(1);
      expect(prisma.images).toHaveLength(0);
    });

    it('redirección dentro del prefijo: se sigue', async () => {
      shellProfile();
      setTransport((o) =>
        o.path.endsWith('001F2651.png')
          ? {
              status: 301,
              headers: { location: '/oats.packshots/shell/nueva.png' },
            }
          : { body: png },
      );
      expect((await getShell()).data).toBeDefined();
      expect(transport.calls.map((c) => c.path)).toEqual([
        '/oats.packshots/shell/lubematch/shell/001F2651.png',
        '/oats.packshots/shell/nueva.png',
      ]);
    });

    it('el aviso de host no permitido no incluye la ruta, matrícula ni taller', async () => {
      const spy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        shellProfile('https://s3.amazonaws.com/otro-bucket/secreto/a.png');
        await notFound(getShell());
        await notFound(getShell());
        const warnings = messages(spy).filter((m) =>
          m.includes('host=s3.amazonaws.com'),
        );
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('fuente=SHELL');
        expect(warnings[0]).not.toContain('otro-bucket');
        expect(warnings[0]).not.toContain('secreto');
        expect(warnings[0]).not.toContain(PLATE);
        expect(warnings[0]).not.toContain(T1);
      } finally {
        spy.mockRestore();
      }
    });

    it('con un host que no está en la lista el aviso lo dice, también sin ruta', async () => {
      const spy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        shellProfile('https://otro.example.net/oats.packshots/secreto/a.png');
        await notFound(getShell());
        const warnings = messages(spy).filter((m) =>
          m.includes('host=otro.example.net'),
        );
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('no está en FLUIDS_IMAGE_HOSTS');
        expect(warnings[0]).not.toContain('secreto');
      } finally {
        spy.mockRestore();
      }
    });

    it('la imagen es del perfil del taller: otro taller sin perfil SHELL recibe 404', async () => {
      shellProfile();
      setTransport(() => ({ body: png }));
      await getShell(T1);
      transport.calls.length = 0;
      await notFound(getShell(T2));
      expect(transport.calls).toHaveLength(0);
    });

    it('una entrada con ruta inválida en el entorno se ignora y no ensancha la lista', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = 's3.amazonaws.com/oats.packshots/../';
      shellProfile();
      setTransport(() => ({ body: png }));
      await notFound(getShell());
      expect(transport.calls).toHaveLength(0);
    });
  });

  describe('logs', () => {
    it('solo fuente, tipo, motivo y estado: sin matrícula, taller ni URL', async () => {
      castrolProfile();
      setTransport(() => ({ status: 503 }));
      await notFound(get());
      expect(warn).toHaveBeenCalled();
      const text = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(text).toContain('CASTROL');
      expect(text).toContain('503');
      expect(text).not.toContain(PLATE);
      expect(text).not.toContain(T1);
      expect(text).not.toContain('img.example.com');
    });
  });

  describe('errores inesperados', () => {
    it('un fallo de la BD al guardar no se disfraza de 404', async () => {
      castrolProfile();
      prisma.fluidProductImage.upsert.mockRejectedValueOnce(new Error('db'));
      await expect(get()).rejects.toThrow('db');
      expect(prisma.images).toHaveLength(0);
    });
  });
});
