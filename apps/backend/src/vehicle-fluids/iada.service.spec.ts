import { BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { FluidVariant } from './lib/fluid-profile.types';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { fixture, htmlFixture, htmlResponse } from './testing/helpers';

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';
const URL = 'https://iada.test/buscador.php';

const RECOMMENDATION_A5 = 'iada-recommendation-audi-a5-50tdi.html';

/** Responde como IADA según `action` y el id pedido; cuenta las llamadas. */
function mockIada(
  overrides: Record<string, () => Response | Promise<Response>> = {},
) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
    const body = new URLSearchParams(String(init?.body));
    const action = body.get('action') ?? '';
    const override = overrides[action];
    if (override) return override();
    switch (action) {
      case 'GetMakeList':
        return htmlResponse(htmlFixture('iada-makes-cat1.html'));
      case 'GetModelList':
        return htmlResponse(htmlFixture('iada-models-audi-eu.html'));
      case 'GetTypeList':
        return htmlResponse(htmlFixture('iada-types-audi-a5-f5.html'));
      case 'TypeID2Recommendation':
        return htmlResponse(htmlFixture(RECOMMENDATION_A5));
      default:
        return htmlResponse('', 404);
    }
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
  const service = new IadaService(
    store,
    limiter,
    new IadaFluidsProvider(),
    new IadaCatalogCache(now),
    new IadaTenantCache(now),
  );
  return { prisma, limiter, service, clock };
}

const castrolVariant = (): FluidVariant => {
  const raw = fixture<Array<Record<string, any>>>(
    'castrol-plate-5502NCV.json',
  )[0];
  return {
    sourceVehicleId: String(raw.id),
    make: raw.make,
    model: raw.model,
    type: raw.type,
    yearFrom: raw.yearFrom,
    yearTo: raw.yearTo,
    label: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
  };
};

