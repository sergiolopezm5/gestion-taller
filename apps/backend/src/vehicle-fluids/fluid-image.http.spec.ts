import {
  INestApplication,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { sharp } from '../common/image/sharp';
import { PrismaService } from '../prisma/prisma.service';
import { solidPng } from '../settings/testing/logo-fixtures';
import { FluidImageService } from './fluid-image.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import {
  FLUIDS_IMAGE_DEPS,
  FLUIDS_NOW,
  FLUIDS_PROVIDERS,
  FLUIDS_LIMITS,
} from './lib/fluid-profile.types';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import {
  FakeImageResponse,
  fakeImageTransport,
} from './testing/fake-image-transport';
import { VariantCache } from './variant-cache';
import { VehicleFluidsController } from './vehicle-fluids.controller';
import { VehicleFluidsService } from './vehicle-fluids.service';

/** Sin cabecera `x-tenant` no hay sesión: 401, como haría el JWT. */
@Injectable()
class HeaderAuth {
  canActivate(context: any) {
    const req = context.switchToHttp().getRequest();
    if (!req.headers['x-tenant']) throw new UnauthorizedException();
    req.user = {
      userId: 'user-1',
      tenantId: req.headers['x-tenant'],
      role: req.headers['x-role'] ?? 'ADMIN',
    };
    return true;
  }
}

const PLATE = '5502NCV';
const IMG = 'https://img.example.com/oil/12.png';
const START = 1_800_000_000_000;
const NOT_FOUND = {
  statusCode: 404,
  code: 'FLUIDS_IMAGE_NOT_FOUND',
  message: 'Imagen no disponible',
};

