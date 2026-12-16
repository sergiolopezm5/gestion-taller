import { BadRequestException, Logger } from '@nestjs/common';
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
import { fluidSourceDef, FLUID_SOURCES } from './lib/fluid-sources';
import { FLUIDS_PROVIDER_CLASSES } from './vehicle-fluids.module';
import { IadaFluidsProvider } from './providers/iada.provider';
import { ShellFluidsProvider } from './providers/shell.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { fixture, jsonResponse } from './testing/helpers';
import { VariantCache } from './variant-cache';
import { VehicleFluidsService } from './vehicle-fluids.service';

/**
 * T-0089: Shell se consulta solo a petición, con sus propios ids (OATS), sin reutilizar vehículos
 * de Castrol, sin tope diario propio y con el cruce con IADA en modo `PRESELECT`.
 */

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';

const variant = (id: string): FluidVariant => ({
  sourceVehicleId: id,
  make: 'AUDI',
  model: 'A5',
  type: id,
  label: `AUDI ${id}`,
});
const component = (): FluidComponent => ({
  kind: 'ENGINE_OIL',
  label: 'Motor',
  capacityText: '6,1 L',
  capacityL: 6.1,
  notes: [],
  products: [{ name: 'Helix', role: 'RECOMMENDED', productId: '001F2651' }],
});

class FakeProvider implements FluidsProvider {
  configured = true;
  variants: FluidVariant[] = [];
  searchByPlate = jest.fn<Promise<FluidVariant[]>, [string]>(
    async () => this.variants,
  );
  getProfile = jest.fn<Promise<FluidComponent[]>, [string]>(async () => [
    component(),
  ]);
  constructor(readonly source: FluidSourceName) {}
  isConfigured() {
    return this.configured;
  }
}

describe('registro de Shell', () => {
  it('a petición, sin reutilizar ids ni tope diario, y con IADA en PRESELECT', () => {
    expect(fluidSourceDef('SHELL')).toEqual({
      source: 'SHELL',
      cascade: false,
      iadaCross: 'PRESELECT',
      reuseVehicleIdFrom: [],
      plateSearchesPerTenantDay: undefined,
    });
    expect(FLUID_SOURCES).toContain('SHELL');
  });

  it('su clase está en FLUIDS_PROVIDER_CLASSES en el mismo orden que el registro', () => {
    expect(FLUIDS_PROVIDER_CLASSES).toContain(ShellFluidsProvider);
    expect(
      FLUIDS_PROVIDER_CLASSES.map(
        (c) => (new (c as new () => FluidsProvider)() as FluidsProvider).source,
      ),
    ).toEqual(FLUID_SOURCES);
  });
});

