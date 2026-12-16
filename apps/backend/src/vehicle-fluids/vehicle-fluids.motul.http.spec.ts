import { INestApplication, Injectable, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { PrismaService } from '../prisma/prisma.service';
import { FluidImageService } from './fluid-image.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { FLUID_IMAGE_SOURCES, FLUID_SOURCE_DEFS } from './lib/fluid-sources';
import { FLUIDS_PROVIDERS, FluidsProvider } from './lib/fluid-profile.types';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { VariantCache } from './variant-cache';
import { VehicleFluidsController } from './vehicle-fluids.controller';
import { VehicleFluidsService } from './vehicle-fluids.service';

/** T-0088: `MOTUL` se acepta en lookup, select e imágenes; una fuente inventada se rechaza. */

@Injectable()
class HeaderAuth {
  canActivate(context: any) {
    const req = context.switchToHttp().getRequest();
    req.user = {
      userId: 'user-a',
      tenantId: req.headers['x-tenant'] ?? 'tenant-a',
      role: req.headers['x-role'] ?? 'ADMIN',
    };
    return true;
  }
}

const PLATE = '5502NCV';

describe('/vehicle-fluids con Motul (HTTP)', () => {
  let app: INestApplication;
  let fake: FakeFluidsPrisma;
  let motul: FluidsProvider & Record<string, any>;
  const as = (tenant: string, role = 'ADMIN') => ({
    'x-tenant': tenant,
    'x-role': role,
  });
  const post = (path: string, body: object, tenant = 'tenant-a') =>
    request(app.getHttpServer()).post(path).set(as(tenant)).send(body);

  beforeEach(async () => {
    fake = new FakeFluidsPrisma();
    fake.setSettings('tenant-a', true, true);
    fake.setSettings('tenant-b', true, true);
    motul = {
      source: 'MOTUL',
      isConfigured: () => true,
      searchByPlate: jest.fn(async () => [
        {
          sourceVehicleId: '144886',
          make: 'Audi (EU)',
          model: 'A5',
          type: 'A5 50 TDI',
          label: 'Audi (EU) A5 50 TDI',
        },
      ]),
      getProfile: jest.fn(async () => [
        {
          kind: 'ENGINE_OIL' as const,
          label: 'Motor',
          capacityText: '6,1 L',
          notes: [],
          products: [
            {
              name: 'MOTUL 8100',
              role: 'RECOMMENDED' as const,
              productId: '17724',
              imageUrl: 'https://azupim01.motul.com/x.png',
            },
          ],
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
        { provide: FLUIDS_PROVIDERS, useValue: [motul] },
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

  it('el registro: MOTUL está en las fuentes por matrícula y en las de imagen', () => {
    expect(FLUID_SOURCE_DEFS.map((d) => d.source)).toContain('MOTUL');
    expect(FLUID_IMAGE_SOURCES).toEqual([
      'CASTROL',
      'TOTALENERGIES',
      'MOTUL',
      'SHELL',
      'ENI',
      'IADA',
    ]);
  });

  it('lookup con source MOTUL: 201 y variantes', async () => {
    const res = await post('/vehicle-fluids/lookup', {
      plate: PLATE,
      source: 'MOTUL',
    }).expect(201);
    expect(res.body).toMatchObject({ status: 'OK', source: 'MOTUL' });
    expect(res.body.variants[0]).toMatchObject({
      sourceVehicleId: '144886',
    });
    expect(motul.searchByPlate).toHaveBeenCalledWith(PLATE);
  });

  it('lookup con source SHELL se acepta (201, no 400); sin su proveedor no encuentra nada', async () => {
    const res = await post('/vehicle-fluids/lookup', {
      plate: PLATE,
      source: 'SHELL',
    }).expect(201);
    expect(res.body).toMatchObject({ status: 'NOT_FOUND', tried: [] });
    expect(motul.searchByPlate).not.toHaveBeenCalled();
  });

  it.each(['INVENTADA', 'motul', 'IADA', '', 7])(
    'lookup con source %j: 400 sin consultar a nadie',
    async (source) => {
      await post('/vehicle-fluids/lookup', { plate: PLATE, source }).expect(
        400,
      );
      expect(motul.searchByPlate).not.toHaveBeenCalled();
    },
  );

  it('select con source MOTUL: 201 y perfil guardado del taller (no del cuerpo)', async () => {
    await post('/vehicle-fluids/lookup', { plate: PLATE, source: 'MOTUL' });
    const res = await post('/vehicle-fluids/select', {
      plate: PLATE,
      source: 'MOTUL',
      sourceVehicleId: '144886',
      tenantId: 'tenant-b',
    }).expect(201);
    expect(res.body).toMatchObject({
      status: 'OK',
      profile: { source: 'MOTUL', sourceVehicleId: '144886' },
    });
    expect(JSON.stringify(res.body)).not.toContain('azupim01');
    expect(fake.profiles).toHaveLength(1);
    expect(fake.profiles[0]).toMatchObject({
      tenantId: 'tenant-a',
      source: 'MOTUL',
    });
  });

  it('select con source inventada o id con caracteres raros: 400', async () => {
    const body = { plate: PLATE, source: 'MOTUL', sourceVehicleId: '144886' };
    await post('/vehicle-fluids/select', { ...body, source: 'FOO' }).expect(
      400,
    );
    await post('/vehicle-fluids/select', {
      ...body,
      sourceVehicleId: '../1',
    }).expect(400);
    await post('/vehicle-fluids/select', {
      ...body,
      sourceVehicleId: '999',
    }).expect(400);
    expect(motul.getProfile).not.toHaveBeenCalled();
  });

  it('el taller B no puede elegir la variante que buscó el A', async () => {
    await post('/vehicle-fluids/lookup', { plate: PLATE, source: 'MOTUL' });
    await post(
      '/vehicle-fluids/select',
      { plate: PLATE, source: 'MOTUL', sourceVehicleId: '144886' },
      'tenant-b',
    ).expect(400);
    expect(fake.profiles).toHaveLength(0);
  });

  it('imágenes: MOTUL es una fuente válida (404 sin perfil, no 400) y una inventada es 400', async () => {
    const get = (source: string) =>
      request(app.getHttpServer())
        .get(`/vehicle-fluids/images/${source}/17724?plate=${PLATE}`)
        .set(as('tenant-a'));
    const missing = await get('MOTUL').expect(404);
    expect(missing.body.code).toBe('FLUIDS_IMAGE_NOT_FOUND');
    await get('SHELL').expect(404); // T-0089: fuente válida
    await get('INVENTADA').expect(400);
    await get('motul').expect(400);
  });

  it('GET /vehicle-fluids lista MOTUL entre los proveedores', async () => {
    const res = await request(app.getHttpServer())
      .get(`/vehicle-fluids?plate=${PLATE}`)
      .set(as('tenant-a'))
      .expect(200);
    expect(res.body.providers).toEqual([
      { source: 'CASTROL', configured: false },
      { source: 'TOTALENERGIES', configured: false },
      { source: 'MOTUL', configured: true },
      { source: 'SHELL', configured: false },
      { source: 'ENI', configured: false },
      { source: 'IADA', configured: false },
    ]);
  });
});
