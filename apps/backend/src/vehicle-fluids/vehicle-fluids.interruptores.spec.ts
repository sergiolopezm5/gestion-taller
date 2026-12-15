import { INestApplication, Injectable, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { PrismaService } from '../prisma/prisma.service';
import { BrandingService } from '../settings/branding.service';
import { SettingsController } from '../settings/settings.controller';
import { SettingsService } from '../settings/settings.service';
import { FluidImageService } from './fluid-image.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { FLUIDS_PROVIDERS } from './lib/fluid-profile.types';
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { IadaFluidsProvider } from './providers/iada.provider';
import { TotalEnergiesFluidsProvider } from './providers/totalenergies.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { VariantCache } from './variant-cache';
import { VehicleFluidsController } from './vehicle-fluids.controller';
import { VehicleFluidsService } from './vehicle-fluids.service';

/**
 * Interruptores de fluidos con los proveedores REALES (Castrol y TotalEnergies con sus variables
 * `FLUIDS_*` rellenas) y `fetch` espiado: con el plan o el taller apagados no sale ni una petición.
 * Además, el flujo completo `PUT /settings` -> `lookup`: el taller no puede darse permiso a sí mismo.
 */

const T1 = 'tenant-1';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';

const ENV = {
  FLUIDS_CASTROL_BASE_URL: 'https://castrol.test/api',
  FLUIDS_TOTAL_BASE_URL: 'https://total.test',
  FLUIDS_TOTAL_SITE_URL: 'https://total.test/ELFSPAIN',
  FLUIDS_TOTAL_CONFIGURATION: '356',
  FLUIDS_IADA_URL: 'https://iada.test/buscador.php',
};

function setEnv() {
  Object.assign(process.env, ENV);
}
function clearEnv() {
  for (const k of Object.keys(ENV)) delete process.env[k];
}

function buildReal(prisma: FakeFluidsPrisma) {
  const store = new FluidProfileStore(prisma as unknown as PrismaService);
  const limiter = new FluidsLimiterService();
  const castrol = new CastrolFluidsProvider();
  const total = new TotalEnergiesFluidsProvider();
  const iada = new IadaService(
    store,
    limiter,
    new IadaFluidsProvider(),
    new IadaCatalogCache(),
    new IadaTenantCache(),
  );
  const service = new VehicleFluidsService(
    store,
    limiter,
    new VariantCache(),
    [castrol, total],
    iada,
  );
  return { service, limiter, castrol, total };
}

describe('Interruptores de fluidos con proveedores reales', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    setEnv();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('sin red en tests'));
  });
  afterEach(() => {
    clearEnv();
    jest.restoreAllMocks();
  });

  it('control: con las variables rellenas y los dos interruptores activos, lookup sí sale a la red', async () => {
    const prisma = new FakeFluidsPrisma();
    prisma.setSettings(T1, true, true);
    const { service, castrol, total } = buildReal(prisma);
    expect(castrol.isConfigured()).toBe(true);
    expect(total.isConfigured()).toBe(true);
    const r = await service.lookup(T1, PLATE);
    expect(r.status).toBe('UNAVAILABLE');
    expect(fetchSpy).toHaveBeenCalled();
  });

  it.each([
    ['plan apagado (Allowed=false)', false, true],
    ['taller apagado (Enabled=false)', true, false],
    ['ambos apagados', false, false],
  ])(
    '%s: lookup y select -> DISABLED, 0 llamadas de red y sin cupo gastado',
    async (_n, allowed, enabled) => {
      const prisma = new FakeFluidsPrisma();
      prisma.setSettings(T1, allowed, enabled);
      const { service, limiter, castrol, total } = buildReal(prisma);
      const acquire = jest.spyOn(limiter, 'acquire');
      const search = jest.spyOn(castrol, 'searchByPlate');
      const searchTotal = jest.spyOn(total, 'searchByPlate');

      expect(await service.lookup(T1, PLATE)).toEqual({ status: 'DISABLED' });
      for (const source of ['CASTROL', 'TOTALENERGIES'] as const)
        expect(await service.select(T1, U1, PLATE, source, '144886')).toEqual({
          status: 'DISABLED',
        });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
      expect(searchTotal).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
      expect(prisma.profiles).toHaveLength(0);
    },
  );

  it('taller sin fila de ajustes: DISABLED y 0 llamadas de red', async () => {
    const prisma = new FakeFluidsPrisma();
    const { service } = buildReal(prisma);
    expect(await service.lookup(T1, PLATE)).toEqual({ status: 'DISABLED' });
    expect(await service.select(T1, U1, PLATE, 'CASTROL', '144886')).toEqual({
      status: 'DISABLED',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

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

describe('PUT /settings y los interruptores de fluidos (HTTP, controladores y guards reales)', () => {
  let app: INestApplication;
  let fake: FakeFluidsPrisma;
  let upsert: jest.Mock;
  let fetchSpy: jest.SpyInstance;

  const as = (tenant: string, role = 'ADMIN') => ({
    'x-tenant': tenant,
    'x-role': role,
    'x-user': `user-${tenant}`,
  });
  const put = (tenant: string, body: object, role?: string) =>
    request(app.getHttpServer())
      .put('/settings')
      .set(as(tenant, role))
      .send(body);
  const lookup = (tenant: string) =>
    request(app.getHttpServer())
      .post('/vehicle-fluids/lookup')
      .set(as(tenant))
      .send({ plate: PLATE });
  const row = (tenant: string) =>
    fake.settings.find((s) => s.tenantId === tenant) as Record<string, any>;

  beforeEach(async () => {
    setEnv();
    fake = new FakeFluidsPrisma();
    fake.setSettings('tenant-a', false, false);
    fake.setSettings('tenant-b', true, false);
    // upsert con la semántica de Prisma: `update` se aplica sobre la fila del taller del `where`
    upsert = jest.fn(async ({ where, update }: any) => {
      const r = fake.settings.find((s) => s.tenantId === where.tenantId);
      Object.assign(r as object, update);
      return { ...r };
    });
    (fake.tenantSettings as any).upsert = upsert;
    const module = await Test.createTestingModule({
      controllers: [SettingsController, VehicleFluidsController],
      providers: [
        SettingsService,
        { provide: BrandingService, useValue: {} },
        VehicleFluidsService,
        FluidsLimiterService,
        VariantCache,
        FluidProfileStore,
        FluidImageService,
        IadaService,
        IadaCatalogCache,
        IadaTenantCache,
        IadaFluidsProvider,
        CastrolFluidsProvider,
        TotalEnergiesFluidsProvider,
        {
          provide: FLUIDS_PROVIDERS,
          useFactory: (
            c: CastrolFluidsProvider,
            t: TotalEnergiesFluidsProvider,
          ) => [c, t],
          inject: [CastrolFluidsProvider, TotalEnergiesFluidsProvider],
        },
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
    // supertest habla por http local, no por fetch: el espía solo ve a los terceros
    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('sin red en tests'));
  });
  afterEach(async () => {
    await app.close();
    clearEnv();
    jest.restoreAllMocks();
  });

  it('ADMIN con { fluidsLookupAllowed: true }: el valor guardado no cambia (whitelist lo descarta)', async () => {
    await put('tenant-a', { fluidsLookupAllowed: true }).expect(200);
    expect(row('tenant-a').fluidsLookupAllowed).toBe(false);
    for (const [arg] of upsert.mock.calls)
      expect(arg.update).not.toHaveProperty('fluidsLookupAllowed');
    // con fluidsLookupEnabled en el mismo cuerpo, solo se guarda el interruptor del taller
    await put('tenant-a', {
      fluidsLookupAllowed: true,
      fluidsLookupEnabled: true,
    }).expect(200);
    expect(row('tenant-a')).toMatchObject({
      fluidsLookupAllowed: false,
      fluidsLookupEnabled: true,
    });
  });

  it('fluidsLookupEnabled=true con fluidsLookupAllowed=false: lookup sigue en DISABLED y sin red', async () => {
    await put('tenant-a', {
      fluidsLookupAllowed: true,
      fluidsLookupEnabled: true,
    }).expect(200);
    const res = await lookup('tenant-a').expect(201);
    expect(res.body).toEqual({ status: 'DISABLED' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('control: con el plan concedido en BD y el taller encendido por PUT, lookup sí consulta', async () => {
    await put('tenant-b', { fluidsLookupEnabled: true }).expect(200);
    const res = await lookup('tenant-b').expect(201);
    expect(res.body.status).not.toBe('DISABLED');
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('el PUT de un taller no toca los ajustes de otro', async () => {
    await put('tenant-a', { fluidsLookupEnabled: true }).expect(200);
    expect(row('tenant-b').fluidsLookupEnabled).toBe(false);
    expect(
      upsert.mock.calls.every(([a]) => a.where.tenantId === 'tenant-a'),
    ).toBe(true);
  });

  it.each(['RECEPTIONIST', 'MECHANIC', 'ADMINISTRATION'])(
    '%s no puede cambiar fluidsLookupEnabled: 403 y nada se guarda',
    async (role) => {
      await put('tenant-a', { fluidsLookupEnabled: true }, role).expect(403);
      expect(row('tenant-a').fluidsLookupEnabled).toBe(false);
      expect(upsert).not.toHaveBeenCalled();
    },
  );

  it('fluidsLookupEnabled que no es booleano: 400 y nada se guarda', async () => {
    await put('tenant-a', { fluidsLookupEnabled: 'si' }).expect(400);
    expect(upsert).not.toHaveBeenCalled();
  });
});