describe('GET /vehicle-fluids/images/:source/:productId (HTTP, guards reales)', () => {
  let app: INestApplication;
  let fake: FakeFluidsPrisma;
  let clock: { now: number };
  let limiter: FluidsLimiterService;
  let transport: ReturnType<typeof fakeImageTransport>;
  let respond: (o: any) => FakeImageResponse;
  let png: Buffer;
  const saved = { ...process.env };
  const as = (tenant: string, role = 'ADMIN') => ({
    'x-tenant': tenant,
    'x-role': role,
  });
  const img = (
    path = 'CASTROL/12',
    tenant = 'tenant-a',
    role?: string,
    plate: string | null = PLATE,
  ) =>
    request(app.getHttpServer())
      .get(`/vehicle-fluids/images/${path}${plate ? `?plate=${plate}` : ''}`)
      .set(as(tenant, role));
  const profile = (tenantId: string, source: string, components: object[]) =>
    fake.profiles.push({
      id: `p-${fake.profiles.length}`,
      tenantId,
      plate: PLATE,
      source,
      sourceVehicleId: 'v',
      vehicleLabel: 'Coche',
      fetchedAt: new Date(START),
      createdById: 'u',
      data: { v: 2, components },
    });
  const oil = (products: object[]) => ({
    kind: 'ENGINE_OIL',
    label: 'Motor',
    capacityText: '5 L',
    notes: [],
    products,
  });
  const prod = (extra: object) => ({
    name: 'Aceite',
    role: 'RECOMMENDED',
    ...extra,
  });

  beforeAll(async () => {
    png = await solidPng(800, 600);
  });
  beforeEach(async () => {
    process.env.FLUIDS_IMAGE_HOSTS = 'img.example.com';
    process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.test';
    clock = { now: START };
    fake = new FakeFluidsPrisma();
    fake.setSettings('tenant-a', true, true);
    fake.setSettings('tenant-b', true, true);
    respond = () => ({ body: png });
    transport = fakeImageTransport((o) => respond(o));
    profile('tenant-a', 'CASTROL', [
      oil([prod({ productId: '12', imageUrl: IMG })]),
      {
        ...oil([prod({ name: 'Líquido', productId: '99', imageUrl: IMG })]),
        kind: 'COOLANT',
      },
      {
        ...oil([prod({ name: 'Frenos', productId: '98', imageUrl: IMG })]),
        kind: 'BRAKE',
      },
    ]);
    const module = await Test.createTestingModule({
      controllers: [VehicleFluidsController],
      providers: [
        VehicleFluidsService,
        FluidsLimiterService,
        VariantCache,
        FluidProfileStore,
        FluidImageService,
        IadaService,
        IadaCatalogCache,
        IadaTenantCache,
        IadaFluidsProvider,
        { provide: FLUIDS_NOW, useValue: () => clock.now },
        { provide: FLUIDS_PROVIDERS, useValue: [] },
        {
          provide: FLUIDS_IMAGE_DEPS,
          useValue: { request: transport.request },
        },
        { provide: PrismaService, useValue: fake },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderAuth)
      .overrideGuard(TenantGuard)
      .useValue({ canActivate: () => true })
      .compile();
    limiter = module.get(FluidsLimiterService);
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(async () => {
    await app.close();
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  it('el controlador usa JwtAuthGuard, TenantGuard y RolesGuard', () => {
    expect(Reflect.getMetadata('__guards__', VehicleFluidsController)).toEqual([
      JwtAuthGuard,
      TenantGuard,
      RolesGuard,
    ]);
  });

  describe('autenticación y roles', () => {
    it('sin sesión: 401 y no se toca nada', async () => {
      await request(app.getHttpServer())
        .get(`/vehicle-fluids/images/CASTROL/12?plate=${PLATE}`)
        .expect(401);
      expect(transport.calls).toHaveLength(0);
      expect(fake.fluidProductImage.findUnique).not.toHaveBeenCalled();
    });

    it.each([
      'ADMIN',
      'RECEPTIONIST',
      'ADMINISTRATION',
      'MECHANIC',
      'SUPERADMIN',
    ])('%s puede pedir la imagen (200)', async (role) => {
      await img('CASTROL/12', 'tenant-a', role)
        .expect(200)
        .expect('Content-Type', 'image/webp');
    });

    it('un rol que no está en los de lectura no pasa (403) y no sale a la red', async () => {
      // Todos los roles reales de la app leen; un rol desconocido (p. ej. de otro producto)
      // no debe llegar al servicio. RolesGuard lo rechaza o falla, nunca sirve la imagen.
      const res = await img('CASTROL/12', 'tenant-a', 'GUEST');
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.headers['content-type']).not.toMatch(/image/);
      expect(transport.calls).toHaveLength(0);
    });
  });

  describe('validación de parámetros (400)', () => {
    it.each([
      ['source inválido', 'FOO/12'],
      ['source en minúsculas', 'castrol/12'],
      ['productId con espacio', 'CASTROL/a%20b'],
      ['productId con punto', 'CASTROL/a.b'],
      ['productId con punto y coma', 'CASTROL/a%3Bb'],
      ['productId con dólar', 'CASTROL/a%24b'],
      ['productId con comillas', 'CASTROL/a%22b'],
      ['productId con "../" codificado', 'CASTROL/..%2f'],
      ['productId de 101 caracteres', `CASTROL/${'a'.repeat(101)}`],
      ['productId con tilde', 'CASTROL/%C3%B1'],
      ['productId con URL codificada', 'CASTROL/https%3A%2F%2Fevil.test'],
    ])('%s', async (_n, path) => {
      const res = await img(path);
      expect(res.status).toBe(400);
      expect(transport.calls).toHaveLength(0);
      expect(fake.fluidProductImage.findUnique).not.toHaveBeenCalled();
    });

    it('matrícula ausente, mala o con la forma de un objeto', async () => {
      await img('CASTROL/12', 'tenant-a', undefined, null).expect(400);
      await img('CASTROL/12', 'tenant-a', undefined, 'HOLA').expect(400);
      await img('CASTROL/12', 'tenant-a', undefined, 'x%5B%5D=1').expect(400);
      expect(transport.calls).toHaveLength(0);
    });

    it('productId de 100 caracteres es válido (404: no está en el perfil)', async () => {
      const res = await img(`CASTROL/${'a'.repeat(100)}`).expect(404);
      expect(res.body).toEqual(NOT_FOUND);
    });

    it('una URL en query (url, imageUrl) se ignora: la de origen sale del perfil', async () => {
      await request(app.getHttpServer())
        .get(
          `/vehicle-fluids/images/CASTROL/12?plate=${PLATE}&url=https://evil.test/x.png`,
        )
        .set(as('tenant-a'))
        .expect((res) => expect([200, 400]).toContain(res.status));
      for (const call of transport.calls)
        expect(call.hostname).toBe('img.example.com');
    });
  });

  describe('respuesta correcta', () => {
    it('200 con WebP, nosniff, ETag y Cache-Control privado de un día', async () => {
      const res = await img().expect(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, max-age=86400');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(res.headers.etag).toMatch(/^"fi-[0-9a-f]{16}"$/);
      const meta = await sharp(res.body).metadata();
      expect(meta).toMatchObject({ format: 'webp', width: 512 });
      expect(meta.exif).toBeUndefined();
    });

    it('la matrícula se acepta con guiones y en minúsculas', async () => {
      await img('CASTROL/12', 'tenant-a', undefined, '5502-ncv').expect(200);
    });

    it('If-None-Match con el ETag: 304 sin cuerpo y con las mismas cabeceras', async () => {
      const first = await img().expect(200);
      const res = await request(app.getHttpServer())
        .get(`/vehicle-fluids/images/CASTROL/12?plate=${PLATE}`)
        .set(as('tenant-a'))
        .set('If-None-Match', first.headers.etag)
        .expect(304);
      expect(res.text ?? '').toBe('');
      expect(res.headers.etag).toBe(first.headers.etag);
      expect(res.headers['cache-control']).toBe('private, max-age=86400');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(transport.calls).toHaveLength(1);
    });

    it('If-None-Match de otra versión: 200 completo', async () => {
      await request(app.getHttpServer())
        .get(`/vehicle-fluids/images/CASTROL/12?plate=${PLATE}`)
        .set(as('tenant-a'))
        .set('If-None-Match', '"fi-0000000000000000"')
        .expect(200);
    });

    it('IADA: la imagen sale de og:image', async () => {
      profile('tenant-a', 'IADA', [
        oil([prod({ productId: 'techplus-0w30' })]),
      ]);
      respond = (o) =>
        o.hostname === 'www.iada.test'
          ? {
              headers: { 'content-type': 'text/html' },
              body: Buffer.from(
                '<meta property="og:image" content="https://img.example.com/iada/t.png">',
              ),
            }
          : { body: png };
      const res = await img('IADA/techplus-0w30').expect(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(transport.calls[0].path).toBe('/product/techplus-0w30/');
      expect(transport.calls[1].path).toBe('/iada/t.png');
    });
  });

  describe('404 uniforme', () => {
    it('producto ajeno, desconocido, sin imagen por tipo y MISSING: mismo cuerpo exacto', async () => {
      // MISSING: el segundo producto del taller, con la fuente devolviendo 404.
      fake.profiles[0].data.components[0].products.push(
        prod({ name: 'Roto', productId: '13', imageUrl: IMG }),
      );
      respond = () => ({ status: 404 });
      const missing = await img('CASTROL/13').expect(404);
      expect(fake.images[0].status).toBe('MISSING');
      const missingAgain = await img('CASTROL/13').expect(404);
      const foreign = await img('CASTROL/12', 'tenant-b').expect(404);
      const unknown = await img('CASTROL/777').expect(404);
      const notOil = await img('CASTROL/98').expect(404);
      for (const res of [missing, missingAgain, foreign, unknown, notOil]) {
        expect(res.body).toEqual(NOT_FOUND);
        expect(res.headers['cache-control'] ?? '').not.toContain(
          'max-age=86400',
        );
      }
    });

    it('un producto con imagen guardada de otro taller no se filtra: 404 igual que uno inexistente', async () => {
      await img().expect(200);
      const foreign = await img('CASTROL/12', 'tenant-b').expect(404);
      const missing = await img('CASTROL/555', 'tenant-b').expect(404);
      expect(foreign.body).toEqual(missing.body);
      expect(foreign.headers['content-length']).toBe(
        missing.headers['content-length'],
      );
    });

    it('hosts vacíos o interruptor apagado: 404 sin red', async () => {
      process.env.FLUIDS_IMAGE_HOSTS = '';
      await img().expect(404);
      process.env.FLUIDS_IMAGE_HOSTS = 'img.example.com';
      fake.setSettings('tenant-a', true, false);
      const res = await img().expect(404);
      expect(res.body).toEqual(NOT_FOUND);
      expect(transport.calls).toHaveLength(0);
    });

    it('apagado pero ya guardada: se sigue sirviendo', async () => {
      await img().expect(200);
      fake.setSettings('tenant-a', false, false);
      await img().expect(200);
      expect(transport.calls).toHaveLength(1);
    });
  });

  describe('429', () => {
    it('cupo de descargas agotado: 429 con Retry-After y code; lo guardado y otro taller siguen', async () => {
      await img().expect(200); // guardada
      // La descarga de arriba ya gastó 1 del cupo.
      for (let i = 1; i < FLUIDS_LIMITS.IMAGES_PER_TENANT_HOUR; i++)
        limiter.acquireImage('tenant-a');
      fake.profiles[0].data.components[0].products.push(
        prod({
          name: 'Nuevo',
          productId: '14',
          imageUrl: IMG.replace('12', '14'),
        }),
      );
      const callsBefore = transport.calls.length;
      const res = await img('CASTROL/14').expect(429);
      expect(res.body).toMatchObject({
        statusCode: 429,
        code: 'FLUIDS_RATE_LIMITED',
      });
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(Number(res.headers['retry-after'])).toBe(
        res.body.retryAfterSeconds,
      );
      expect(transport.calls).toHaveLength(callsBefore);
      // Lo ya guardado sigue sirviéndose con el cupo agotado.
      await img('CASTROL/12').expect(200);
      // Otro taller no se ve afectado.
      profile('tenant-b', 'CASTROL', [
        oil([prod({ productId: '12', imageUrl: IMG })]),
      ]);
      await img('CASTROL/12', 'tenant-b').expect(200);
      clock.now += 3_600_001;
      await img('CASTROL/14').expect(200);
    });
  });

  describe('GET /vehicle-fluids (lo que ve el cliente)', () => {
    it('ningún producto lleva imageUrl ni la URL de origen; imageAvailable correcto', async () => {
      profile('tenant-a', 'IADA', [
        oil([prod({ productId: 'techplus-0w30' })]),
      ]);
      fake.profiles[0].data.components[0].products.push(
        prod({ name: 'Sin id', imageUrl: IMG }),
        prod({ name: 'Sin imagen', productId: '15' }),
      );
      const res = await request(app.getHttpServer())
        .get(`/vehicle-fluids?plate=${PLATE}`)
        .set(as('tenant-a'))
        .expect(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain('imageUrl');
      expect(text).not.toContain('img.example.com');
      const flags = (source: string) =>
        res.body.profiles
          .find((p: any) => p.source === source)
          .components.flatMap((c: any) =>
            c.products.map((p: any) => [p.name, p.imageAvailable]),
          );
      expect(flags('CASTROL')).toEqual([
        ['Aceite', true],
        ['Sin id', false],
        ['Sin imagen', false],
        ['Líquido', true],
        ['Frenos', false],
      ]);
      expect(flags('IADA')).toEqual([['Aceite', true]]);
    });

    it('el otro taller no ve perfiles ajenos ni sus imágenes', async () => {
      const res = await request(app.getHttpServer())
        .get(`/vehicle-fluids?plate=${PLATE}`)
        .set(as('tenant-b'))
        .expect(200);
      expect(res.body.profiles).toEqual([]);
    });
  });
});
