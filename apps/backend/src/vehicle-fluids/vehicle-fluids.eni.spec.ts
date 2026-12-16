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
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { EniFluidsProvider } from './providers/eni.provider';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { fakeJwt, fixture, jsonResponse } from './testing/helpers';
import { VariantCache } from './variant-cache';
import { VehicleFluidsService } from './vehicle-fluids.service';
import { FLUIDS_PROVIDER_CLASSES } from './vehicle-fluids.module';

/**
 * T-0090: Eni no busca por matrícula (reCAPTCHA): reutiliza el vehículo guardado (ENI > CASTROL >
 * MOTUL) o busca la matrícula en Castrol (`plateSearchVia`), y pide el detalle a Eni con el id.
 */

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';
const LABEL = 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)';
const KEY = 'clave-secreta-de-prueba-0123456789';

const variant = (id: string): FluidVariant => ({
  sourceVehicleId: id,
  make: 'Audi',
  model: 'A5',
  type: id,
  label: `Audi ${id}`,
});

const component = (): FluidComponent => ({
  kind: 'ENGINE_OIL',
  label: 'Motor',
  capacityText: '3,8 L',
  capacityL: 3.8,
  notes: [],
  products: [{ name: 'Eni i-Sint', role: 'RECOMMENDED', productId: '1016' }],
});

