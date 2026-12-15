import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import {
  FluidComponent,
  FluidSourceName,
  FluidsProvider,
  FluidVariant,
} from './lib/fluid-profile.types';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { fixture, htmlFixture, htmlResponse } from './testing/helpers';
import { VariantCache } from './variant-cache';
import { VehicleFluidsService } from './vehicle-fluids.service';

/**
 * T-0072: `select` de T-0071 con el cruce de IADA real (proveedor y parser reales, red simulada):
 * lo que importa es que IADA nunca estropee el perfil de Castrol o TotalEnergies ya guardado.
 */

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';
const URL = 'https://iada.test/buscador.php';

const castrolRaw = fixture<Array<Record<string, any>>>(
  'castrol-plate-5502NCV.json',
)[0];
const CASTROL_VARIANT: FluidVariant = {
  sourceVehicleId: String(castrolRaw.id),
  make: castrolRaw.make,
  model: castrolRaw.model,
  type: castrolRaw.type,
  yearFrom: castrolRaw.yearFrom,
  yearTo: castrolRaw.yearTo,
  label: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
};
const TOTAL_VARIANT: FluidVariant = {
  sourceVehicleId: 'FawEcAxbo',
  make: 'AUDI',
  model: 'A4',
  type: 'A4 B5 (8D2) 1.9 TDI 55kW (AFF)',
  yearFrom: 1995,
  yearTo: 2000,
  label: 'AUDI A4 B5',
};

const CASTROL_COMPONENTS: FluidComponent[] = [
  {
    kind: 'ENGINE_OIL',
    label: 'Motor',
    capacityText: '5,2 L',
    capacityL: 5.2,
    notes: [],
    products: [{ name: 'Edge 5W-30', role: 'RECOMMENDED' }],
  },
];

function provider(
  source: FluidSourceName,
  variant: FluidVariant,
): FluidsProvider {
  return {
    source,
    isConfigured: () => true,
    searchByPlate: jest.fn(async () => [variant]),
    getProfile: jest.fn(async () => CASTROL_COMPONENTS),
  };
}

