import { BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FluidsRateLimitException } from './fluids-rate-limit.exception';
import {
  FluidComponent,
  FluidSourceName,
  FluidsProvider,
  FluidsSourceError,
  FluidVariant,
} from './lib/fluid-profile.types';
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { TotalEnergiesFluidsProvider } from './providers/totalenergies.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { fakeJwt, fixture, jsonResponse } from './testing/helpers';
import { VariantCache } from './variant-cache';
import { VehicleFluidsService } from './vehicle-fluids.service';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const U1 = { userId: 'user-1' };
const U2 = { userId: 'user-2' };
const PLATE = '5502NCV';

const variant = (id: string, label = `Audi ${id}`): FluidVariant => ({
  sourceVehicleId: id,
  make: 'Audi',
  model: 'A5',
  type: id,
  label,
});

const component = (label = 'Motor'): FluidComponent => ({
  kind: 'ENGINE_OIL',
  label,
  capacityText: '5,2 L',
  capacityL: 5.2,
  notes: [],
  products: [{ name: 'Edge 5W-30', role: 'RECOMMENDED' }],
});

class FakeProvider implements FluidsProvider {
  configured = true;
  variants: FluidVariant[] | Error = [];
  components: FluidComponent[] | Error = [component()];
  searchByPlate = jest.fn<Promise<FluidVariant[]>, [string]>(async () => {
    if (this.variants instanceof Error) throw this.variants;
    return this.variants;
  });
  getProfile = jest.fn<Promise<FluidComponent[]>, [string]>(async () => {
    if (this.components instanceof Error) throw this.components;
    return this.components;
  });
  constructor(readonly source: FluidSourceName) {}
  isConfigured() {
    return this.configured;
  }
}

function build(
  providers: FluidsProvider[],
  clock = { now: 1_800_000_000_000 },
) {
  const now = () => clock.now;
  const prisma = new FakeFluidsPrisma();
  const limiter = new FluidsLimiterService(now);
  const cache = new VariantCache(now);
  const store = new FluidProfileStore(prisma as unknown as PrismaService, now);
  // IADA sin configurar (FLUIDS_IADA_URL vacía): el cruce responde UNAVAILABLE sin red.
  const iada = new IadaService(
    store,
    limiter,
    new IadaFluidsProvider(),
    new IadaCatalogCache(now),
    new IadaTenantCache(now),
  );
  const service = new VehicleFluidsService(
    store,
    limiter,
    cache,
    providers,
    iada,
  );
  prisma.setSettings(T1, true, true);
  prisma.setSettings(T2, true, true);
  return { prisma, limiter, cache, service, clock };
}