class FakeProvider implements FluidsProvider {
  configured = true;
  plateSearchBlocked?: () => boolean;
  profileBlocked?: () => boolean;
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

describe('registro de Eni', () => {
  it('a petición, con IADA en MATCH, vehículo reutilizable ENI > CASTROL > MOTUL y búsqueda vía Castrol', () => {
    expect(fluidSourceDef('ENI')).toEqual({
      source: 'ENI',
      cascade: false,
      iadaCross: 'MATCH',
      reuseVehicleIdFrom: ['ENI', 'CASTROL', 'MOTUL'],
      plateSearchVia: 'CASTROL',
      plateSearchesPerTenantDay: undefined,
      profilesPerTenantDay: 20,
    });
    expect(FLUID_SOURCES).toContain('ENI');
  });

  it('ninguna otra fuente delega la búsqueda', () => {
    for (const source of FLUID_SOURCES)
      if (source !== 'ENI')
        expect(fluidSourceDef(source).plateSearchVia).toBeUndefined();
  });

  it('su clase está en FLUIDS_PROVIDER_CLASSES en el mismo orden que el registro', () => {
    expect(FLUIDS_PROVIDER_CLASSES).toContain(EniFluidsProvider);
    expect(
      FLUIDS_PROVIDER_CLASSES.map(
        (c) => (new (c as new () => FluidsProvider)() as FluidsProvider).source,
      ),
    ).toEqual(FLUID_SOURCES);
  });
});

describe('VehicleFluidsService con Eni', () => {
  let castrol: FakeProvider;
  let total: FakeProvider;
  let motul: FakeProvider;
  let shell: FakeProvider;
  let eni: FakeProvider;
  let prisma: FakeFluidsPrisma;
  let limiter: FluidsLimiterService;
  let iada: IadaService;
  let service: VehicleFluidsService;
  let clock: { now: number };
  let fetchSpy: jest.SpyInstance;
  let acquire: jest.SpyInstance;
  let cross: jest.SpyInstance;

  const profileRow = (
    tenantId: string,
    source: string,
    id: string,
    label = LABEL,
    plate = PLATE,
  ) =>
    prisma.profiles.push({
      id: `p-${prisma.profiles.length}`,
      tenantId,
      plate,
      source,
      sourceVehicleId: id,
      vehicleLabel: label,
      fetchedAt: new Date(1_800_000_000_000),
      createdById: 'u',
      data: { v: 2, components: [component()] },
    });

  const build = (providers: FluidsProvider[]) => {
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
      providers,
      iada,
    );
    acquire = jest.spyOn(limiter, 'acquire');
    cross = jest.spyOn(iada, 'crossFrom');
  };

  beforeEach(() => {
    castrol = new FakeProvider('CASTROL');
    total = new FakeProvider('TOTALENERGIES');
    motul = new FakeProvider('MOTUL');
    shell = new FakeProvider('SHELL');
    eni = new FakeProvider('ENI');
    prisma = new FakeFluidsPrisma();
    prisma.setSettings(T1, true, true);
    prisma.setSettings(T2, true, true);
    clock = { now: 1_800_000_000_000 };
    build([castrol, total, motul, shell, eni]);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => jest.restoreAllMocks());

  describe('reutilización del vehículo guardado', () => {
    it.each([['ENI', 'CASTROL', 'MOTUL'], ['CASTROL', 'MOTUL'], ['MOTUL']])(
      'con perfiles %s: usa el primero, sin buscar ni gastar cupo ni red',
      async (...sources) => {
        sources.forEach((s, i) =>
          profileRow(T1, s, `${100 + i}`, `Coche ${s}`),
        );
        const r = await service.lookup(T1, '5502 ncv', 'ENI');
        expect(r).toEqual({
          status: 'OK',
          source: 'ENI',
          variants: [
            {
              sourceVehicleId: '100',
              make: '',
              model: '',
              type: `Coche ${sources[0]}`,
              label: `Coche ${sources[0]}`,
            },
          ],
        });
        for (const p of [castrol, motul, eni])
          expect(p.searchByPlate).not.toHaveBeenCalled();
        expect(acquire).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it('un perfil de SHELL, TOTALENERGIES o IADA no se reutiliza', async () => {
      profileRow(T1, 'SHELL', 'FawEcAxbo');
      profileRow(T1, 'TOTALENERGIES', 'FawEcBVf0');
      profileRow(T1, 'IADA', 'abc');
      castrol.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'ENI');
      expect(castrol.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('la consulta de perfiles lleva el tenantId del llamante y la matrícula', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'ENI');
      const where = prisma.wheres.find(
        (w) => w.op === 'profile.findMany',
      )!.where;
      expect(where).toMatchObject({ tenantId: T1, plate: PLATE });
    });

    it('aislamiento: el perfil CASTROL del taller B no sirve al A, que busca en Castrol', async () => {
      profileRow(T2, 'CASTROL', '144886');
      castrol.variants = [variant('777')];
      const r = await service.lookup(T1, PLATE, 'ENI');
      expect(r).toMatchObject({
        status: 'OK',
        source: 'ENI',
        variants: [{ sourceVehicleId: '777' }],
      });
      for (const w of prisma.wheres.filter((x) => x.op === 'profile.findMany'))
        expect(w.where.tenantId).toBe(T1);
    });

    it('select con el vehículo reutilizado: detalle de Eni, perfil ENI y cruce con IADA SKIPPED', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'ENI');
      const r = await service.select(T1, U1, PLATE, 'ENI', '144886');
      expect(r).toMatchObject({
        status: 'OK',
        iada: { status: 'SKIPPED' },
        profile: {
          source: 'ENI',
          sourceVehicleId: '144886',
          vehicleLabel: LABEL,
        },
      });
      expect(eni.getProfile).toHaveBeenCalledWith('144886');
      expect(castrol.getProfile).not.toHaveBeenCalled();
      expect(cross).not.toHaveBeenCalled();
      expect(
        prisma.profiles.find((p) => p.tenantId === T1 && p.source === 'ENI'),
      ).toMatchObject({ plate: PLATE, sourceVehicleId: '144886' });
    });

    it('una vez guardado el perfil ENI, el siguiente lookup lo reutiliza', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'ENI');
      await service.select(T1, U1, PLATE, 'ENI', '144886');
      expect(await service.lookup(T1, PLATE, 'ENI')).toMatchObject({
        status: 'OK',
        source: 'ENI',
      });
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
    });

    it('el taller B no puede elegir la variante reutilizada del A', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'ENI');
      await expect(
        service.select(T2, { userId: 'user-2' }, PLATE, 'ENI', '144886'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(eni.getProfile).not.toHaveBeenCalled();
    });
  });