function mockIada(overrides: Record<string, () => Response> = {}) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (_u, init) => {
    const action = new URLSearchParams(String(init?.body)).get('action') ?? '';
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

function build() {
  const clock = { now: 1_800_000_000_000 };
  const now = () => clock.now;
  const prisma = new FakeFluidsPrisma();
  prisma.setSettings(T1, true, true);
  prisma.setSettings(T2, true, true);
  const store = new FluidProfileStore(prisma as unknown as PrismaService, now);
  const limiter = new FluidsLimiterService(now);
  const iada = new IadaService(
    store,
    limiter,
    new IadaFluidsProvider(),
    new IadaCatalogCache(now),
    new IadaTenantCache(now),
  );
  const castrol = provider('CASTROL', CASTROL_VARIANT);
  const total = provider('TOTALENERGIES', TOTAL_VARIANT);
  const service = new VehicleFluidsService(
    store,
    limiter,
    new VariantCache(now),
    [castrol, total],
    iada,
  );
  return { prisma, limiter, service, clock, castrol, total };
}

type Ctx = ReturnType<typeof build>;

async function selectCastrol(ctx: Ctx, tenant = T1) {
  await ctx.service.lookup(tenant, PLATE, 'CASTROL');
  return ctx.service.select(
    tenant,
    U1,
    PLATE,
    'CASTROL',
    CASTROL_VARIANT.sourceVehicleId,
  );
}

describe('VehicleFluidsService.select con cruce IADA', () => {
  beforeEach(() => {
    process.env.FLUIDS_IADA_URL = URL;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => {
    delete process.env.FLUIDS_IADA_URL;
    jest.restoreAllMocks();
  });

  it('Castrol 5502NCV: OK con iada MATCHED y dos perfiles (CASTROL e IADA) en el mismo taller', async () => {
    mockIada();
    const ctx = build();
    const res = await selectCastrol(ctx);
    expect(res).toMatchObject({
      status: 'OK',
      profile: { source: 'CASTROL' },
      iada: {
        status: 'MATCHED',
        profile: { source: 'IADA', sourceVehicleId: '709ab9376fa8ca99' },
      },
    });
    expect(
      ctx.prisma.profiles.map((p) => [p.tenantId, p.plate, p.source]),
    ).toEqual([
      [T1, PLATE, 'CASTROL'],
      [T1, PLATE, 'IADA'],
    ]);
    expect((await ctx.service.list(T2, PLATE)).profiles).toEqual([]);
  });

  it('el cruce no gasta cupo aparte: lookup + select (con cruce en frío) = 2 operaciones', async () => {
    const spy = mockIada();
    const ctx = build();
    const acquire = jest.spyOn(ctx.limiter, 'acquire');
    await selectCastrol(ctx);
    expect(spy).toHaveBeenCalledTimes(4); // 4 llamadas de red a IADA
    expect(acquire).toHaveBeenCalledTimes(2);
  });

  it('sin FLUIDS_IADA_URL: Castrol OK, iada UNAVAILABLE y ni una petición a IADA', async () => {
    delete process.env.FLUIDS_IADA_URL;
    const spy = mockIada();
    const ctx = build();
    const res = await selectCastrol(ctx);
    expect(res).toMatchObject({
      status: 'OK',
      profile: { source: 'CASTROL' },
      iada: { status: 'UNAVAILABLE' },
    });
    expect(spy).not.toHaveBeenCalled();
    expect(ctx.prisma.profiles.map((p) => p.source)).toEqual(['CASTROL']);
  });

  const failures: Array<[string, Record<string, () => Response>]> = [
    ['marcas vacías', { GetMakeList: () => htmlResponse('') }],
    [
      'marcas con otra página',
      { GetMakeList: () => htmlResponse('<h1>x</h1>') },
    ],
    ['modelos sin <option>', { GetModelList: () => htmlResponse('<p>x</p>') }],
    ['tipos sin <option>', { GetTypeList: () => htmlResponse('<p>x</p>') }],
    [
      'recomendación sin acordeones',
      { TypeID2Recommendation: () => htmlResponse('<div></div>') },
    ],
    ['500 en marcas', { GetMakeList: () => htmlResponse('x', 500) }],
    [
      '500 en la recomendación',
      { TypeID2Recommendation: () => htmlResponse('x', 500) },
    ],
  ];

  it.each(failures)(
    'IADA con %s: el perfil de Castrol se guarda y no se toca (iada UNAVAILABLE)',
    async (_name, overrides) => {
      mockIada(overrides);
      const ctx = build();
      const res = await selectCastrol(ctx);
      expect(res).toMatchObject({
        status: 'OK',
        profile: { source: 'CASTROL', vehicleLabel: CASTROL_VARIANT.label },
        iada: { status: 'UNAVAILABLE' },
      });
      expect(ctx.prisma.profiles).toHaveLength(1);
      expect(ctx.prisma.profiles[0]).toMatchObject({
        source: 'CASTROL',
        sourceVehicleId: '144886',
        data: { v: 2, components: CASTROL_COMPONENTS },
      });
    },
  );

  it('IADA con timeout o red caída: Castrol OK e iada UNAVAILABLE', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(
        Object.assign(new Error('aborted'), { name: 'AbortError' }),
      );
    const ctx = build();
    const res = await selectCastrol(ctx);
    expect(res).toMatchObject({
      status: 'OK',
      iada: { status: 'UNAVAILABLE' },
    });
    expect(ctx.prisma.profiles.map((p) => p.source)).toEqual(['CASTROL']);
  });

  it('un perfil IADA anterior (elección manual) sobrevive a un cruce que falla, es NONE o ambiguo', async () => {
    mockIada();
    const ctx = build();
    await selectCastrol(ctx);
    const before = JSON.stringify(
      ctx.prisma.profiles.find((p) => p.source === 'IADA'),
    );
    expect(before).toContain('709ab9376fa8ca99');

    // 1) IADA cae
    mockIada({ GetMakeList: () => htmlResponse('', 500) });
    const fresh = build();
    fresh.prisma.profiles = ctx.prisma.profiles;
    expect((await selectCastrol(fresh)).status).toBe('OK');
    // 2) NONE y 3) AMBIGUOUS con otro vehículo: se modifica la variante servida
    for (const patch of [
      { type: 'A5 99 TDI' },
      { yearFrom: 2019, yearTo: 2021 },
    ]) {
      mockIada();
      const other = build();
      other.prisma.profiles = ctx.prisma.profiles;
      (other.castrol.searchByPlate as jest.Mock).mockResolvedValue([
        { ...CASTROL_VARIANT, ...patch },
      ]);
      const res = await selectCastrol(other);
      expect(res).toMatchObject({ status: 'OK' });
      if (res.status === 'OK')
        expect(['NONE', 'AMBIGUOUS']).toContain(res.iada.status);
    }
    const after = JSON.stringify(
      ctx.prisma.profiles.find((p) => p.source === 'IADA'),
    );
    expect(after).toBe(before);
    expect(ctx.prisma.profiles.filter((p) => p.source === 'IADA')).toHaveLength(
      1,
    );
  });

  it('TotalEnergies: iada NONE con preselect de Audi y sin perfil IADA', async () => {
    mockIada();
    const ctx = build();
    await ctx.service.lookup(T1, PLATE, 'TOTALENERGIES');
    const res = await ctx.service.select(
      T1,
      U1,
      PLATE,
      'TOTALENERGIES',
      'FawEcAxbo',
    );
    expect(res).toMatchObject({
      status: 'OK',
      profile: { source: 'TOTALENERGIES' },
      iada: {
        status: 'NONE',
        preselect: {
          make: 'Audi (EU)',
          models: [{ label: 'A4, S4, RS 4, 8D (1994-2001)' }],
        },
      },
    });
    expect(ctx.prisma.profiles.map((p) => p.source)).toEqual(['TOTALENERGIES']);
  });

  it('ambiguo: los candidatos son elegibles solo por el taller que hizo el select', async () => {
    mockIada();
    const ctx = build();
    (ctx.castrol.searchByPlate as jest.Mock).mockResolvedValue([
      { ...CASTROL_VARIANT, yearFrom: 2019, yearTo: 2021 },
    ]);
    const res = await selectCastrol(ctx);
    expect(res).toMatchObject({ status: 'OK', iada: { status: 'AMBIGUOUS' } });
    // otro taller con la misma matrícula no puede usar esos candidatos
    await expect(
      ctx.service['iada'].selectType(T2, U1, PLATE, '2d5f6023f0e8ac17'),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('datos con HTML en la recomendación de IADA no llegan a ningún perfil del cruce', async () => {
    mockIada({
      TypeID2Recommendation: () =>
        htmlResponse(htmlFixture('iada-recommendation-malicious.html')),
    });
    const ctx = build();
    const res = await selectCastrol(ctx);
    expect(JSON.stringify(res)).not.toMatch(/<[a-z!/]/i);
    expect(JSON.stringify(ctx.prisma.profiles)).not.toMatch(/<[a-z!/]/i);
  });
});