describe('VehicleFluidsService con Shell', () => {
  let castrol: FakeProvider;
  let total: FakeProvider;
  let motul: FakeProvider;
  let shell: FakeProvider;
  let prisma: FakeFluidsPrisma;
  let limiter: FluidsLimiterService;
  let iada: IadaService;
  let service: VehicleFluidsService;
  let fetchSpy: jest.SpyInstance;
  let acquire: jest.SpyInstance;
  let cross: jest.SpyInstance;
  let clock: { now: number };

  beforeEach(() => {
    castrol = new FakeProvider('CASTROL');
    total = new FakeProvider('TOTALENERGIES');
    motul = new FakeProvider('MOTUL');
    shell = new FakeProvider('SHELL');
    prisma = new FakeFluidsPrisma();
    prisma.setSettings(T1, true, true);
    prisma.setSettings(T2, true, true);
    clock = { now: 1_800_000_000_000 };
    const now = () => clock.now;
    limiter = new FluidsLimiterService(now);
    const store = new FluidProfileStore(
      prisma as unknown as PrismaService,
      now,
    );
    iada = new IadaService(
      store,
      limiter,
      new IadaFluidsProvider(),
      new IadaCatalogCache(now),
      new IadaTenantCache(now),
    );
    service = new VehicleFluidsService(
      store,
      limiter,
      new VariantCache(now),
      [castrol, total, motul, shell],
      iada,
    );
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest.spyOn(global, 'fetch');
    acquire = jest.spyOn(limiter, 'acquire');
    cross = jest.spyOn(iada, 'crossFrom');
  });
  afterEach(() => jest.restoreAllMocks());

  it('lookup SHELL busca, gasta cupo horario y devuelve sus variantes', async () => {
    shell.variants = [variant('FawEcBVf0')];
    const r = await service.lookup(T1, '5502 ncv', 'SHELL');
    expect(r).toMatchObject({
      status: 'OK',
      source: 'SHELL',
      variants: [{ sourceVehicleId: 'FawEcBVf0' }],
    });
    expect(shell.searchByPlate).toHaveBeenCalledWith(PLATE);
    expect(acquire).toHaveBeenCalledTimes(1);
    for (const other of [castrol, total, motul])
      expect(other.searchByPlate).not.toHaveBeenCalled();
  });

  it('select guarda el perfil SHELL del taller y cruza con IADA en PRESELECT', async () => {
    shell.variants = [variant('FawEcBVf0')];
    await service.lookup(T1, PLATE, 'SHELL');
    const r = await service.select(T1, U1, PLATE, 'SHELL', 'FawEcBVf0');
    expect(r).toMatchObject({
      status: 'OK',
      profile: { source: 'SHELL', sourceVehicleId: 'FawEcBVf0' },
    });
    expect(shell.getProfile).toHaveBeenCalledWith('FawEcBVf0');
    expect(cross).toHaveBeenCalledTimes(1);
    expect(cross.mock.calls[0][3]).toBe('SHELL');
    expect(
      prisma.profiles.find((p) => p.tenantId === T1 && p.source === 'SHELL'),
    ).toMatchObject({ plate: PLATE, sourceVehicleId: 'FawEcBVf0' });
  });

  it('sin variantes: NOT_FOUND con tried SHELL', async () => {
    expect(await service.lookup(T1, PLATE, 'SHELL')).toEqual({
      status: 'NOT_FOUND',
      tried: ['SHELL'],
    });
  });

  describe('fuera de la cascada y sin reutilización', () => {
    it('lookup sin source no consulta Shell, y si todos fallan tampoco entra de respaldo', async () => {
      shell.variants = [variant('FawEcBVf0')];
      expect(await service.lookup(T1, PLATE)).toEqual({
        status: 'NOT_FOUND',
        tried: ['CASTROL', 'TOTALENERGIES'],
      });
      expect(shell.searchByPlate).not.toHaveBeenCalled();
    });

    it('un perfil CASTROL o MOTUL del taller no se reutiliza: se busca por matrícula', async () => {
      for (const source of ['CASTROL', 'MOTUL'])
        prisma.profiles.push({
          id: `p-${source}`,
          tenantId: T1,
          plate: PLATE,
          source,
          sourceVehicleId: '144886',
          vehicleLabel: 'Coche',
          fetchedAt: new Date(clock.now),
          createdById: 'u',
          data: { v: 2, components: [component()] },
        });
      shell.variants = [variant('FawEcBVf0')];
      const r = await service.lookup(T1, PLATE, 'SHELL');
      expect(r).toMatchObject({
        status: 'OK',
        variants: [{ sourceVehicleId: 'FawEcBVf0' }],
      });
      expect(shell.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('sin configurar: UNAVAILABLE sin red', async () => {
      shell.configured = false;
      expect(await service.lookup(T1, PLATE, 'SHELL')).toEqual({
        status: 'UNAVAILABLE',
        tried: [],
      });
      expect(shell.searchByPlate).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('sin tope diario propio (solo D-474 y D-419)', () => {
    it('más de 20 búsquedas en 24 h siguen saliendo; el límite es el horario de 30', async () => {
      shell.variants = [variant('FawEcBVf0')];
      for (let i = 0; i < 30; i++)
        expect(await service.lookup(T1, PLATE, 'SHELL')).toMatchObject({
          status: 'OK',
        });
      expect(shell.searchByPlate).toHaveBeenCalledTimes(30);
      await expect(service.lookup(T1, PLATE, 'SHELL')).rejects.toMatchObject({
        status: 429,
      });
      expect(shell.searchByPlate).toHaveBeenCalledTimes(30);
    });
  });

  describe('aislamiento entre talleres', () => {
    it('el taller B no puede elegir la variante que buscó el A', async () => {
      shell.variants = [variant('FawEcBVf0')];
      await service.lookup(T1, PLATE, 'SHELL');
      await expect(
        service.select(T2, { userId: 'user-2' }, PLATE, 'SHELL', 'FawEcBVf0'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(shell.getProfile).not.toHaveBeenCalled();
      expect(prisma.profiles.some((p) => p.tenantId === T2)).toBe(false);
    });

    it('un id inventado en select es 400 aunque el taller haya buscado', async () => {
      shell.variants = [variant('FawEcBVf0')];
      await service.lookup(T1, PLATE, 'SHELL');
      await expect(
        service.select(T1, U1, PLATE, 'SHELL', '../../x'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(shell.getProfile).not.toHaveBeenCalled();
    });

    it('el perfil guardado de A no se lista al taller B', async () => {
      shell.variants = [variant('FawEcBVf0')];
      await service.lookup(T1, PLATE, 'SHELL');
      await service.select(T1, U1, PLATE, 'SHELL', 'FawEcBVf0');
      const listed = await service.list(T2, PLATE);
      expect(listed.profiles).toEqual([]);
      expect(prisma.profiles.filter((p) => p.tenantId === T2)).toHaveLength(0);
    });
  });
});

describe('Shell con el proveedor real: interruptores y red', () => {
  let prisma: FakeFluidsPrisma;
  let service: VehicleFluidsService;
  let provider: ShellFluidsProvider;
  let fetchSpy: jest.SpyInstance;
  let acquire: jest.SpyInstance;

  const build = () => {
    const store = new FluidProfileStore(prisma as unknown as PrismaService);
    const limiter = new FluidsLimiterService();
    acquire = jest.spyOn(limiter, 'acquire');
    provider = new ShellFluidsProvider();
    const iada = new IadaService(
      store,
      limiter,
      new IadaFluidsProvider(),
      new IadaCatalogCache(),
      new IadaTenantCache(),
    );
    service = new VehicleFluidsService(
      store,
      limiter,
      new VariantCache(),
      [provider],
      iada,
    );
  };

  beforeEach(() => {
    process.env.FLUIDS_SHELL_BASE_URL = 'https://shell.test/api';
    prisma = new FakeFluidsPrisma();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async (input) =>
        String(input).includes('/vrm_search')
          ? jsonResponse(fixture('shell-vrm-5502NCV.json'))
          : jsonResponse(fixture('shell-equipment-FawEcBVf0.json')),
      );
  });
  afterEach(() => {
    delete process.env.FLUIDS_SHELL_BASE_URL;
    jest.restoreAllMocks();
  });

  it('control: configurado y con interruptores activos, lookup y select salen a Shell y guardan', async () => {
    prisma.setSettings(T1, true, true);
    build();
    const found = await service.lookup(T1, PLATE, 'SHELL');
    expect(found).toMatchObject({
      status: 'OK',
      variants: [{ sourceVehicleId: 'FawEcBVf0' }],
    });
    const done = await service.select(T1, U1, PLATE, 'SHELL', 'FawEcBVf0');
    expect(done).toMatchObject({
      status: 'OK',
      profile: { source: 'SHELL' },
    });
    const urls = fetchSpy.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toContain('/vrm_search?');
    expect(urls[1]).toBe(
      'https://shell.test/api/equipment/FawEcBVf0?language=es',
    );
    expect(prisma.profiles).toHaveLength(1);
  });

  it.each([
    ['plan apagado', false, true],
    ['taller apagado', true, false],
    ['ambos apagados', false, false],
  ])(
    '%s: DISABLED, ni una petición y sin cupo gastado',
    async (_n, allowed, enabled) => {
      prisma.setSettings(T1, allowed, enabled);
      build();
      expect(await service.lookup(T1, PLATE, 'SHELL')).toEqual({
        status: 'DISABLED',
      });
      expect(await service.select(T1, U1, PLATE, 'SHELL', 'FawEcBVf0')).toEqual(
        { status: 'DISABLED' },
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
      expect(prisma.profiles).toHaveLength(0);
    },
  );

  it('sin FLUIDS_SHELL_BASE_URL: UNAVAILABLE y ni una petición', async () => {
    delete process.env.FLUIDS_SHELL_BASE_URL;
    prisma.setSettings(T1, true, true);
    build();
    expect(await service.lookup(T1, PLATE, 'SHELL')).toEqual({
      status: 'UNAVAILABLE',
      tried: [],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
