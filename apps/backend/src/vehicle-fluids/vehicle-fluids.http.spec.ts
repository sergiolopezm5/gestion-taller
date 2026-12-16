import { INestApplication, Injectable, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidImageService } from './fluid-image.service';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import {
  FLUIDS_NOW,
  FLUIDS_PROVIDERS,
  FluidsProvider,
  FluidsSourceError,
  FluidVariant,
} from './lib/fluid-profile.types';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { htmlFixture, htmlResponse } from './testing/helpers';
import { VariantCache } from './variant-cache';
import { VehicleFluidsController } from './vehicle-fluids.controller';
import { VehicleFluidsService } from './vehicle-fluids.service';

/** El JWT se sustituye por un guard que lee usuario, taller y rol de cabeceras; el resto es real. */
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

describe('/vehicle-fluids (HTTP, controlador y guards reales)', () => {
  let app: INestApplication;
  let fake: FakeFluidsPrisma;
  let clock: { now: number };
  let castrol: any;
  const as = (tenant: string, role = 'ADMIN') => ({
    'x-tenant': tenant,
    'x-role': role,
    'x-user': `user-${tenant}`,
  });

  beforeEach(async () => {
    clock = { now: 1_800_000_000_000 };
    fake = new FakeFluidsPrisma();
    fake.setSettings('tenant-a', true, true);
    fake.setSettings('tenant-b', true, true);
    castrol = {
      source: 'CASTROL',
      isConfigured: () => true,
      searchByPlate: jest.fn(async () => [
        {
          sourceVehicleId: 'V1',
          make: 'Audi',
          model: 'A5',
          type: 'x',
          label: 'Audi A5',
        },
      ]),
      getProfile: jest.fn(async () => [
        {
          kind: 'ENGINE_OIL' as const,
          label: 'Motor',
          capacityText: '5 L',
          notes: [],
          products: [],
        },
      ]),
    } as FluidsProvider & Record<string, any>;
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
        { provide: FLUIDS_PROVIDERS, useValue: [castrol] },
        { provide: PrismaService, useValue: fake },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderAuth)
      .overrideGuard(TenantGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const lookup = (
    tenant: string,
    body: object = { plate: '5502 NCV' },
    role?: string,
  ) =>
    request(app.getHttpServer())
      .post('/vehicle-fluids/lookup')
      .set(as(tenant, role))
      .send(body);
  const select = (tenant: string, body: object, role?: string) =>
    request(app.getHttpServer())
      .post('/vehicle-fluids/select')
      .set(as(tenant, role))
      .send(body);

  it('roles: ADMINISTRATION lee (200) pero no consulta (403)', async () => {
    await request(app.getHttpServer())
      .get('/vehicle-fluids?plate=5502NCV')
      .set(as('tenant-a', 'ADMINISTRATION'))
      .expect(200);
    await lookup('tenant-a', undefined, 'ADMINISTRATION').expect(403);
    await select(
      'tenant-a',
      { plate: '5502NCV', source: 'CASTROL', sourceVehicleId: 'V1' },
      'ADMINISTRATION',
    ).expect(403);
    expect(castrol.searchByPlate).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'RECEPTIONIST', 'MECHANIC'])(
    '%s puede consultar',
    async (role) => {
      await lookup('tenant-a', undefined, role).expect(201);
    },
  );

  it('400 con matrícula inválida o source IADA', async () => {
    await lookup('tenant-a', { plate: 'HOLA' }).expect(400);
    await lookup('tenant-a', { plate: '5502NCV', source: 'IADA' }).expect(400);
    await request(app.getHttpServer())
      .get('/vehicle-fluids?plate=xx')
      .set(as('tenant-a'))
      .expect(400);
    await request(app.getHttpServer())
      .get('/vehicle-fluids')
      .set(as('tenant-a'))
      .expect(400);
  });

  it('400 FLUIDS_VARIANT_NOT_VERIFIED con un id que no salió del lookup', async () => {
    const res = await select('tenant-a', {
      plate: '5502NCV',
      source: 'CASTROL',
      sourceVehicleId: 'V1',
    }).expect(400);
    expect(res.body.code).toBe('FLUIDS_VARIANT_NOT_VERIFIED');
  });

  it('flujo completo y aislamiento: B no ve ni selecciona lo de A', async () => {
    await lookup('tenant-a').expect(201);
    const body = { plate: '5502NCV', source: 'CASTROL', sourceVehicleId: 'V1' };
    await select('tenant-b', body).expect(400);
    const ok = await select('tenant-a', body).expect(201);
    expect(ok.body).toMatchObject({
      status: 'OK',
      profile: { vehicleLabel: 'Audi A5' },
    });
    const a = await request(app.getHttpServer())
      .get('/vehicle-fluids?plate=5502-ncv')
      .set(as('tenant-a'))
      .expect(200);
    const b = await request(app.getHttpServer())
      .get('/vehicle-fluids?plate=5502NCV')
      .set(as('tenant-b'))
      .expect(200);
    expect(a.body.profiles).toHaveLength(1);
    expect(b.body.profiles).toEqual([]);
  });

  it('un tenantId en el cuerpo no cambia el taller (solo vale el del JWT)', async () => {
    await lookup('tenant-a', { plate: '5502NCV', tenantId: 'tenant-b' }).expect(
      201,
    );
    await select('tenant-b', {
      plate: '5502NCV',
      source: 'CASTROL',
      sourceVehicleId: 'V1',
      tenantId: 'tenant-a',
    }).expect(400);
  });

  it('429 con Retry-After y code FLUIDS_RATE_LIMITED; otro taller sigue', async () => {
    for (let i = 0; i < 30; i++) await lookup('tenant-a').expect(201);
    const res = await lookup('tenant-a').expect(429);
    expect(res.body).toMatchObject({
      statusCode: 429,
      code: 'FLUIDS_RATE_LIMITED',
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(res.headers['retry-after'])).toBe(res.body.retryAfterSeconds);
    await lookup('tenant-b').expect(201);
    clock.now += 3_600_001;
    await lookup('tenant-a').expect(201);
  });

  it('interruptores apagados: 201 con DISABLED y el GET sigue sirviendo', async () => {
    fake.setSettings('tenant-a', true, false);
    const res = await lookup('tenant-a').expect(201);
    expect(res.body).toEqual({ status: 'DISABLED' });
    expect(castrol.searchByPlate).not.toHaveBeenCalled();
    const list = await request(app.getHttpServer())
      .get('/vehicle-fluids?plate=5502NCV')
      .set(as('tenant-a'))
      .expect(200);
    // Sin datos del cliente: solo qué fuentes tienen variables (aquí, el Castrol falso).
    expect(list.body).toEqual({
      enabled: false,
      profiles: [],
      providers: [
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: false },
        { source: 'MOTUL', configured: false },
        { source: 'SHELL', configured: false },
        { source: 'ENI', configured: false },
        { source: 'IADA', configured: false },
      ],
    });
  });

  it('fuente caída: 201 con UNAVAILABLE, nunca 500', async () => {
    castrol.searchByPlate.mockRejectedValue(new FluidsSourceError('NETWORK'));
    const res = await lookup('tenant-a').expect(201);
    expect(res.body.status).toBe('UNAVAILABLE');
  });
});

describe('/vehicle-fluids/iada (HTTP, controlador y guards reales)', () => {
  const URL = 'https://iada.test/buscador.php';
  const PLATE = '5502NCV';
  const MAKE = 'd9fe4c31099efeab';
  const MODEL = '03090538f0b00f47';
  const TYPE = '709ab9376fa8ca99';
  let app: INestApplication;
  let fake: FakeFluidsPrisma;
  let clock: { now: number };
  let castrolVariant: FluidVariant;
  let fetchSpy: jest.SpyInstance;
  const as = (tenant: string, role = 'ADMIN') => ({
    'x-tenant': tenant,
    'x-role': role,
    'x-user': `user-${tenant}`,
  });
  const http = () => request(app.getHttpServer());

  function mockIada(overrides: Record<string, () => Response> = {}) {
    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async (_u, init) => {
        const action =
          new URLSearchParams(String(init?.body)).get('action') ?? '';
        if (overrides[action]) return overrides[action]();
        const file: Record<string, string> = {
          GetMakeList: 'iada-makes-cat1.html',
          GetModelList: 'iada-models-audi-eu.html',
          GetTypeList: 'iada-types-audi-a5-f5.html',
          TypeID2Recommendation: 'iada-recommendation-audi-a5-50tdi.html',
        };
        return file[action]
          ? htmlResponse(htmlFixture(file[action]))
          : htmlResponse('', 404);
      });
  }

  const makes = (t = 'tenant-a', role?: string) =>
    http().get('/vehicle-fluids/iada/makes').set(as(t, role));
  const models = (t: string, makeId: unknown, role?: string) =>
    http()
      .get('/vehicle-fluids/iada/models')
      .query({ makeId })
      .set(as(t, role));
  const types = (t: string, modelId: unknown, role?: string) =>
    http()
      .get('/vehicle-fluids/iada/types')
      .query({ modelId })
      .set(as(t, role));
  const iadaSelect = (t: string, body: object, role?: string) =>
    http().post('/vehicle-fluids/iada/select').set(as(t, role)).send(body);
  const cascade = async (t: string) => {
    await makes(t).expect(200);
    await models(t, MAKE).expect(200);
    await types(t, MODEL).expect(200);
  };

  beforeEach(async () => {
    process.env.FLUIDS_IADA_URL = URL;
    process.env.FLUIDS_IADA_REFERER = 'https://iada.test/buscador/';
    clock = { now: 1_800_000_000_000 };
    fake = new FakeFluidsPrisma();
    fake.setSettings('tenant-a', true, true);
    fake.setSettings('tenant-b', true, true);
    castrolVariant = {
      sourceVehicleId: '144886',
      make: 'Audi (EU)',
      model: 'A5, S5, RS 5',
      type: 'A5 50 TDI quattro (210 kW)',
      yearFrom: 2020,
      yearTo: 2025,
      label: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
    };
    const castrol = {
      source: 'CASTROL',
      isConfigured: () => true,
      searchByPlate: jest.fn(async () => [castrolVariant]),
      getProfile: jest.fn(async () => [
        {
          kind: 'ENGINE_OIL' as const,
          label: 'Motor',
          capacityText: '5 L',
          notes: [],
          products: [],
        },
      ]),
    } as FluidsProvider;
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
        { provide: FLUIDS_PROVIDERS, useValue: [castrol] },
        { provide: PrismaService, useValue: fake },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderAuth)
      .overrideGuard(TenantGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    mockIada();
  });
  afterEach(async () => {
    await app.close();
    delete process.env.FLUIDS_IADA_URL;
    delete process.env.FLUIDS_IADA_REFERER;
    jest.restoreAllMocks();
  });

  // supertest habla con el servidor local por http (no por fetch), así que el espía solo ve a IADA.
  it('roles: ADMINISTRATION recibe 403 en los 4 endpoints y no hay red', async () => {
    await makes('tenant-a', 'ADMINISTRATION').expect(403);
    await models('tenant-a', MAKE, 'ADMINISTRATION').expect(403);
    await types('tenant-a', MODEL, 'ADMINISTRATION').expect(403);
    await iadaSelect(
      'tenant-a',
      { plate: PLATE, typeId: TYPE },
      'ADMINISTRATION',
    ).expect(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'RECEPTIONIST', 'MECHANIC', 'SUPERADMIN'])(
    '%s puede usar los selectores y guardar',
    async (role) => {
      await makes('tenant-a', role).expect(200);
      await models('tenant-a', MAKE, role).expect(200);
      await types('tenant-a', MODEL, role).expect(200);
      await iadaSelect('tenant-a', { plate: PLATE, typeId: TYPE }, role).expect(
        201,
      );
    },
  );

  it('validación: ids raros o de más de 32 y matrícula inválida son 400 y no salen a la red', async () => {
    const bad = ['', 'a b', '../x', "x'y", '<script>', 'a'.repeat(33)];
    for (const id of bad) {
      await models('tenant-a', id).expect(400);
      await types('tenant-a', id).expect(400);
      await iadaSelect('tenant-a', { plate: PLATE, typeId: id }).expect(400);
    }
    await http()
      .get('/vehicle-fluids/iada/models')
      .set(as('tenant-a'))
      .expect(400);
    await http()
      .get('/vehicle-fluids/iada/types?modelId=a&modelId=b')
      .set(as('tenant-a'))
      .expect(400);
    await iadaSelect('tenant-a', { plate: 'HOLA', typeId: TYPE }).expect(400);
    await iadaSelect('tenant-a', { typeId: TYPE }).expect(400);
    await iadaSelect('tenant-a', { plate: PLATE }).expect(400);
    await iadaSelect('tenant-a', { plate: PLATE, typeId: { a: 1 } }).expect(
      400,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('categoría: sin parámetro CategoryID 1, con LCV CategoryID 2; un valor no válido es 400 sin red', async () => {
    const category = () =>
      fetchSpy.mock.calls.map(([, init]) =>
        new URLSearchParams(String((init as RequestInit).body)).get(
          'params[CategoryID]',
        ),
      );
    for (const bad of ['TRUCKS', '1', 'cars', 'LCV,CARS'])
      await http()
        .get('/vehicle-fluids/iada/makes')
        .query({ category: bad })
        .set(as('tenant-a'))
        .expect(400);
    await http()
      .get('/vehicle-fluids/iada/makes?category=LCV&category=CARS')
      .set(as('tenant-a'))
      .expect(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    await makes('tenant-a').expect(200);
    await http()
      .get('/vehicle-fluids/iada/makes')
      .query({ category: 'LCV' })
      .set(as('tenant-a'))
      .expect(200);
    await http()
      .get('/vehicle-fluids/iada/makes')
      .query({ category: 'CARS' })
      .set(as('tenant-a'))
      .expect(200); // ya en caché
    expect(category()).toEqual(['1', '2']);
  });

  it('forma de las respuestas: listas con id, label y años; sin el campo interno name', async () => {
    const m = await makes().expect(200);
    expect(m.body.status).toBe('OK');
    expect(m.body.items.find((i: any) => i.id === MAKE)).toEqual({
      id: MAKE,
      label: 'Audi (EU)',
    });
    const mo = await models('tenant-a', MAKE).expect(200);
    const a5 = mo.body.items.find((i: any) => i.id === MODEL);
    expect(a5).toEqual({
      id: MODEL,
      label: 'A5, S5, RS 5, F5 (2016-2025)',
      yearFrom: 2016,
      yearTo: 2025,
    });
    const open = mo.body.items.find((i: any) => /^A1, GB/.test(i.label));
    expect(open).toHaveProperty('yearFrom', 2018);
    expect(open).not.toHaveProperty('yearTo');
    const ty = await types('tenant-a', MODEL).expect(200);
    expect(
      ty.body.items
        .filter((i: any) => /A5 50 TDI quattro/.test(i.label))
        .map((i: any) => i.id),
    ).toEqual(['2d5f6023f0e8ac17', TYPE]);
    for (const body of [m.body, mo.body, ty.body])
      for (const item of body.items)
        expect(
          Object.keys(item).every((k) =>
            ['id', 'label', 'yearFrom', 'yearTo'].includes(k),
          ),
        ).toBe(true);
  });

  it('iada/select: 201 con el perfil (sin ids internos) y un tenantId del cuerpo se ignora', async () => {
    await cascade('tenant-a');
    const res = await iadaSelect('tenant-a', {
      plate: '5502-ncv',
      typeId: TYPE,
      tenantId: 'tenant-b',
      vehicleLabel: 'falsa',
    }).expect(201);
    expect(res.body.status).toBe('OK');
    expect(Object.keys(res.body.profile).sort()).toEqual([
      'components',
      'fetchedAt',
      'source',
      'sourceVehicleId',
      'vehicleLabel',
    ]);
    expect(res.body.profile).toMatchObject({
      source: 'IADA',
      sourceVehicleId: TYPE,
      vehicleLabel: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
    });
    expect(fake.profiles).toHaveLength(1);
    expect(fake.profiles[0]).toMatchObject({
      tenantId: 'tenant-a',
      plate: PLATE,
      createdById: 'user-tenant-a',
    });
  });

  it('aislamiento: el modelId y el typeId de A dan 400 en B y B no ve el perfil IADA de A', async () => {
    await cascade('tenant-a');
    await iadaSelect('tenant-a', { plate: PLATE, typeId: TYPE }).expect(201);
    fetchSpy.mockClear();
    const t = await types('tenant-b', MODEL).expect(400);
    expect(t.body.code).toBe('FLUIDS_IADA_NOT_VERIFIED');
    const s = await iadaSelect('tenant-b', {
      plate: PLATE,
      typeId: TYPE,
    }).expect(400);
    expect(s.body.code).toBe('FLUIDS_IADA_NOT_VERIFIED');
    expect(fetchSpy).not.toHaveBeenCalled();
    const a = await http()
      .get(`/vehicle-fluids?plate=${PLATE}`)
      .set(as('tenant-a'))
      .expect(200);
    const b = await http()
      .get(`/vehicle-fluids?plate=${PLATE}`)
      .set(as('tenant-b'))
      .expect(200);
    expect(a.body.profiles.map((p: any) => p.source)).toEqual(['IADA']);
    expect(b.body.profiles).toEqual([]);
    expect(fake.profiles.every((p) => p.tenantId === 'tenant-a')).toBe(true);
  });

  it('aislamiento: las marcas servidas al taller A no dejan a B pedir models con ese makeId (400) hasta que las pide', async () => {
    await makes('tenant-a').expect(200);
    await models('tenant-a', MAKE).expect(200);
    fetchSpy.mockClear();
    const denied = await models('tenant-b', MAKE).expect(400);
    expect(denied.body.code).toBe('FLUIDS_IADA_NOT_VERIFIED');
    // ni siquiera sale una petición a IADA por un id que B no ha visto
    expect(fetchSpy).not.toHaveBeenCalled();
    // B pide sus propias marcas y entonces sí puede (desde la caché del catálogo)
    await makes('tenant-b').expect(200);
    await models('tenant-b', MAKE).expect(200);
  });

  it('flujo desde el select de T-0071: iada MATCHED y los dos perfiles solo en el taller A', async () => {
    await http()
      .post('/vehicle-fluids/lookup')
      .set(as('tenant-a'))
      .send({ plate: PLATE })
      .expect(201);
    const res = await http()
      .post('/vehicle-fluids/select')
      .set(as('tenant-a'))
      .send({ plate: PLATE, source: 'CASTROL', sourceVehicleId: '144886' })
      .expect(201);
    expect(res.body).toMatchObject({
      status: 'OK',
      profile: { source: 'CASTROL' },
      iada: {
        status: 'MATCHED',
        profile: { source: 'IADA', sourceVehicleId: TYPE },
      },
    });
    const a = await http()
      .get(`/vehicle-fluids?plate=${PLATE}`)
      .set(as('tenant-a'))
      .expect(200);
    expect(a.body.profiles.map((p: any) => p.source).sort()).toEqual([
      'CASTROL',
      'IADA',
    ]);
    const b = await http()
      .get(`/vehicle-fluids?plate=${PLATE}`)
      .set(as('tenant-b'))
      .expect(200);
    expect(b.body.profiles).toEqual([]);
  });

  it('IADA caída en el select: 201 con iada UNAVAILABLE y el perfil de Castrol guardado (nunca 500)', async () => {
    mockIada({ GetMakeList: () => htmlResponse('<html>caído</html>') });
    await http()
      .post('/vehicle-fluids/lookup')
      .set(as('tenant-a'))
      .send({ plate: PLATE })
      .expect(201);
    const res = await http()
      .post('/vehicle-fluids/select')
      .set(as('tenant-a'))
      .send({ plate: PLATE, source: 'CASTROL', sourceVehicleId: '144886' })
      .expect(201);
    expect(res.body).toMatchObject({
      status: 'OK',
      iada: { status: 'UNAVAILABLE' },
    });
    expect(fake.profiles.map((p) => p.source)).toEqual(['CASTROL']);
  });

  it.each([
    ['plan no permitido', false, true],
    ['taller apagado', true, false],
  ])(
    '%s: DISABLED en los 4 endpoints y ni una petición a IADA',
    async (_n, allowed, enabled) => {
      fake.setSettings('tenant-a', allowed, enabled);
      for (const res of [
        await makes().expect(200),
        await models('tenant-a', MAKE).expect(200),
        await types('tenant-a', MODEL).expect(200),
        await iadaSelect('tenant-a', { plate: PLATE, typeId: TYPE }).expect(
          201,
        ),
      ])
        expect(res.body).toEqual({ status: 'DISABLED' });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(fake.profiles).toHaveLength(0);
    },
  );

  it('sin FLUIDS_IADA_URL: UNAVAILABLE en los 4 endpoints, sin red; el select de Castrol sigue OK', async () => {
    delete process.env.FLUIDS_IADA_URL;
    for (const res of [
      await makes().expect(200),
      await models('tenant-a', MAKE).expect(200),
      await types('tenant-a', MODEL).expect(200),
      await iadaSelect('tenant-a', { plate: PLATE, typeId: TYPE }).expect(201),
    ])
      expect(res.body).toEqual({ status: 'UNAVAILABLE' });
    await http()
      .post('/vehicle-fluids/lookup')
      .set(as('tenant-a'))
      .send({ plate: PLATE })
      .expect(201);
    const sel = await http()
      .post('/vehicle-fluids/select')
      .set(as('tenant-a'))
      .send({ plate: PLATE, source: 'CASTROL', sourceVehicleId: '144886' })
      .expect(201);
    expect(sel.body).toMatchObject({
      status: 'OK',
      iada: { status: 'UNAVAILABLE' },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('cupo: las listas desde caché no gastan, un id no verificado tampoco, y el 429 llega con Retry-After', async () => {
    await cascade('tenant-a'); // 3 operaciones
    for (let i = 0; i < 40; i++) await makes().expect(200); // caché
    for (let i = 0; i < 40; i++)
      await iadaSelect('tenant-a', { plate: PLATE, typeId: 'ffff0000' }).expect(
        400,
      );
    for (let i = 0; i < 27; i++)
      await iadaSelect('tenant-a', { plate: PLATE, typeId: TYPE }).expect(201);
    const res = await iadaSelect('tenant-a', {
      plate: PLATE,
      typeId: TYPE,
    }).expect(429);
    expect(res.body).toMatchObject({
      statusCode: 429,
      code: 'FLUIDS_RATE_LIMITED',
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    // el cupo es por taller
    await cascade('tenant-b');
    await iadaSelect('tenant-b', { plate: PLATE, typeId: TYPE }).expect(201);
  });

  it('la petición saliente lleva el Referer configurado y ningún dato del cliente', async () => {
    await cascade('tenant-a');
    await iadaSelect('tenant-a', { plate: '5502 NCV', typeId: TYPE }).expect(
      201,
    );
    expect(fetchSpy.mock.calls).toHaveLength(4);
    for (const [url, init] of fetchSpy.mock.calls) {
      expect(url).toBe(URL);
      expect((init.headers as Record<string, string>).Referer).toBe(
        'https://iada.test/buscador/',
      );
      expect(String(init.body)).not.toMatch(/5502|tenant|user-/i);
    }
  });
});