describe('IadaService', () => {
  beforeEach(() => {
    process.env.FLUIDS_IADA_URL = URL;
    process.env.FLUIDS_IADA_REFERER = 'https://iada.test/buscador/';
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => {
    delete process.env.FLUIDS_IADA_URL;
    delete process.env.FLUIDS_IADA_REFERER;
    jest.restoreAllMocks();
  });

  describe('crossFrom desde Castrol', () => {
    it('5502NCV: MATCHED con el tipo 2020-2025 y guarda el perfil IADA', async () => {
      const spy = mockIada();
      const { service, prisma } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        PLATE,
        'CASTROL',
        castrolVariant(),
      );
      expect(result.status).toBe('MATCHED');
      if (result.status !== 'MATCHED') return;
      expect(result.profile).toMatchObject({
        source: 'IADA',
        sourceVehicleId: '709ab9376fa8ca99',
        vehicleLabel: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
      });
      expect(
        result.profile.components.find((c) => c.kind === 'ENGINE_OIL')
          ?.capacityL,
      ).toBe(6.1);
      expect(prisma.profiles).toHaveLength(1);
      expect(prisma.profiles[0]).toMatchObject({
        tenantId: T1,
        plate: PLATE,
        source: 'IADA',
      });
      // marcas + modelos + tipos del modelo + recomendación
      expect(spy).toHaveBeenCalledTimes(4);
      const [, init] = spy.mock.calls[0];
      const headers = init?.headers as Record<string, string>;
      expect(headers.Referer).toBe('https://iada.test/buscador/');
      expect(String(init?.body)).toContain('lang=es');
      expect(JSON.stringify(prisma.profiles[0].data)).not.toMatch(/<[a-z!/]/i);
    });

    it('la segunda vez sale solo la recomendación (catálogo en caché)', async () => {
      const spy = mockIada();
      const { service } = build();
      await service.crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant());
      spy.mockClear();
      await service.crossFrom(T2, U1, PLATE, 'CASTROL', castrolVariant());
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('AMBIGUOUS con candidatos que ese taller puede elegir, y no otro', async () => {
      mockIada();
      const { service } = build();
      const variant = { ...castrolVariant(), yearFrom: 2019, yearTo: 2021 };
      const result = await service.crossFrom(T1, U1, PLATE, 'CASTROL', variant);
      expect(result.status).toBe('AMBIGUOUS');
      if (result.status !== 'AMBIGUOUS') return;
      expect(result.candidates.map((c) => c.typeId)).toEqual([
        '2d5f6023f0e8ac17',
        '709ab9376fa8ca99',
      ]);
      const ok = await service.selectType(T1, U1, PLATE, '2d5f6023f0e8ac17');
      expect(ok.status).toBe('OK');
      await expect(
        service.selectType(T2, U1, PLATE, '2d5f6023f0e8ac17'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('marca desconocida -> NONE', async () => {
      mockIada();
      const { service } = build();
      const result = await service.crossFrom(T1, U1, PLATE, 'CASTROL', {
        ...castrolVariant(),
        make: 'Marca Rara',
      });
      expect(result).toEqual({ status: 'NONE' });
    });

    it('HTML roto en la recomendación -> UNAVAILABLE y sin perfil IADA', async () => {
      mockIada({
        TypeID2Recommendation: () => htmlResponse('<p>Error</p>'),
      });
      const { service, prisma } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        PLATE,
        'CASTROL',
        castrolVariant(),
      );
      expect(result).toEqual({ status: 'UNAVAILABLE' });
      expect(prisma.profiles).toHaveLength(0);
    });

    it('error de red -> UNAVAILABLE', async () => {
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('caído'));
      const { service } = build();
      expect(
        await service.crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant()),
      ).toEqual({ status: 'UNAVAILABLE' });
    });

    it('sin FLUIDS_IADA_URL no hay red y responde UNAVAILABLE', async () => {
      delete process.env.FLUIDS_IADA_URL;
      const spy = mockIada();
      const { service } = build();
      expect(
        await service.crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant()),
      ).toEqual({ status: 'UNAVAILABLE' });
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('crossFrom desde TotalEnergies', () => {
    it('1234BCD: NONE con preselect «A4, S4, RS 4, 8D», sin guardar nada', async () => {
      mockIada();
      const { service, prisma } = build();
      const total: FluidVariant = {
        sourceVehicleId: 'FawEcAxbo',
        make: 'AUDI',
        model: 'A4',
        type: 'A4 B5 (8D2) 1.9 TDI 55kW (AFF)',
        yearFrom: 1995,
        yearTo: 2000,
        label: 'AUDI x',
      };
      const result = await service.crossFrom(
        T1,
        U1,
        '1234BCD',
        'TOTALENERGIES',
        total,
      );
      expect(result).toMatchObject({
        status: 'NONE',
        preselect: { make: 'Audi (EU)' },
      });
      if (result.status === 'NONE')
        expect(result.preselect?.models.map((m) => m.label)).toEqual([
          'A4, S4, RS 4, 8D (1994-2001)',
        ]);
      expect(prisma.profiles).toHaveLength(0);
    });
  });

  describe('selectores manuales', () => {
    it('cascada marca -> modelo -> tipo -> select, con verificación por taller', async () => {
      const spy = mockIada();
      const { service, prisma } = build();
      const makes = await service.listMakes(T1);
      expect(makes.status).toBe('OK');
      const models = await service.listModels(T1, 'd9fe4c31099efeab');
      expect(models.status).toBe('OK');
      const types = await service.listTypes(T1, '03090538f0b00f47');
      expect(types.status).toBe('OK');
      const saved = await service.selectType(T1, U1, PLATE, '709ab9376fa8ca99');
      expect(saved).toMatchObject({
        status: 'OK',
        profile: {
          source: 'IADA',
          vehicleLabel: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
        },
      });
      expect(spy).toHaveBeenCalledTimes(4);
      expect(prisma.profiles[0].tenantId).toBe(T1);
    });

    it('ids no servidos a ese taller -> 400 FLUIDS_IADA_NOT_VERIFIED', async () => {
      mockIada();
      const { service } = build();
      await service.listMakes(T1);
      await service.listModels(T1, 'd9fe4c31099efeab');
      const code = async (p: Promise<unknown>) =>
        p.catch((e: BadRequestException) => (e.getResponse() as any).code);
      expect(await code(service.listModels(T1, 'noexiste'))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
      expect(await code(service.listTypes(T2, '03090538f0b00f47'))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
      expect(
        await code(service.selectType(T1, U1, PLATE, '709ab9376fa8ca99')),
      ).toBe('FLUIDS_IADA_NOT_VERIFIED');
    });

    it('apagado -> DISABLED sin red; sin URL -> UNAVAILABLE', async () => {
      const spy = mockIada();
      const { service, prisma } = build();
      prisma.setSettings(T1, true, false);
      expect(await service.listMakes(T1)).toEqual({ status: 'DISABLED' });
      expect(spy).not.toHaveBeenCalled();
      delete process.env.FLUIDS_IADA_URL;
      expect(await service.listMakes(T2)).toEqual({ status: 'UNAVAILABLE' });
      expect(spy).not.toHaveBeenCalled();
    });

    it('cupo: gasta 1 solo si sale a la red; selectType siempre 1', async () => {
      mockIada();
      const { service, limiter } = build();
      const acquire = jest.spyOn(limiter, 'acquire');
      await service.listMakes(T1); // red
      await service.listMakes(T1); // caché
      expect(acquire).toHaveBeenCalledTimes(1);
      await service.listModels(T1, 'd9fe4c31099efeab'); // red
      await service.listTypes(T1, '03090538f0b00f47'); // red
      await service.listTypes(T1, '03090538f0b00f47'); // caché
      expect(acquire).toHaveBeenCalledTimes(3);
      await service.selectType(T1, U1, PLATE, '709ab9376fa8ca99');
      expect(acquire).toHaveBeenCalledTimes(4);
    });
  });
});

describe('IadaService (QA T-0072)', () => {
  const MAKE_ID = 'd9fe4c31099efeab';
  const MODEL_A5 = '03090538f0b00f47';
  const TYPE_NEW = '709ab9376fa8ca99';
  const TYPE_OLD = '2d5f6023f0e8ac17';
  const noTags = (value: unknown) =>
    expect(JSON.stringify(value)).not.toMatch(/<[a-z!/]/i);
  const actions = (spy: jest.SpyInstance) =>
    spy.mock.calls.map(([, init]) =>
      new URLSearchParams(String((init as RequestInit).body)).get('action'),
    );
  const code = async (p: Promise<unknown>) =>
    p.then(
      () => 'OK',
      (e: BadRequestException) => (e.getResponse() as any).code ?? e.message,
    );

  beforeEach(() => {
    process.env.FLUIDS_IADA_URL = URL;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => {
    delete process.env.FLUIDS_IADA_URL;
    delete process.env.FLUIDS_IADA_REFERER;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('cruce desde Castrol: preselect en AMBIGUOUS y NONE', () => {
    it('AMBIGUOUS lleva la marca y los modelos de la serie, y quedan verificados para ese taller', async () => {
      mockIada();
      const { service } = build();
      const result = await service.crossFrom(T1, U1, PLATE, 'CASTROL', {
        ...castrolVariant(),
        yearFrom: 2019,
        yearTo: 2021,
      });
      expect(result.status).toBe('AMBIGUOUS');
      if (result.status !== 'AMBIGUOUS') return;
      expect(result.preselect).toMatchObject({
        makeId: MAKE_ID,
        make: 'Audi (EU)',
      });
      expect(result.preselect?.models.map((m) => m.modelId)).toContain(
        MODEL_A5,
      );
      // el modelo preseleccionado se puede abrir en T1 y no en T2
      expect((await service.listTypes(T1, MODEL_A5)).status).toBe('OK');
      expect(await code(service.listTypes(T2, MODEL_A5))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
    });

    it('NONE por tipo inexistente: sigue habiendo preselect (marca y modelo)', async () => {
      mockIada();
      const { service, prisma } = build();
      const result = await service.crossFrom(T1, U1, PLATE, 'CASTROL', {
        ...castrolVariant(),
        type: 'A5 99 TDI inventado',
      });
      expect(result.status).toBe('NONE');
      if (result.status !== 'NONE') return;
      expect(result.preselect?.makeId).toBe(MAKE_ID);
      expect(result.preselect?.models.map((m) => m.modelId)).toEqual([
        MODEL_A5,
      ]);
      expect(prisma.profiles).toHaveLength(0);
    });

    it('NONE con marca conocida pero modelo desconocido: preselect solo con la marca', async () => {
      const spy = mockIada();
      const { service } = build();
      const result = await service.crossFrom(T1, U1, PLATE, 'CASTROL', {
        ...castrolVariant(),
        model: 'Modelo Que No Existe',
      });
      expect(result).toEqual({
        status: 'NONE',
        preselect: { makeId: MAKE_ID, make: 'Audi (EU)', models: [] },
      });
      // marcas + modelos: ningún tipo ni recomendación
      expect(actions(spy)).toEqual(['GetMakeList', 'GetModelList']);
    });

    it('NONE por años que no solapan con ningún tipo del modelo', async () => {
      mockIada();
      const { service } = build();
      const result = await service.crossFrom(T1, U1, PLATE, 'CASTROL', {
        ...castrolVariant(),
        yearFrom: 2030,
        yearTo: 2031,
      });
      expect(result.status).toBe('NONE');
    });

    it('MATCHED con 5502NCV gana el tipo 2020-2025, no el 2018-2020', async () => {
      mockIada();
      const { service } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        PLATE,
        'CASTROL',
        castrolVariant(),
      );
      expect(result).toMatchObject({
        status: 'MATCHED',
        profile: { sourceVehicleId: TYPE_NEW },
      });
      expect(TYPE_OLD).not.toBe(TYPE_NEW);
    });
  });

  describe('cruce desde TotalEnergies', () => {
    const totalVariant = (): FluidVariant => {
      const raw = fixture<{ results: Array<Record<string, string>> }>(
        'totalenergies-vrm-1234BCD.json',
      ).results[0];
      return {
        sourceVehicleId: raw.id,
        make: raw.manufacturer,
        model: raw.series,
        type: raw.model,
        yearFrom: Number(raw.yearfrom),
        yearTo: Number(raw.yearto),
        label: 'AUDI A4',
      };
    };

    it('1234BCD con los datos reales del fixture: NONE y «A4, S4, RS 4, 8D (1994-2001)»', async () => {
      const spy = mockIada();
      const { service, prisma } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        '1234BCD',
        'TOTALENERGIES',
        totalVariant(),
      );
      expect(result.status).toBe('NONE');
      if (result.status !== 'NONE') return;
      expect(result.preselect?.make).toBe('Audi (EU)');
      expect(result.preselect?.models.map((m) => m.label)).toEqual([
        'A4, S4, RS 4, 8D (1994-2001)',
      ]);
      // nunca se cruza solo: ni tipos ni recomendación, ni perfil IADA
      expect(actions(spy)).toEqual(['GetMakeList', 'GetModelList']);
      expect(prisma.profiles).toHaveLength(0);
    });

    it('marca sin equivalente en IADA: NONE sin preselect y solo se pide el catálogo de marcas', async () => {
      const spy = mockIada();
      const { service } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        '1234BCD',
        'TOTALENERGIES',
        {
          ...totalVariant(),
          make: 'MARCA INEXISTENTE',
        },
      );
      expect(result).toEqual({ status: 'NONE' });
      expect(actions(spy)).toEqual(['GetMakeList']);
    });
  });

  describe('HTML inesperado, 500 y timeout: UNAVAILABLE', () => {
    const broken: Array<[string, Record<string, () => Response>]> = [
      ['marcas vacías', { GetMakeList: () => htmlResponse('') }],
      [
        'marcas con otra página',
        { GetMakeList: () => htmlResponse('<html><h1>Login</h1></html>') },
      ],
      [
        'modelos sin <option>',
        { GetModelList: () => htmlResponse('<p>nada</p>') },
      ],
      ['tipos sin <option>', { GetTypeList: () => htmlResponse('Error 1') }],
      [
        'recomendación sin acordeones',
        { TypeID2Recommendation: () => htmlResponse('<div>sin datos</div>') },
      ],
      [
        'recomendación vacía',
        { TypeID2Recommendation: () => htmlResponse('') },
      ],
      [
        'recomendación con 500',
        { TypeID2Recommendation: () => htmlResponse('boom', 500) },
      ],
      ['marcas con 500', { GetMakeList: () => htmlResponse('boom', 500) }],
      ['modelos con 503', { GetModelList: () => htmlResponse('boom', 503) }],
    ];

    it.each(broken)(
      '%s -> UNAVAILABLE, sin perfil IADA nuevo',
      async (_n, ov) => {
        mockIada(ov);
        const { service, prisma } = build();
        const result = await service.crossFrom(
          T1,
          U1,
          PLATE,
          'CASTROL',
          castrolVariant(),
        );
        expect(result).toEqual({ status: 'UNAVAILABLE' });
        expect(prisma.profiles).toHaveLength(0);
      },
    );

    it('timeout de IADA (AbortError) -> UNAVAILABLE', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockRejectedValue(
          Object.assign(new Error('aborted'), { name: 'AbortError' }),
        );
      const { service } = build();
      expect(
        await service.crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant()),
      ).toEqual({ status: 'UNAVAILABLE' });
    });

    it('un fallo no se cachea: el siguiente intento vuelve a pedir y funciona', async () => {
      const spy = mockIada({ GetMakeList: () => htmlResponse('', 500) });
      const { service } = build();
      expect(
        (await service.crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant()))
          .status,
      ).toBe('UNAVAILABLE');
      spy.mockRestore();
      mockIada();
      expect(
        (await service.crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant()))
          .status,
      ).toBe('MATCHED');
    });

    it('selectores manuales con IADA caída: UNAVAILABLE (no 500) y selectType sin guardar', async () => {
      mockIada();
      const { service, prisma } = build();
      await service.listMakes(T1);
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      mockIada({ TypeID2Recommendation: () => htmlResponse('<p>x</p>') });
      expect(await service.selectType(T1, U1, PLATE, TYPE_NEW)).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(prisma.profiles).toHaveLength(0);
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('caído'));
      // catálogo frío (otra instancia) y red caída
      expect(await build().service.listMakes(T2)).toEqual({
        status: 'UNAVAILABLE',
      });
    });
  });

  describe('presupuesto de 15 s del cruce', () => {
    it('una marca que nunca responde: UNAVAILABLE a los 15 s y, si responde tarde, no sale ninguna llamada más', async () => {
      jest.useFakeTimers();
      let release: (r: Response) => void = () => undefined;
      const spy = jest.spyOn(global, 'fetch').mockImplementation((_u, init) => {
        const action = new URLSearchParams(String(init?.body)).get('action');
        if (action === 'GetMakeList')
          return new Promise<Response>((resolve) => (release = resolve));
        return Promise.resolve(
          htmlResponse(htmlFixture('iada-models-audi-eu.html')),
        );
      });
      const { service, prisma } = build();
      let done: unknown;
      const pending = service
        .crossFrom(T1, U1, PLATE, 'CASTROL', castrolVariant())
        .then((r) => (done = r));
      await jest.advanceTimersByTimeAsync(14_999);
      expect(done).toBeUndefined();
      await jest.advanceTimersByTimeAsync(2);
      await pending;
      expect(done).toEqual({ status: 'UNAVAILABLE' });
      // la respuesta llega tarde: la operación está cancelada y no continúa la cascada
      release(htmlResponse(htmlFixture('iada-makes-cat1.html')));
      await jest.advanceTimersByTimeAsync(1000);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(prisma.profiles).toHaveLength(0);
    });

    it('si el presupuesto salta mientras se pide la recomendación no se guarda el perfil', async () => {
      jest.useFakeTimers();
      let release: (r: Response) => void = () => undefined;
      jest.spyOn(global, 'fetch').mockImplementation((_u, init) => {
        const action = new URLSearchParams(String(init?.body)).get('action');
        if (action === 'TypeID2Recommendation')
          return new Promise<Response>((resolve) => (release = resolve));
        return Promise.resolve(
          htmlResponse(
            htmlFixture(
              action === 'GetMakeList'
                ? 'iada-makes-cat1.html'
                : action === 'GetModelList'
                  ? 'iada-models-audi-eu.html'
                  : 'iada-types-audi-a5-f5.html',
            ),
          ),
        );
      });
      const { service, prisma } = build();
      const pending = service.crossFrom(
        T1,
        U1,
        PLATE,
        'CASTROL',
        castrolVariant(),
      );
      await jest.advanceTimersByTimeAsync(15_001);
      expect(await pending).toEqual({ status: 'UNAVAILABLE' });
      release(htmlResponse(htmlFixture(RECOMMENDATION_A5)));
      await jest.advanceTimersByTimeAsync(1000);
      expect(prisma.profiles).toHaveLength(0);
    });

    it('un cruce normal no deja temporizadores pendientes', async () => {
      jest.useFakeTimers();
      mockIada();
      const { service } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        PLATE,
        'CASTROL',
        castrolVariant(),
      );
      expect(result.status).toBe('MATCHED');
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('ni un campo guardado o devuelto lleva HTML', () => {
    const maliciousSetup = () =>
      mockIada({
        TypeID2Recommendation: () =>
          htmlResponse(htmlFixture('iada-recommendation-malicious.html')),
      });

    it('cruce MATCHED con recomendación maliciosa: perfil y fila sin etiquetas', async () => {
      maliciousSetup();
      const { service, prisma } = build();
      const result = await service.crossFrom(
        T1,
        U1,
        PLATE,
        'CASTROL',
        castrolVariant(),
      );
      expect(result.status).toBe('MATCHED');
      noTags(result);
      noTags(prisma.profiles.map((p) => p.data));
      noTags(prisma.profiles.map((p) => p.vehicleLabel));
      expect(JSON.stringify(prisma.profiles)).not.toMatch(
        /onerror|onload|onclick|javascript:/i,
      );
    });

    it('iada/select con recomendación maliciosa: lo guardado y lo devuelto sin etiquetas', async () => {
      maliciousSetup();
      const { service, prisma } = build();
      await service.listMakes(T1);
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      const result = await service.selectType(T1, U1, PLATE, TYPE_NEW);
      expect(result.status).toBe('OK');
      noTags(result);
      noTags(prisma.profiles.map((p) => p.data));
      noTags(prisma.profiles.map((p) => p.vehicleLabel));
    });

    it('listas y etiqueta guardada con opciones maliciosas: sin etiquetas', async () => {
      mockIada({
        GetModelList: () =>
          htmlResponse(
            '<option value="0">Seleccione</option>' +
              '<option value="aa11"><script>alert(1)</script>A5 &lt;img src=x onerror=alert(1)&gt; (2016-2025)</option>',
          ),
        GetTypeList: () =>
          htmlResponse(
            '<option value="bb22"><b>Tipo</b> &lt;b&gt;x&lt;/b&gt; <img src=x onerror=alert(2)> (2020-2025)</option>',
          ),
      });
      const { service, prisma } = build();
      noTags(await service.listMakes(T1));
      noTags(await service.listModels(T1, MAKE_ID));
      noTags(await service.listTypes(T1, 'aa11'));
      const saved = await service.selectType(T1, U1, PLATE, 'bb22');
      expect(saved.status).toBe('OK');
      noTags(saved);
      noTags(prisma.profiles);
    });
  });

  describe('aislamiento entre talleres', () => {
    it('typeId y modelId servidos a T1 dan 400 en T2, aunque el catálogo esté en caché', async () => {
      const spy = mockIada();
      const { service } = build();
      await service.listMakes(T1);
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      spy.mockClear();
      expect(await code(service.listTypes(T2, MODEL_A5))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
      expect(await code(service.selectType(T2, U1, PLATE, TYPE_NEW))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
      expect(spy).not.toHaveBeenCalled();
      // T2 sigue su propia cascada con el catálogo compartido y sin red
      expect((await service.listModels(T2, MAKE_ID)).status).toBe('OK');
      expect((await service.listTypes(T2, MODEL_A5)).status).toBe('OK');
      expect(
        (await service.selectType(T2, { userId: 'u2' }, PLATE, TYPE_NEW))
          .status,
      ).toBe('OK');
    });

    it('el perfil IADA se guarda en el taller que lo pidió, también con la misma matrícula', async () => {
      mockIada();
      const { service, prisma } = build();
      for (const t of [T1, T2]) {
        await service.listMakes(t);
        await service.listModels(t, MAKE_ID);
        await service.listTypes(t, MODEL_A5);
        await service.selectType(t, { userId: `u-${t}` }, PLATE, TYPE_NEW);
      }
      expect(prisma.profiles.map((p) => [p.tenantId, p.createdById])).toEqual([
        [T1, `u-${T1}`],
        [T2, `u-${T2}`],
      ]);
    });

    it('lo servido a un taller caduca a los 15 min (el catálogo, a las 6 h)', async () => {
      const spy = mockIada();
      const { service, clock } = build();
      await service.listMakes(T1);
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      clock.now += 15 * 60 * 1000 + 1;
      expect(await code(service.selectType(T1, U1, PLATE, TYPE_NEW))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
      expect(await code(service.listTypes(T1, MODEL_A5))).toBe(
        'FLUIDS_IADA_NOT_VERIFIED',
      );
      spy.mockClear();
      await service.listMakes(T1); // sigue en caché (< 6 h)
      expect(spy).not.toHaveBeenCalled();
      clock.now += 6 * 60 * 60 * 1000;
      await service.listMakes(T1);
      expect(actions(spy)).toEqual(['GetMakeList']);
    });

    it('el cupo es por taller: agotar T1 no afecta a T2 y se libera a la hora', async () => {
      mockIada();
      const { service, limiter, clock } = build();
      await service.listMakes(T1);
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      for (let i = 0; i < 27; i++) limiter.acquire(T1); // 3 gastadas + 27 = 30
      await expect(
        service.selectType(T1, U1, PLATE, TYPE_NEW),
      ).rejects.toMatchObject({ status: 429 });
      // la caché sigue sirviendo aunque no haya cupo: no sale a la red
      expect((await service.listMakes(T1)).status).toBe('OK');
      // T2 conserva su cupo
      expect((await service.listMakes(T2)).status).toBe('OK');
      clock.now += 3_600_001;
      // lo servido caducó a los 15 min: se vuelve a elegir (desde caché, sin cupo)
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      expect((await service.selectType(T1, U1, PLATE, TYPE_NEW)).status).toBe(
        'OK',
      );
    });
  });

  describe('interruptores y configuración', () => {
    it.each([
      ['plan no permitido', false, true],
      ['taller apagado', true, false],
      ['ambos apagados', false, false],
    ])(
      '%s -> DISABLED en los 4 métodos, sin red',
      async (_n, allowed, enabled) => {
        const spy = mockIada();
        const { service, prisma } = build();
        prisma.setSettings(T1, allowed, enabled);
        expect(await service.listMakes(T1)).toEqual({ status: 'DISABLED' });
        expect(await service.listModels(T1, MAKE_ID)).toEqual({
          status: 'DISABLED',
        });
        expect(await service.listTypes(T1, MODEL_A5)).toEqual({
          status: 'DISABLED',
        });
        expect(await service.selectType(T1, U1, PLATE, TYPE_NEW)).toEqual({
          status: 'DISABLED',
        });
        expect(spy).not.toHaveBeenCalled();
      },
    );

    it('taller sin fila de ajustes -> DISABLED', async () => {
      const spy = mockIada();
      const { service } = build();
      expect(await service.listMakes('tenant-nuevo')).toEqual({
        status: 'DISABLED',
      });
      expect(spy).not.toHaveBeenCalled();
    });

    it('sin FLUIDS_IADA_URL: UNAVAILABLE en los 4 métodos, sin red y sin gastar cupo', async () => {
      delete process.env.FLUIDS_IADA_URL;
      const spy = mockIada();
      const { service, limiter } = build();
      const acquire = jest.spyOn(limiter, 'acquire');
      expect(await service.listMakes(T1)).toEqual({ status: 'UNAVAILABLE' });
      expect(await service.listModels(T1, MAKE_ID)).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(await service.listTypes(T1, MODEL_A5)).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(await service.selectType(T1, U1, PLATE, TYPE_NEW)).toEqual({
        status: 'UNAVAILABLE',
      });
      expect(spy).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
    });

    it('selectType valida la matrícula (400) antes de gastar cupo', async () => {
      mockIada();
      const { service, limiter } = build();
      const acquire = jest.spyOn(limiter, 'acquire');
      await expect(
        service.selectType(T1, U1, 'HOLA', TYPE_NEW),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(acquire).not.toHaveBeenCalled();
    });
  });

  describe('cupo', () => {
    it('iada/select con un id no verificado no gasta cupo', async () => {
      mockIada();
      const { service, limiter } = build();
      const acquire = jest.spyOn(limiter, 'acquire');
      for (let i = 0; i < 40; i++)
        await code(service.selectType(T1, U1, PLATE, `x${i}`));
      expect(acquire).not.toHaveBeenCalled();
    });

    it('listas servidas desde caché no gastan: 100 lecturas = 0 operaciones nuevas', async () => {
      mockIada();
      const { service, limiter } = build();
      await service.listMakes(T1);
      await service.listModels(T1, MAKE_ID);
      await service.listTypes(T1, MODEL_A5);
      const acquire = jest.spyOn(limiter, 'acquire');
      for (let i = 0; i < 100; i++) {
        await service.listMakes(T1);
        await service.listModels(T1, MAKE_ID);
        await service.listTypes(T1, MODEL_A5);
      }
      expect(acquire).not.toHaveBeenCalled();
    });

    it('iada/select agota el cupo: la operación 31 da 429 FLUIDS_RATE_LIMITED', async () => {
      mockIada();
      const { service } = build();
      await service.listMakes(T1); // 1
      await service.listModels(T1, MAKE_ID); // 2
      await service.listTypes(T1, MODEL_A5); // 3
      for (let i = 0; i < 27; i++)
        expect((await service.selectType(T1, U1, PLATE, TYPE_NEW)).status).toBe(
          'OK',
        );
      await expect(
        service.selectType(T1, U1, PLATE, TYPE_NEW),
      ).rejects.toMatchObject({
        status: 429,
        response: { code: 'FLUIDS_RATE_LIMITED' },
      });
    });

    it('una operación manual con varias llamadas de red (marcas+modelos) gasta 1, no 2', async () => {
      mockIada();
      const { service, limiter } = build();
      const acquire = jest.spyOn(limiter, 'acquire');
      // modelos en frío: pide marcas y modelos dentro de la misma operación
      await service.listModels(T1, MAKE_ID);
      expect(acquire).toHaveBeenCalledTimes(1);
    });

    it('un 429 en una lista no se disfraza de UNAVAILABLE', async () => {
      mockIada();
      const { service, limiter } = build();
      for (let i = 0; i < 30; i++) limiter.acquire(T1);
      await expect(service.listMakes(T1)).rejects.toMatchObject({
        status: 429,
      });
    });
  });
});