  describe('sin perfil: la matrícula se busca en Castrol', () => {
    it('una sola operación horaria, variantes bajo ENI y la matrícula solo a Castrol', async () => {
      castrol.variants = [variant('1'), variant('2')];
      const r = await service.lookup(T1, '5502 ncv', 'ENI');
      expect(r).toEqual({
        status: 'OK',
        source: 'ENI',
        variants: [variant('1'), variant('2')],
      });
      expect(castrol.searchByPlate).toHaveBeenCalledTimes(1);
      expect(castrol.searchByPlate).toHaveBeenCalledWith(PLATE);
      expect(eni.searchByPlate).not.toHaveBeenCalled();
      expect(acquire).toHaveBeenCalledTimes(1);
    });

    it('select de una variante buscada: detalle de Eni, perfil ENI y cruce con IADA bajo ENI (MATCH)', async () => {
      castrol.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'ENI');
      const r = await service.select(T1, U1, PLATE, 'ENI', '777');
      expect(r).toMatchObject({
        status: 'OK',
        profile: { source: 'ENI', sourceVehicleId: '777' },
      });
      expect(r.status === 'OK' && r.iada.status).not.toBe('SKIPPED');
      expect(eni.getProfile).toHaveBeenCalledWith('777');
      expect(castrol.getProfile).not.toHaveBeenCalled();
      expect(cross).toHaveBeenCalledTimes(1);
      expect(cross.mock.calls[0][3]).toBe('ENI');
      expect(fluidSourceDef('ENI').iadaCross).toBe('MATCH');
    });

    it('las variantes de Eni no sirven para elegir bajo CASTROL, ni al revés', async () => {
      castrol.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'ENI');
      await expect(
        service.select(T1, U1, PLATE, 'CASTROL', '777'),
      ).rejects.toBeInstanceOf(BadRequestException);
      await service.lookup(T1, PLATE, 'CASTROL');
      await expect(
        service.select(T1, U1, PLATE, 'ENI', '777'),
      ).resolves.toMatchObject({ status: 'OK' });
    });

