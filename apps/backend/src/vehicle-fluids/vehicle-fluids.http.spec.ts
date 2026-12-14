import { INestApplication, Injectable, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { PrismaService } from '../prisma/prisma.service';
import { FluidsLimiterService } from './fluids-limiter.service';
import {
  FLUIDS_NOW,
  FLUIDS_PROVIDERS,
  FluidsProvider,
  FluidsSourceError,
} from './lib/fluid-profile.types';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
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
    expect(list.body).toEqual({ enabled: false, profiles: [] });
  });

  it('fuente caída: 201 con UNAVAILABLE, nunca 500', async () => {
    castrol.searchByPlate.mockRejectedValue(new FluidsSourceError('NETWORK'));
    const res = await lookup('tenant-a').expect(201);
    expect(res.body.status).toBe('UNAVAILABLE');
  });
});