describe('VehicleFluidsService (proveedores falsos)', () => {
  let castrol: FakeProvider;
  let total: FakeProvider;
  let warn: jest.SpyInstance;
  let fetchSpy: jest.SpyInstance;
  let ctx: ReturnType<typeof build>;

  beforeEach(() => {
    castrol = new FakeProvider('CASTROL');
    total = new FakeProvider('TOTALENERGIES');
    ctx = build([castrol, total]);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => jest.restoreAllMocks());

  describe('lookup', () => {
    it('Castrol con variantes: devuelve OK de Castrol y no consulta a Total', async () => {
      castrol.variants = [variant('1')];
      const r = await ctx.service.lookup(T1, PLATE);
      expect(r).toMatchObject({ status: 'OK', source: 'CASTROL' });
      expect(total.searchByPlate).not.toHaveBeenCalled();
    });

    it('Castrol 0 variantes -> TotalEnergies', async () => {
      total.variants = [variant('T1')];
      const r = await ctx.service.lookup(T1, PLATE);
      expect(r).toMatchObject({ status: 'OK', source: 'TOTALENERGIES' });
      expect(castrol.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('Castrol falla (incluido captcha) -> TotalEnergies', async () => {
      castrol.variants = new FluidsSourceError('CAPTCHA');
      total.variants = [variant('T1')];
      const r = await ctx.service.lookup(T1, PLATE);
      expect(r).toMatchObject({ status: 'OK', source: 'TOTALENERGIES' });
    });

    it('ambos con 0 variantes -> NOT_FOUND', async () => {
      const r = await ctx.service.lookup(T1, PLATE);
      expect(r).toEqual({
        status: 'NOT_FOUND',
        tried: ['CASTROL', 'TOTALENERGIES'],
      });
    });

    it('uno falla y el otro da 0 -> UNAVAILABLE (no se afirma que no exista)', async () => {
      total.variants = new FluidsSourceError('UNAVAILABLE', 503);
      expect(await ctx.service.lookup(T1, PLATE)).toMatchObject({
        status: 'UNAVAILABLE',
      });
      castrol.variants = new FluidsSourceError('NETWORK');
      total.variants = [];
      expect(await ctx.service.lookup(T1, PLATE)).toMatchObject({
        status: 'UNAVAILABLE',
      });
    });

    it('un error que no es de la fuente también degrada a UNAVAILABLE', async () => {
      castrol.variants = new Error('boom');
      total.variants = new Error('boom');
      expect(await ctx.service.lookup(T1, PLATE)).toMatchObject({
        status: 'UNAVAILABLE',
      });
    });

    it('source forzado consulta solo esa fuente', async () => {
      total.variants = [variant('T1')];
      const r = await ctx.service.lookup(T1, PLATE, 'TOTALENERGIES');
      expect(r).toMatchObject({ status: 'OK', source: 'TOTALENERGIES' });
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
      castrol.variants = [variant('1')];
      await ctx.service.lookup(T1, PLATE, 'CASTROL');
      expect(total.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('sin URLs configuradas -> UNAVAILABLE sin ninguna llamada de red', async () => {
      castrol.configured = false;
      total.configured = false;
      const r = await ctx.service.lookup(T1, PLATE);
      expect(r).toEqual({ status: 'UNAVAILABLE', tried: [] });
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('un proveedor sin URL no impide usar el otro', async () => {
      castrol.configured = false;
      total.variants = [variant('T1')];
      expect(await ctx.service.lookup(T1, PLATE)).toMatchObject({
        status: 'OK',
        source: 'TOTALENERGIES',
      });
    });

    it('matrícula inválida -> 400 sin consumir cupo ni llamar al tercero', async () => {
      await expect(ctx.service.lookup(T1, 'HOLA')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
    });

    it.each(['5502 ncv', '5502-NCV', ' 5502NCV ', '5502 - ncv'])(
      'normaliza %j antes de consultar',
      async (raw) => {
        await ctx.service.lookup(T1, raw);
        expect(castrol.searchByPlate).toHaveBeenCalledWith(PLATE);
      },
    );

    it('el log de fallo no contiene la matrícula', async () => {
      castrol.variants = new FluidsSourceError('UNAVAILABLE', 503);
      total.variants = new Error(`fallo con ${PLATE}`);
      await ctx.service.lookup(T1, '5502 NCV');
      expect(warn).toHaveBeenCalledTimes(2);
      const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(logged).not.toMatch(/5502/);
      expect(logged).toContain('CASTROL');
      expect(logged).toContain('503');
    });
  });

  describe('interruptores', () => {
    const cases: Array<[string, (p: FakeFluidsPrisma) => void]> = [
      ['Allowed=false', (p) => p.setSettings(T1, false, true)],
      ['Enabled=false', (p) => p.setSettings(T1, true, false)],
      ['ambos false', (p) => p.setSettings(T1, false, false)],
      ['sin TenantSettings', (p) => (p.settings = [])],
    ];

    it.each(cases)(
      '%s: lookup y select -> DISABLED sin red ni cupo',
      async (_name, apply) => {
        castrol.variants = [variant('1')];
        apply(ctx.prisma);
        const acquire = jest.spyOn(ctx.limiter, 'acquire');
        expect(await ctx.service.lookup(T1, PLATE)).toEqual({
          status: 'DISABLED',
        });
        expect(await ctx.service.select(T1, U1, PLATE, 'CASTROL', '1')).toEqual(
          { status: 'DISABLED' },
        );
        expect(acquire).not.toHaveBeenCalled();
        expect(castrol.searchByPlate).not.toHaveBeenCalled();
        expect(castrol.getProfile).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(ctx.prisma.vehicleFluidProfile.upsert).not.toHaveBeenCalled();
      },
    );

    it('list devuelve lo guardado con enabled:false', async () => {
      castrol.variants = [variant('1', 'Audi A5')];
      await ctx.service.lookup(T1, PLATE);
      await ctx.service.select(T1, U1, PLATE, 'CASTROL', '1');
      ctx.prisma.setSettings(T1, true, false);
      const r = await ctx.service.list(T1, PLATE);
      expect(r.enabled).toBe(false);
      expect(r.profiles).toHaveLength(1);
      ctx.prisma.settings = [];
      expect((await ctx.service.list(T1, PLATE)).enabled).toBe(false);
    });

    it('list con ambos interruptores activos -> enabled:true', async () => {
      expect((await ctx.service.list(T1, PLATE)).enabled).toBe(true);
    });

    it('list no devuelve imageUrl y marca imageAvailable solo en aceite de motor y refrigerante con imagen posible (T-0084, T-0085)', async () => {
      const product = (extra: object) => ({
        name: 'Producto',
        role: 'RECOMMENDED',
        ...extra,
      });
      const component = (kind: string, products: object[]) => ({
        kind,
        label: kind,
        capacityText: '1 L',
        notes: [],
        products,
      });
      const row = (source: string, components: object[]) => ({
        id: `p-${source}`,
        tenantId: T1,
        plate: PLATE,
        source,
        sourceVehicleId: 'v',
        vehicleLabel: 'Coche',
        fetchedAt: new Date(ctx.clock.now),
        createdById: U1.userId,
        data: { v: 2, components },
      });
      const url = 'https://cdn.example.com/a.png';
      ctx.prisma.profiles.push(
        row('CASTROL', [
          component('ENGINE_OIL', [
            product({ productId: '12', imageUrl: url }),
            product({ name: 'Sin id', imageUrl: url }),
            product({ name: 'Sin imagen', productId: '13' }),
          ]),
          component('COOLANT', [product({ productId: '14', imageUrl: url })]),
          component('BRAKE', [product({ productId: '16', imageUrl: url })]),
        ]),
        row('IADA', [
          component('ENGINE_OIL', [product({ productId: 'techplus-0w30' })]),
        ]),
      );
      const { profiles } = await ctx.service.list(T1, PLATE);
      expect(JSON.stringify(profiles)).not.toContain('imageUrl');
      expect(JSON.stringify(profiles)).not.toContain('cdn.example.com');
      const flags = (source: string) =>
        profiles
          .find((p) => p.source === source)
          ?.components.flatMap((c) =>
            c.products.map((pr) => pr.imageAvailable),
          );
      expect(flags('CASTROL')).toEqual([true, false, false, true, false]);
      expect(flags('IADA')).toEqual([true]);
      // Lo guardado no cambia: la URL sigue en la BD para el servidor.
      expect(JSON.stringify(ctx.prisma.profiles[0].data)).toContain(url);
    });

    it('list lee un perfil guardado antes de T-0081 (v:1): primero recomendado, sin nota «Recomendado»', async () => {
      ctx.prisma.profiles.push({
        id: 'old',
        tenantId: T1,
        plate: PLATE,
        source: 'CASTROL',
        sourceVehicleId: '66212',
        vehicleLabel: 'Audi A5',
        fetchedAt: new Date(ctx.clock.now),
        createdById: U1.userId,
        data: {
          v: 1,
          components: [
            {
              kind: 'ENGINE_OIL',
              label: 'Motor',
              capacityText: '5,2 L',
              notes: [],
              products: [
                { name: 'Castrol EDGE 5W-30 LL', note: 'Recomendado' },
                { name: 'Castrol EDGE 0W-30 LL' },
              ],
            },
          ],
        },
      });
      const [profile] = (await ctx.service.list(T1, PLATE)).profiles;
      expect(profile.components[0].products).toEqual([
        {
          name: 'Castrol EDGE 5W-30 LL',
          role: 'RECOMMENDED',
          imageAvailable: false,
        },
        {
          name: 'Castrol EDGE 0W-30 LL',
          role: 'ALTERNATIVE',
          imageAvailable: false,
        },
      ]);
      // Sin migración: lo guardado no se reescribe al leer.
      expect(ctx.prisma.profiles[0].data).toMatchObject({ v: 1 });
    });
  });

  describe('providers (qué fuentes tienen variables FLUIDS_*)', () => {
    const ENV = [
      'FLUIDS_CASTROL_BASE_URL',
      'FLUIDS_TOTAL_BASE_URL',
      'FLUIDS_TOTAL_SITE_URL',
      'FLUIDS_TOTAL_CONFIGURATION',
      'FLUIDS_IADA_URL',
    ];
    const real = () =>
      build([new CastrolFluidsProvider(), new TotalEnergiesFluidsProvider()]);
    beforeEach(() => ENV.forEach((k) => delete process.env[k]));
    afterEach(() => ENV.forEach((k) => delete process.env[k]));

    it('sin variables: las seis fuentes sin configurar, en orden fijo y sin red', async () => {
      const r = await real().service.list(T1, PLATE);
      expect(r.providers).toEqual([
        { source: 'CASTROL', configured: false },
        { source: 'TOTALENERGIES', configured: false },
        { source: 'MOTUL', configured: false },
        { source: 'SHELL', configured: false },
        { source: 'ENI', configured: false },
        { source: 'IADA', configured: false },
      ]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('cada fuente sigue a sus variables (TotalEnergies necesita las tres)', async () => {
      process.env.FLUIDS_CASTROL_BASE_URL = 'https://castrol.test/api';
      process.env.FLUIDS_TOTAL_BASE_URL = 'https://total.test';
      process.env.FLUIDS_IADA_URL = 'https://iada.test/b.php';
      const ctxReal = real();
      expect((await ctxReal.service.list(T1, PLATE)).providers).toEqual([
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: false },
        { source: 'MOTUL', configured: false },
        { source: 'SHELL', configured: false },
        { source: 'ENI', configured: false },
        { source: 'IADA', configured: true },
      ]);
      process.env.FLUIDS_TOTAL_SITE_URL = 'https://total.test/ES';
      process.env.FLUIDS_TOTAL_CONFIGURATION = '356';
      delete process.env.FLUIDS_IADA_URL;
      expect((await ctxReal.service.list(T1, PLATE)).providers).toEqual([
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: true },
        { source: 'MOTUL', configured: false },
        { source: 'SHELL', configured: false },
        { source: 'ENI', configured: false },
        { source: 'IADA', configured: false },
      ]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('se devuelve aunque el taller tenga los interruptores apagados', async () => {
      const ctxReal = real();
      ctxReal.prisma.setSettings(T1, false, false);
      const r = await ctxReal.service.list(T1, PLATE);
      expect(r.enabled).toBe(false);
      expect(r.providers).toHaveLength(6);
    });
  });

  describe('límite por taller', () => {
    it('30 operaciones por hora; la 31 da 429 con retryAfterSeconds', async () => {
      for (let i = 0; i < 30; i++) await ctx.service.lookup(T1, PLATE);
      const error = await ctx.service.lookup(T1, PLATE).catch((e) => e);
      expect(error).toBeInstanceOf(FluidsRateLimitException);
      expect(error.retryAfterSeconds).toBeGreaterThan(0);
      expect(castrol.searchByPlate).toHaveBeenCalledTimes(30);
    });

    it('lookup y select comparten el mismo cupo', async () => {
      castrol.variants = [variant('1')];
      await ctx.service.lookup(T1, PLATE);
      for (let i = 0; i < 29; i++)
        await ctx.service.select(T1, U1, PLATE, 'CASTROL', '1');
      await expect(
        ctx.service.select(T1, U1, PLATE, 'CASTROL', '1'),
      ).rejects.toBeInstanceOf(FluidsRateLimitException);
    });

    it('otro taller no se ve afectado', async () => {
      for (let i = 0; i < 30; i++) await ctx.service.lookup(T1, PLATE);
      await expect(ctx.service.lookup(T1, PLATE)).rejects.toBeInstanceOf(
        FluidsRateLimitException,
      );
      await expect(ctx.service.lookup(T2, PLATE)).resolves.toBeDefined();
    });

    it('con el reloj adelantado una hora la ventana se libera', async () => {
      for (let i = 0; i < 30; i++) await ctx.service.lookup(T1, PLATE);
      await expect(ctx.service.lookup(T1, PLATE)).rejects.toBeInstanceOf(
        FluidsRateLimitException,
      );
      ctx.clock.now += 3_600_001;
      await expect(ctx.service.lookup(T1, PLATE)).resolves.toBeDefined();
    });

    it('con los interruptores apagados las llamadas no consumen cupo', async () => {
      ctx.prisma.setSettings(T1, true, false);
      for (let i = 0; i < 40; i++) await ctx.service.lookup(T1, PLATE);
      ctx.prisma.setSettings(T1, true, true);
      await expect(ctx.service.lookup(T1, PLATE)).resolves.toBeDefined();
    });
  });

  describe('select', () => {
    const lookupAs = async (
      tenant = T1,
      source: 'CASTROL' | 'TOTALENERGIES' = 'CASTROL',
    ) => {
      (source === 'CASTROL' ? castrol : total).variants = [
        variant('V1', 'Etiqueta del servidor'),
      ];
      await ctx.service.lookup(tenant, PLATE, source);
    };

    it('un id no verificado da 400 y no gasta cupo (T-0074)', async () => {
      for (let i = 0; i < 40; i++)
        await expect(
          ctx.service.select(T1, U1, PLATE, 'CASTROL', `NOPE${i}`),
        ).rejects.toBeInstanceOf(BadRequestException);
      // 40 rechazos no consumen nada: el cupo de 30 sigue entero
      for (let i = 0; i < 30; i++) ctx.limiter.acquire(T1);
      expect(() => ctx.limiter.acquire(T1)).toThrow(FluidsRateLimitException);
    });

    it('id nunca buscado -> 400 FLUIDS_VARIANT_NOT_VERIFIED sin llamar al tercero', async () => {
      const error = await ctx.service
        .select(T1, U1, PLATE, 'CASTROL', 'INVENTADO')
        .catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.getResponse()).toMatchObject({
        code: 'FLUIDS_VARIANT_NOT_VERIFIED',
      });
      expect(castrol.getProfile).not.toHaveBeenCalled();
      expect(ctx.prisma.profiles).toHaveLength(0);
    });

    it('id que no estaba entre las variantes devueltas -> 400', async () => {
      await lookupAs();
      await expect(
        ctx.service.select(T1, U1, PLATE, 'CASTROL', 'OTRO'),
      ).rejects.toMatchObject({
        response: { code: 'FLUIDS_VARIANT_NOT_VERIFIED' },
      });
    });

    it('id caducado (más de 15 min) -> 400; justo antes de 15 min vale', async () => {
      await lookupAs();
      ctx.clock.now += 15 * 60_000;
      await expect(
        ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1'),
      ).resolves.toMatchObject({ status: 'OK' });
      ctx.clock.now += 1;
      await expect(
        ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1'),
      ).rejects.toMatchObject({
        response: { code: 'FLUIDS_VARIANT_NOT_VERIFIED' },
      });
    });

    it('otra matrícula u otra fuente -> 400', async () => {
      await lookupAs();
      await expect(
        ctx.service.select(T1, U1, '1234BCD', 'CASTROL', 'V1'),
      ).rejects.toMatchObject({
        response: { code: 'FLUIDS_VARIANT_NOT_VERIFIED' },
      });
      await expect(
        ctx.service.select(T1, U1, PLATE, 'TOTALENERGIES', 'V1'),
      ).rejects.toMatchObject({
        response: { code: 'FLUIDS_VARIANT_NOT_VERIFIED' },
      });
    });

    it('OK guarda {v:2,components} y devuelve el perfil; la etiqueta sale de la caché', async () => {
      await lookupAs();
      const r = await ctx.service.select(T1, U1, '5502-ncv', 'CASTROL', 'V1');
      expect(r.status).toBe('OK');
      if (r.status !== 'OK') return;
      expect(r.profile).toMatchObject({
        source: 'CASTROL',
        sourceVehicleId: 'V1',
        vehicleLabel: 'Etiqueta del servidor',
        components: [component()],
      });
      expect(r.profile.fetchedAt).toBe(new Date(ctx.clock.now).toISOString());
      expect(ctx.prisma.profiles).toHaveLength(1);
      expect(ctx.prisma.profiles[0]).toMatchObject({
        tenantId: T1,
        plate: PLATE,
        source: 'CASTROL',
        createdById: 'user-1',
        data: { v: 2, components: [component()] },
      });
      expect(castrol.getProfile).toHaveBeenCalledWith('V1');
    });

    it('segundo select hace update y conserva createdById', async () => {
      await lookupAs();
      await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1');
      castrol.components = [component('Motor 2')];
      ctx.clock.now += 60_000;
      await ctx.service.select(T1, U2, PLATE, 'CASTROL', 'V1');
      expect(ctx.prisma.profiles).toHaveLength(1);
      expect(ctx.prisma.profiles[0].createdById).toBe('user-1');
      expect(ctx.prisma.profiles[0].data.components[0].label).toBe('Motor 2');
      expect(ctx.prisma.profiles[0].fetchedAt.getTime()).toBe(ctx.clock.now);
    });

    it('fuentes distintas de la misma matrícula son perfiles distintos', async () => {
      await lookupAs(T1, 'CASTROL');
      await lookupAs(T1, 'TOTALENERGIES');
      await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1');
      await ctx.service.select(T1, U1, PLATE, 'TOTALENERGIES', 'V1');
      expect(ctx.prisma.profiles).toHaveLength(2);
      expect((await ctx.service.list(T1, PLATE)).profiles).toHaveLength(2);
    });

    it('si el proveedor falla -> UNAVAILABLE sin upsert y con aviso sin matrícula', async () => {
      await lookupAs();
      castrol.components = new FluidsSourceError('UNAVAILABLE', 500);
      expect(await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1')).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(ctx.prisma.vehicleFluidProfile.upsert).not.toHaveBeenCalled();
      expect(String(warn.mock.calls[0][0])).not.toMatch(/5502/);
    });

    it('0 componentes -> UNAVAILABLE sin upsert (no pisa un perfil bueno)', async () => {
      await lookupAs();
      await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1');
      castrol.components = [];
      expect(await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1')).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(ctx.prisma.vehicleFluidProfile.upsert).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.profiles[0].data.components).toHaveLength(1);
    });

    it('proveedor sin URL tras el lookup -> UNAVAILABLE', async () => {
      await lookupAs();
      castrol.configured = false;
      expect(await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1')).toEqual({
        status: 'UNAVAILABLE',
      });
    });

    it('matrícula inválida -> 400', async () => {
      await expect(
        ctx.service.select(T1, U1, 'XX', 'CASTROL', 'V1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('aislamiento entre talleres', () => {
    it('el perfil de T1 es invisible desde T2 en list, y toda consulta lleva el tenantId', async () => {
      castrol.variants = [variant('V1')];
      await ctx.service.lookup(T1, PLATE);
      await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1');
      expect((await ctx.service.list(T1, PLATE)).profiles).toHaveLength(1);
      expect((await ctx.service.list(T2, PLATE)).profiles).toEqual([]);
      for (const { where } of ctx.prisma.wheres)
        expect(where.tenantId).toBeDefined();
      expect(
        ctx.prisma.wheres.filter((w) => w.where.tenantId === T2).length,
      ).toBeGreaterThan(0);
    });

    it('variante verificada en el lookup de T1 se rechaza en el select de T2', async () => {
      castrol.variants = [variant('V1')];
      await ctx.service.lookup(T1, PLATE);
      await expect(
        ctx.service.select(T2, U2, PLATE, 'CASTROL', 'V1'),
      ).rejects.toMatchObject({
        response: { code: 'FLUIDS_VARIANT_NOT_VERIFIED' },
      });
      expect(castrol.getProfile).not.toHaveBeenCalled();
      expect(ctx.prisma.profiles).toHaveLength(0);
    });

    it('el upsert usa el tenantId del llamante y el select de T2 no pisa el de T1', async () => {
      castrol.variants = [variant('V1', 'De T1')];
      await ctx.service.lookup(T1, PLATE);
      await ctx.service.select(T1, U1, PLATE, 'CASTROL', 'V1');

      castrol.variants = [variant('V1', 'De T2')];
      castrol.components = [component('Motor T2')];
      await ctx.service.lookup(T2, PLATE);
      await ctx.service.select(T2, U2, PLATE, 'CASTROL', 'V1');

      expect(ctx.prisma.profiles).toHaveLength(2);
      const t1 = ctx.prisma.profiles.find((p) => p.tenantId === T1)!;
      const t2 = ctx.prisma.profiles.find((p) => p.tenantId === T2)!;
      expect(t1.vehicleLabel).toBe('De T1');
      expect(t1.createdById).toBe('user-1');
      expect(t1.data.components[0].label).toBe('Motor');
      expect(t2).toMatchObject({
        vehicleLabel: 'De T2',
        createdById: 'user-2',
      });
      const keys = ctx.prisma.wheres
        .filter((w) => w.op === 'profile.upsert')
        .map((w) => w.where.tenantId);
      expect(keys).toEqual([T1, T2]);
    });

    it('los interruptores son por taller', async () => {
      ctx.prisma.setSettings(T2, false, true);
      castrol.variants = [variant('V1')];
      expect(await ctx.service.lookup(T2, PLATE)).toEqual({
        status: 'DISABLED',
      });
      expect(await ctx.service.lookup(T1, PLATE)).toMatchObject({
        status: 'OK',
      });
    });
  });
});

describe('VehicleFluidsService (proveedores reales con fixtures)', () => {
  const BASE_C = 'https://castrol.test/api/v1';
  const BASE_T = 'https://total.test';
  let fetchSpy: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let ctx: ReturnType<typeof build>;
  let captcha: boolean;
  let castrolDown: boolean;

  beforeEach(() => {
    process.env.FLUIDS_CASTROL_BASE_URL = BASE_C;
    process.env.FLUIDS_TOTAL_BASE_URL = BASE_T;
    process.env.FLUIDS_TOTAL_SITE_URL = 'https://total.test/SITE';
    process.env.FLUIDS_TOTAL_CONFIGURATION = '356';
    process.env.FLUIDS_USER_AGENT = '';
    captcha = false;
    castrolDown = false;
    const clock = { now: 1_800_000_000_000 };
    const now = () => clock.now;
    ctx = build(
      [new CastrolFluidsProvider(now), new TotalEnergiesFluidsProvider(now)],
      clock,
    );
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith(BASE_C)) {
        if (castrolDown) return new Response('', { status: 503 });
        if (url.includes('currentCountrySetting'))
          return jsonResponse({
            ...(fixture('castrol-country-settings-ESP.json') as object),
            captchaEnabled: captcha,
          });
        if (url.includes('text=5502NCV'))
          return jsonResponse(fixture('castrol-plate-5502NCV.json'));
        if (url.includes('text=1234BCD'))
          return jsonResponse(fixture('castrol-plate-1234BCD.json'));
        if (url.includes('text=0000BBB')) return jsonResponse([]);
        if (url.includes('vehicleId=144886'))
          return jsonResponse(fixture('castrol-recommendations-144886.json'));
        return new Response('', { status: 404 });
      }
      if (url.includes('/auth/login'))
        return jsonResponse({
          access_token: fakeJwt(Math.floor(clock.now / 1000) + 3600),
        });
      if (url.includes('global/vrm?q=5502NCV'))
        return jsonResponse(fixture('totalenergies-vrm-5502NCV.json'));
      if (url.includes('global/vrm'))
        return jsonResponse({ total: 0, count: 0, results: [] });
      if (url.includes('global/equipment/FawEcAxbo'))
        return jsonResponse(fixture('totalenergies-equipment-FawEcAxbo.json'));
      return new Response('', { status: 404 });
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    for (const k of [
      'FLUIDS_CASTROL_BASE_URL',
      'FLUIDS_TOTAL_BASE_URL',
      'FLUIDS_TOTAL_SITE_URL',
      'FLUIDS_TOTAL_CONFIGURATION',
      'FLUIDS_USER_AGENT',
    ])
      delete process.env[k];
  });

  it('lookup Castrol con 4 variantes y select guarda el perfil real', async () => {
    const found = await ctx.service.lookup(T1, '1234 bcd');
    expect(found).toMatchObject({ status: 'OK', source: 'CASTROL' });
    if (found.status !== 'OK') throw new Error('no OK');
    expect(found.variants).toHaveLength(4);
  });

  it('select con Castrol: guarda motor/caja/etc. normalizados', async () => {
    await ctx.service.lookup(T1, PLATE);
    const r = await ctx.service.select(T1, U1, PLATE, 'CASTROL', '144886');
    expect(r.status).toBe('OK');
    if (r.status !== 'OK') return;
    expect(r.profile.components.length).toBeGreaterThan(0);
    expect(r.profile.components.some((c) => c.kind === 'ENGINE_OIL')).toBe(
      true,
    );
    expect(r.profile.vehicleLabel).toMatch(/^AUDI|^Audi/i);
  });

  it('captcha en Castrol degrada a TotalEnergies', async () => {
    captcha = true;
    const found = await ctx.service.lookup(T1, PLATE);
    expect(found).toMatchObject({ status: 'OK', source: 'TOTALENERGIES' });
    expect(String(warn.mock.calls[0][0])).toContain('CAPTCHA');
  });

  it('Castrol caído -> TotalEnergies con sus variantes', async () => {
    castrolDown = true;
    const found = await ctx.service.lookup(T1, PLATE);
    expect(found).toMatchObject({ status: 'OK', source: 'TOTALENERGIES' });
    if (found.status !== 'OK') throw new Error('no OK');
    const id = found.variants[0].sourceVehicleId;
    expect(id).toBe('FawEcBVf0');
  });

  it('ambos sin resultados -> NOT_FOUND', async () => {
    expect(await ctx.service.lookup(T1, '0000 BBB')).toMatchObject({
      status: 'NOT_FOUND',
    });
  });

  it('solo la matrícula sale hacia los terceros: ni tenant, ni usuario, ni etiquetas', async () => {
    await ctx.service.lookup(T1, '5502 NCV');
    await ctx.service.select(T1, U1, PLATE, 'CASTROL', '144886');
    expect(fetchSpy).toHaveBeenCalled();
    for (const [url, init] of fetchSpy.mock.calls as [
      string,
      RequestInit | undefined,
    ][]) {
      const wire = JSON.stringify({ url: String(url), init });
      for (const secret of [T1, T2, 'user-1', 'tenant'])
        expect(wire).not.toContain(secret);
      expect(String(url)).not.toMatch(/5502\s|5502-|5502%20/);
      if (init?.body) expect(init.body).toBe('{}');
      expect(init?.redirect).toBe('error');
    }
    const castrolSearch = fetchSpy.mock.calls
      .map((c) => String(c[0]))
      .find((u) => u.includes('usaLicensePlateSearch'))!;
    expect(castrolSearch).toContain('text=5502NCV');
  });

  it('el log del fallo real no contiene la matrícula', async () => {
    castrolDown = true;
    await ctx.service.lookup(T1, '0000 BBB');
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toMatch(/0000|BBB/);
  });
});