    it('Castrol sin variantes: NOT_FOUND con tried ENI', async () => {
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'NOT_FOUND',
        tried: ['ENI'],
      });
    });

    it('Castrol falla: UNAVAILABLE con tried ENI, sin más llamadas', async () => {
      castrol.searchByPlate.mockRejectedValue(new Error('boom'));
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['ENI'],
      });
      expect(eni.searchByPlate).not.toHaveBeenCalled();
    });

    it('el límite horario es uno por lookup y se respeta (la 31 falla)', async () => {
      castrol.variants = [variant('1')];
      for (let i = 0; i < 30; i++) await service.lookup(T1, PLATE, 'ENI');
      await expect(service.lookup(T1, PLATE, 'ENI')).rejects.toBeDefined();
    });
  });

  describe('UNAVAILABLE sin llamadas', () => {
    it.each([
      ['Castrol sin configurar', () => (castrol.configured = false)],
      ['Eni sin configurar', () => (eni.configured = false)],
      [
        'Castrol en enfriamiento',
        () => (castrol.plateSearchBlocked = () => true),
      ],
      [
        'Eni en enfriamiento (plateSearchBlocked)',
        () => (eni.plateSearchBlocked = () => true),
      ],
    ])(
      '%s: sin perfil reutilizable no hay cupo, ni búsqueda, ni red',
      async (_n, setup) => {
        setup();
        expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
          status: 'UNAVAILABLE',
          tried: ['ENI'],
        });
        expect(acquire).not.toHaveBeenCalled();
        expect(castrol.searchByPlate).not.toHaveBeenCalled();
        expect(eni.searchByPlate).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it('Eni en enfriamiento de perfiles: UNAVAILABLE aunque haya perfil guardado, sin cupo', async () => {
      eni.profileBlocked = () => true;
      profileRow(T1, 'CASTROL', '144886');
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['ENI'],
      });
      expect(acquire).not.toHaveBeenCalled();
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
    });

    it('select con Eni en enfriamiento de perfiles: UNAVAILABLE antes del cupo y sin llamar', async () => {
      castrol.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'ENI');
      acquire.mockClear();
      eni.profileBlocked = () => true;
      expect(await service.select(T1, U1, PLATE, 'ENI', '777')).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(acquire).not.toHaveBeenCalled();
      expect(eni.getProfile).not.toHaveBeenCalled();
      expect(prisma.profiles).toHaveLength(0);
    });

    it('select: si el detalle de Eni falla o viene vacío, UNAVAILABLE y no se guarda', async () => {
      castrol.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'ENI');
      eni.getProfile.mockRejectedValueOnce(new Error('boom'));
      expect(await service.select(T1, U1, PLATE, 'ENI', '777')).toEqual({
        status: 'UNAVAILABLE',
      });
      eni.getProfile.mockResolvedValueOnce([]);
      expect(await service.select(T1, U1, PLATE, 'ENI', '777')).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(prisma.profiles).toHaveLength(0);
    });
  });

  describe('cupo diario de fichas (20 en 24 h por taller)', () => {
    const pick = async (tenant = T1) => {
      castrol.variants = [variant('777')];
      await service.lookup(tenant, PLATE, 'ENI');
      return service.select(tenant, U1, PLATE, 'ENI', '777');
    };

    it('la ficha 21 es UNAVAILABLE sin red ni cupo horario, y la ventana se libera', async () => {
      for (let i = 0; i < 20; i++)
        expect(await pick()).toMatchObject({ status: 'OK' });
      expect(eni.getProfile).toHaveBeenCalledTimes(20);

      acquire.mockClear();
      castrol.searchByPlate.mockClear();
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['ENI'],
      });
      expect(await service.select(T1, U1, PLATE, 'ENI', '777')).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(acquire).not.toHaveBeenCalled();
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
      expect(eni.getProfile).toHaveBeenCalledTimes(20);
      expect(fetchSpy).not.toHaveBeenCalled();

      clock.now += 24 * 3600 * 1000 + 1;
      expect(await pick()).toMatchObject({ status: 'OK' });
    });

    it('otro taller no se ve afectado', async () => {
      for (let i = 0; i < 20; i++) await pick();
      expect(await pick(T2)).toMatchObject({ status: 'OK' });
    });

    it('sin cupo, tampoco se reutiliza un perfil guardado', async () => {
      for (let i = 0; i < 20; i++) await pick();
      profileRow(T1, 'CASTROL', '144886');
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['ENI'],
      });
    });

    it('reutilizar y buscar no gastan cupo de fichas; no se gasta si la fuente está bloqueada', async () => {
      profileRow(T1, 'CASTROL', '144886');
      for (let i = 0; i < 30; i++) await service.lookup(T1, PLATE, 'ENI');
      eni.profileBlocked = () => true;
      expect(await service.select(T1, U1, PLATE, 'ENI', '144886')).toEqual({
        status: 'UNAVAILABLE',
      });
      eni.profileBlocked = () => false;
      for (let i = 0; i < 20; i++)
        expect(
          await service.select(T1, U1, PLATE, 'ENI', '144886'),
        ).toMatchObject({ status: 'OK' });
    });

    it('el cupo de fichas no se mezcla con el de búsquedas por matrícula', async () => {
      for (let i = 0; i < 20; i++) await pick();
      castrol.variants = [variant('1')];
      expect(await service.lookup(T1, PLATE, 'CASTROL')).toMatchObject({
        status: 'OK',
      });
    });
  });

  describe('fuera de la cascada', () => {
    it('lookup sin source no consulta Eni ni siquiera con perfil guardado', async () => {
      profileRow(T1, 'CASTROL', '144886');
      expect(await service.lookup(T1, PLATE)).toEqual({
        status: 'NOT_FOUND',
        tried: ['CASTROL', 'TOTALENERGIES'],
      });
      expect(eni.searchByPlate).not.toHaveBeenCalled();
    });
  });

  describe('estado de proveedores', () => {
    it('orden del registro con ENI tras SHELL; ENI configurado solo si Castrol también', () => {
      expect(service.providerStatus().map((p) => p.source)).toEqual([
        'CASTROL',
        'TOTALENERGIES',
        'MOTUL',
        'SHELL',
        'ENI',
        'IADA',
      ]);
      const eniStatus = () =>
        service.providerStatus().find((p) => p.source === 'ENI');
      expect(eniStatus()).toEqual({ source: 'ENI', configured: true });
      castrol.configured = false;
      expect(eniStatus()).toEqual({ source: 'ENI', configured: false });
      castrol.configured = true;
      eni.configured = false;
      expect(eniStatus()).toEqual({ source: 'ENI', configured: false });
    });
  });

  describe('la matrícula nunca llega a Eni ni a Olyslager (flujo real)', () => {
    const CASTROL_BASE = 'https://castrol.test/api/v1';
    const ENI_BASE = 'https://olyslager.test/api';
    const ENV = {
      FLUIDS_CASTROL_BASE_URL: CASTROL_BASE,
      FLUIDS_ENI_API_URL: ENI_BASE,
      FLUIDS_ENI_CUSTOMER: 'cliente-eni',
      FLUIDS_ENI_SUBSCRIPTION_KEY: KEY,
    };
    let requests: Array<{ url: string; init: RequestInit }>;
    let logs: jest.SpyInstance[];

    const olyslager = () => requests.filter((r) => r.url.startsWith(ENI_BASE));
    const stringify = (r: { url: string; init: RequestInit }) =>
      JSON.stringify({
        url: r.url,
        headers: r.init.headers,
        body: r.init.body,
      });

    beforeEach(() => {
      Object.assign(process.env, ENV);
      requests = [];
      const now = () => clock.now;
      build([new CastrolFluidsProvider(now), new EniFluidsProvider(now)]);
      fetchSpy.mockImplementation(
        async (input: unknown, init?: RequestInit) => {
          const url = String(input);
          requests.push({ url, init: init ?? {} });
          if (url.includes('currentCountrySetting'))
            return jsonResponse(fixture('castrol-country-settings-ESP.json'));
          if (url.includes('usaLicensePlateSearch'))
            return jsonResponse(fixture('castrol-plate-5502NCV.json'));
          if (url.endsWith('/auth/authentication/token'))
            return new Response(fakeJwt(Math.floor(clock.now / 1000) + 3600));
          if (url.endsWith('/data'))
            return jsonResponse(fixture('eni-type-144886.json'));
          throw new Error(`ruta sin simular: ${url}`);
        },
      );
      logs = [
        jest.spyOn(Logger.prototype, 'warn').mockImplementation(),
        jest.spyOn(Logger.prototype, 'log').mockImplementation(),
        jest.spyOn(Logger.prototype, 'error').mockImplementation(),
      ];
    });
    afterEach(() => {
      for (const k of Object.keys(ENV)) delete process.env[k];
    });

    it('buscar y elegir: Castrol recibe la matrícula; ninguna petición a Olyslager la lleva', async () => {
      const found = await service.lookup(T1, '5502 ncv', 'ENI');
      expect(found).toMatchObject({ status: 'OK', source: 'ENI' });
      const id =
        found.status === 'OK' ? found.variants[0].sourceVehicleId : 'x';
      const picked = await service.select(T1, U1, PLATE, 'ENI', id);
      expect(picked).toMatchObject({
        status: 'OK',
        profile: { source: 'ENI' },
      });

      const toCastrol = requests.filter((r) => r.url.startsWith(CASTROL_BASE));
      expect(toCastrol.some((r) => r.url.includes(PLATE))).toBe(true);
      // Token y detalle: nada más.
      expect(olyslager().map((r) => r.url)).toEqual([
        `${ENI_BASE}/auth/authentication/token`,
        `${ENI_BASE}/data`,
      ]);
      for (const r of olyslager()) {
        const raw = stringify(r);
        for (const needle of [PLATE, '5502', 'ncv', 'NCV', '5502 NCV'])
          expect(raw.toLowerCase()).not.toContain(needle.toLowerCase());
      }
      const body = JSON.parse(olyslager()[1].init.body as string) as {
        variables: { id: number };
      };
      expect(body.variables.id).toBe(Number(id));
    });

    it('con un perfil guardado (reutilización) no hay ninguna petición a Castrol y Eni solo recibe el id', async () => {
      profileRow(T1, 'MOTUL', '144886');
      const found = await service.lookup(T1, PLATE, 'ENI');
      expect(found).toMatchObject({ status: 'OK', source: 'ENI' });
      await service.select(T1, U1, PLATE, 'ENI', '144886');
      expect(requests.filter((r) => r.url.startsWith(CASTROL_BASE))).toEqual(
        [],
      );
      for (const r of olyslager())
        expect(stringify(r).toLowerCase()).not.toContain('5502');
    });

    it('la clave de suscripción solo va en la cabecera x-oly-subscription: ni en URL, cuerpo, logs ni respuestas', async () => {
      const found = await service.lookup(T1, PLATE, 'ENI');
      const id =
        found.status === 'OK' ? found.variants[0].sourceVehicleId : 'x';
      const picked = await service.select(T1, U1, PLATE, 'ENI', id);
      for (const r of requests) {
        expect(r.url).not.toContain(KEY);
        expect(String(r.init.body ?? '')).not.toContain(KEY);
        const headers = (r.init.headers ?? {}) as Record<string, string>;
        for (const [name, value] of Object.entries(headers))
          if (value === KEY) expect(name).toBe('x-oly-subscription');
      }
      expect(JSON.stringify(picked)).not.toContain(KEY);
      expect(JSON.stringify(found)).not.toContain(KEY);
      expect(JSON.stringify(prisma.profiles)).not.toContain(KEY);
      for (const spy of logs)
        expect(JSON.stringify(spy.mock.calls)).not.toContain(KEY);
    });

    it('un 401 al pedir el token enfría Eni: el siguiente lookup no llama a Castrol ni a Olyslager', async () => {
      fetchSpy.mockImplementation(async (input: unknown) => {
        const url = String(input);
        if (url.includes('currentCountrySetting'))
          return jsonResponse(fixture('castrol-country-settings-ESP.json'));
        if (url.includes('usaLicensePlateSearch'))
          return jsonResponse(fixture('castrol-plate-5502NCV.json'));
        return new Response('', { status: 401 });
      });
      const found = await service.lookup(T1, PLATE, 'ENI');
      const id =
        found.status === 'OK' ? found.variants[0].sourceVehicleId : 'x';
      expect(await service.select(T1, U1, PLATE, 'ENI', id)).toEqual({
        status: 'UNAVAILABLE',
      });
      fetchSpy.mockClear();
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['ENI'],
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('un 403 de Olyslager al elegir enfría Eni: el siguiente lookup es UNAVAILABLE sin red', async () => {
      const found = await service.lookup(T1, PLATE, 'ENI');
      const id =
        found.status === 'OK' ? found.variants[0].sourceVehicleId : 'x';
      fetchSpy.mockImplementation(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith('/auth/authentication/token'))
          return new Response(fakeJwt(Math.floor(clock.now / 1000) + 3600));
        return new Response('', { status: 403 });
      });
      expect(await service.select(T1, U1, PLATE, 'ENI', id)).toEqual({
        status: 'UNAVAILABLE',
      });
      fetchSpy.mockClear();
      acquire.mockClear();
      expect(await service.lookup(T1, PLATE, 'ENI')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['ENI'],
      });
      expect(acquire).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
