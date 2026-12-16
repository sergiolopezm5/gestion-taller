import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { IadaFluidsProvider } from './providers/iada.provider';
import {
  MOTUL_COOLDOWN_MS,
  MotulFluidsProvider,
} from './providers/motul.provider';
import { TotalEnergiesFluidsProvider } from './providers/totalenergies.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { fixture, htmlResponse, jsonResponse } from './testing/helpers';
import { motulPage, MotulRecommendationSample } from './testing/motul-html';
import { VariantCache } from './variant-cache';
import { VehicleFluidsService } from './vehicle-fluids.service';

/**
 * Motul REAL (con sus variables `FLUIDS_MOTUL_*` y `fetch` simulado con las muestras) dentro del
 * servicio: flujo completo, interruptores apagados sin red y límite diario.
 */

const T1 = 'tenant-1';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';
const ENV = {
  FLUIDS_MOTUL_GATEWAY_URL: 'https://gateway.motul.test/api',
  FLUIDS_MOTUL_SITE_URL: 'https://www.motul.test',
  FLUIDS_CASTROL_BASE_URL: 'https://castrol.test/api',
  FLUIDS_TOTAL_BASE_URL: 'https://total.test',
  FLUIDS_TOTAL_SITE_URL: 'https://total.test/ELFSPAIN',
  FLUIDS_TOTAL_CONFIGURATION: '356',
  FLUIDS_IADA_URL: 'https://iada.test/buscador.php',
};

describe('Motul real en el servicio', () => {
  let clock: { now: number };
  let prisma: FakeFluidsPrisma;
  let limiter: FluidsLimiterService;
  let motul: MotulFluidsProvider;
  let service: VehicleFluidsService;
  let fetchSpy: jest.SpyInstance;
  let plateStatus: number;

  const urls = () => fetchSpy.mock.calls.map((c) => String(c[0]));

  beforeEach(() => {
    Object.assign(process.env, ENV);
    process.env.FLUIDS_USER_AGENT = '';
    plateStatus = 200;
    clock = { now: 1_800_000_000_000 };
    const now = () => clock.now;
    prisma = new FakeFluidsPrisma();
    prisma.setSettings(T1, true, true);
    limiter = new FluidsLimiterService(now);
    const store = new FluidProfileStore(
      prisma as unknown as PrismaService,
      now,
    );
    motul = new MotulFluidsProvider(now);
    service = new VehicleFluidsService(
      store,
      limiter,
      new VariantCache(now),
      [
        new CastrolFluidsProvider(now),
        new TotalEnergiesFluidsProvider(now),
        motul,
      ],
      new IadaService(
        store,
        limiter,
        new IadaFluidsProvider(),
        new IadaCatalogCache(now),
        new IadaTenantCache(now),
      ),
    );
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('search-license-plate')) {
        if (plateStatus !== 200)
          return new Response('', { status: plateStatus });
        return jsonResponse(
          fixture(
            url.includes('licensePlate=1234BCD')
              ? 'motul-plate-1234BCD.json'
              : 'motul-plate-5502NCV.json',
          ),
        );
      }
      const id = /recommendations\/(\d+)$/.exec(url)?.[1];
      if (id === '144886' || id === '7034')
        return htmlResponse(
          motulPage(
            fixture<MotulRecommendationSample>(
              `motul-recommendation-${id}.json`,
            ),
          ),
        );
      return new Response('', { status: 404 });
    });
  });
  afterEach(() => {
    for (const k of Object.keys(ENV)) delete process.env[k];
    delete process.env.FLUIDS_USER_AGENT;
    jest.restoreAllMocks();
  });

  it('flujo completo: lookup MOTUL (1 variante), select y perfil guardado con ids e imágenes', async () => {
    const found = await service.lookup(T1, PLATE, 'MOTUL');
    expect(found).toMatchObject({ status: 'OK', source: 'MOTUL' });
    if (found.status !== 'OK') throw new Error('no OK');
    expect(found.variants).toHaveLength(1);
    const r = await service.select(
      T1,
      U1,
      PLATE,
      'MOTUL',
      found.variants[0].sourceVehicleId,
    );
    expect(r.status).toBe('OK');
    const stored = prisma.profiles.find((p) => p.source === 'MOTUL')!;
    expect(stored).toMatchObject({
      tenantId: T1,
      plate: PLATE,
      sourceVehicleId: '144886',
    });
    const motor = stored.data.components.find(
      (c: any) => c.kind === 'ENGINE_OIL',
    );
    expect(motor.products[0]).toMatchObject({
      productId: '17724',
      imageUrl: expect.stringContaining('azupim01.motul.com'),
    });
    // Al cliente no le llega la URL de la imagen del tercero (SEC-55).
    if (r.status === 'OK')
      expect(JSON.stringify(r.profile)).not.toContain('azupim01');
  });

  it('con 1234BCD hay 4 variantes y solo la matrícula sale hacia Motul', async () => {
    const found = await service.lookup(T1, '1234 bcd', 'MOTUL');
    if (found.status !== 'OK') throw new Error('no OK');
    expect(found.variants).toHaveLength(4);
    expect(urls()).toEqual([
      'https://gateway.motul.test/api/oil-advisor/search-license-plate?licensePlate=1234BCD&locale=es-ES&BU=Spain',
    ]);
    for (const [, init] of fetchSpy.mock.calls as [string, RequestInit][]) {
      const wire = JSON.stringify(init);
      expect(wire).not.toContain(T1);
      expect(wire).not.toContain('user-1');
    }
  });

  it('con un perfil Castrol guardado: lookup MOTUL + select piden solo la página de recomendación', async () => {
    prisma.profiles.push({
      id: 'p0',
      tenantId: T1,
      plate: PLATE,
      source: 'CASTROL',
      sourceVehicleId: '144886',
      vehicleLabel: 'Audi A5',
      fetchedAt: new Date(clock.now),
      createdById: 'u',
      data: { v: 2, components: [] },
    });
    const found = await service.lookup(T1, PLATE, 'MOTUL');
    expect(found).toMatchObject({ status: 'OK' });
    expect(urls()).toEqual([]);
    const r = await service.select(T1, U1, PLATE, 'MOTUL', '144886');
    expect(r).toMatchObject({ status: 'OK', iada: { status: 'SKIPPED' } });
    expect(urls()).toEqual([
      'https://www.motul.test/es-ES/lubricants/recommendations/144886',
    ]);
  });

  it('límite diario: tras un 403 el segundo lookup MOTUL no sale a la red y pasadas 6 h sí', async () => {
    plateStatus = 403;
    expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
      status: 'UNAVAILABLE',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
      status: 'UNAVAILABLE',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    clock.now += MOTUL_COOLDOWN_MS;
    plateStatus = 200;
    expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
      status: 'OK',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('en enfriamiento: lookup MOTUL es UNAVAILABLE sin fetch ni cupo horario; la reutilización de Castrol sigue', async () => {
    plateStatus = 403;
    await service.lookup(T1, PLATE, 'MOTUL');
    expect(motul.plateSearchBlocked()).toBe(true);
    fetchSpy.mockClear();
    const acquire = jest.spyOn(limiter, 'acquire');
    expect(await service.lookup(T1, '1234BCD', 'MOTUL')).toEqual({
      status: 'UNAVAILABLE',
      tried: ['MOTUL'],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(acquire).not.toHaveBeenCalled();

    prisma.profiles.push({
      id: 'p0',
      tenantId: T1,
      plate: PLATE,
      source: 'CASTROL',
      sourceVehicleId: '144886',
      vehicleLabel: 'Audi A5',
      fetchedAt: new Date(clock.now),
      createdById: 'u',
      data: { v: 2, components: [] },
    });
    expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
      status: 'OK',
      variants: [{ sourceVehicleId: '144886' }],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('cupo diario real: la búsqueda 21 del taller no sale a la red', async () => {
    for (let i = 0; i < 20; i++)
      expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
        status: 'OK',
      });
    expect(fetchSpy).toHaveBeenCalledTimes(20);
    expect(await service.lookup(T1, PLATE, 'MOTUL')).toEqual({
      status: 'UNAVAILABLE',
      tried: ['MOTUL'],
    });
    expect(fetchSpy).toHaveBeenCalledTimes(20);
  });

  it('el 403 de Motul no afecta a la cascada de Castrol y Total', async () => {
    plateStatus = 403;
    await service.lookup(T1, PLATE, 'MOTUL');
    fetchSpy.mockClear();
    await service.lookup(T1, PLATE);
    expect(urls().every((u) => !u.includes('motul'))).toBe(true);
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('el log del fallo no contiene la matrícula', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn');
    plateStatus = 403;
    await service.lookup(T1, PLATE, 'MOTUL');
    const text = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(text).toContain('MOTUL');
    expect(text).not.toContain(PLATE);
  });

  it.each([
    ['plan apagado (Allowed=false)', false, true],
    ['taller apagado (Enabled=false)', true, false],
    ['ambos apagados', false, false],
  ])(
    '%s: lookup y select MOTUL -> DISABLED, sin fetch ni cupo, aunque haya perfil Castrol',
    async (_n, allowed, enabled) => {
      prisma.setSettings(T1, allowed, enabled);
      prisma.profiles.push({
        id: 'p0',
        tenantId: T1,
        plate: PLATE,
        source: 'CASTROL',
        sourceVehicleId: '144886',
        vehicleLabel: 'Audi A5',
        fetchedAt: new Date(clock.now),
        createdById: 'u',
        data: { v: 2, components: [] },
      });
      const acquire = jest.spyOn(limiter, 'acquire');
      const search = jest.spyOn(motul, 'searchByPlate');
      const getProfile = jest.spyOn(motul, 'getProfile');

      expect(await service.lookup(T1, PLATE, 'MOTUL')).toEqual({
        status: 'DISABLED',
      });
      expect(await service.select(T1, U1, PLATE, 'MOTUL', '144886')).toEqual({
        status: 'DISABLED',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
      expect(getProfile).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
    },
  );

  it('sin las variables de Motul no sale ninguna petición hacia Motul', async () => {
    delete process.env.FLUIDS_MOTUL_GATEWAY_URL;
    delete process.env.FLUIDS_MOTUL_SITE_URL;
    expect(await service.lookup(T1, PLATE, 'MOTUL')).toEqual({
      status: 'UNAVAILABLE',
      tried: [],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(service.providerStatus().find((p) => p.source === 'MOTUL')).toEqual({
      source: 'MOTUL',
      configured: false,
    });
  });
});
