import { FluidsSourceError } from '../lib/fluid-profile.types';
import { castrolKind, CastrolFluidsProvider } from './castrol.provider';
import { fixture, jsonResponse } from '../testing/helpers';

const BASE = 'https://castrol.test/api/v1';

type Handler = (
  url: string,
  init?: RequestInit,
) => Response | Promise<Response>;

function mockFetch(routes: Record<string, Handler>) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`ruta sin simular: ${url}`);
    return routes[key](url, init);
  });
}

const okSettings = () =>
  jsonResponse(fixture('castrol-country-settings-ESP.json'));

describe('CastrolFluidsProvider', () => {
  let now: number;
  let provider: CastrolFluidsProvider;

  beforeEach(() => {
    process.env.FLUIDS_CASTROL_BASE_URL = BASE;
    process.env.FLUIDS_USER_AGENT = '';
    now = 1_000_000;
    provider = new CastrolFluidsProvider(() => now);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.FLUIDS_CASTROL_BASE_URL;
    delete process.env.FLUIDS_USER_AGENT;
  });

  describe('configuración', () => {
    it('sin URL no está configurado y no llama a la red', async () => {
      delete process.env.FLUIDS_CASTROL_BASE_URL;
      const spy = jest.spyOn(global, 'fetch');
      expect(provider.isConfigured()).toBe(false);
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'NOT_CONFIGURED',
      });
      expect(spy).not.toHaveBeenCalled();
    });

    it('envía cabeceras de país e idioma y un User-Agent genérico', async () => {
      const spy = mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => jsonResponse([]),
      });
      await provider.searchByPlate('1234BCD');
      const init = spy.mock.calls[1][1] as RequestInit;
      const headers = init.headers as Record<string, string>;
      expect(headers.countryCode).toBe('ESP');
      expect(headers.languageCode).toBe('SPA');
      expect(headers['User-Agent']).toBe('GestionTaller/1.0');
      expect(init.redirect).toBe('error');
    });

    it('usa FLUIDS_USER_AGENT si está definido', async () => {
      process.env.FLUIDS_USER_AGENT = 'MiTaller/2';
      const spy = mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => jsonResponse([]),
      });
      await provider.searchByPlate('1234BCD');
      const headers = (spy.mock.calls[0][1] as RequestInit).headers as Record<
        string,
        string
      >;
      expect(headers['User-Agent']).toBe('MiTaller/2');
    });

    it('solo envía la matrícula en la URL', async () => {
      const spy = mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => jsonResponse([]),
      });
      await provider.searchByPlate('1234BCD');
      expect(String(spy.mock.calls[1][0])).toBe(
        `${BASE}/usaLicensePlateSearch?text=1234BCD&stateCode=SA`,
      );
      expect(spy.mock.calls[1][1]?.body).toBeUndefined();
    });
  });

  describe('variantes', () => {
    it('1234BCD da 4 variantes con su kw', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () =>
          jsonResponse(fixture('castrol-plate-1234BCD.json')),
      });
      const variants = await provider.searchByPlate('1234BCD');
      expect(variants).toHaveLength(4);
      expect(variants.map((v) => v.kw)).toEqual([81, 55, 81, 66]);
      expect(variants[0]).toMatchObject({
        sourceVehicleId: '7034',
        make: 'Audi (EU)',
        model: 'A4, S4, RS 4',
        type: 'A4 1.9 TDI (81 kW)',
        yearFrom: 1996,
        yearTo: 2000,
      });
      expect(variants[0].label).toContain('A4 1.9 TDI (81 kW)');
    });

    it('5502NCV da 1 variante con 210 kW', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () =>
          jsonResponse(fixture('castrol-plate-5502NCV.json')),
      });
      const variants = await provider.searchByPlate('5502NCV');
      expect(variants).toHaveLength(1);
      expect(variants[0]).toMatchObject({ sourceVehicleId: '144886', kw: 210 });
    });

    it('un array vacío da 0 variantes', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => jsonResponse([]),
      });
      await expect(provider.searchByPlate('0000BBB')).resolves.toEqual([]);
    });
  });

  describe('recomendación', () => {
    it('66212: motor, caja manual, frenos y refrigerante', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        recommendations: () =>
          jsonResponse(fixture('castrol-recommendations-66212.json')),
      });
      const components = await provider.getProfile('66212');
      expect(components.map((c) => c.kind)).toEqual([
        'ENGINE_OIL',
        'MANUAL_GEARBOX',
        'BRAKE',
        'COOLANT',
      ]);
      const [engine, gearbox, brake, coolant] = components;
      expect(engine.capacityText).toBe('3,6-3,9 L');
      expect(engine.capacityL).toBe(3.9);
      expect(engine.interval).toBe('Cambiar cada 30000 km/ 24 meses');
      expect(engine.notes).toEqual(['Código: CBZB']);
      // Recomendado primero, con su id y la primera imagen de `packartUrl` (T-0081).
      expect(engine.products[0]).toEqual({
        name: 'Castrol EDGE 5W-30 LL',
        productId: '468567',
        role: 'RECOMMENDED',
        imageUrl:
          'https://castrol.com/content/dam/castrol/country-sites-new/en_gb/united-kingdom/home/car-engine-oils/edge_5w30_ll.jpg?variant=1',
      });
      expect(engine.products).toHaveLength(6); // recomendado + 5 alternativos (MAX_ALTERNATES)
      expect(engine.products.slice(1).map((p) => p.role)).toEqual(
        Array(5).fill('ALTERNATIVE'),
      );
      expect(engine.products[1]).toMatchObject({
        name: 'Castrol EDGE 0W-30 LL',
        productId: '470183',
        imageUrl:
          'https://www.castrol.com/content/dam/castrol/country-sites-new/en_gb/united-kingdom/home/oil-finder-images/oil-finder/edge_0w-30ll.jpg?variant=1',
      });
      expect(engine.products[2].name).toBe('Castrol GTX 5W-30 C3');
      expect(engine.products.every((p) => p.note === undefined)).toBe(true);
      expect(gearbox.capacityText).toBe('2,2 L');
      expect(gearbox.capacityL).toBe(2.2);
      expect(brake.products[0].name).toContain('DOT 4');
      expect(brake.capacityText).toBe('');
      expect(brake.interval).toBe('Cambiar cada 24 meses');
      expect(coolant.products[0].name).toContain('Si-OAT');
      expect(coolant.capacityText).toBe('');
      expect(coolant.capacityL).toBeUndefined();
    });

    it('144886: automática con dos volúmenes y componentes sin producto', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        recommendations: () =>
          jsonResponse(fixture('castrol-recommendations-144886.json')),
      });
      const components = await provider.getProfile('144886');
      const auto = components.find((c) => c.kind === 'AUTO_GEARBOX');
      expect(auto?.capacityText).toBe(
        '8,6-9 L (Llenado en seco); 3,6-4 L (Llenado tras el mantenimiento)',
      );
      // Con dos volúmenes no hay un único límite superior.
      expect(auto?.capacityL).toBeUndefined();
      expect(auto?.notes).toEqual(['Código: 0D5 8/1']);
      // Diferencial con capacidad y sin producto: se conserva.
      const diff = components.find(
        (c) =>
          c.label === 'Diferencial, atrás' && c.capacityText === '0,85-0,95 L',
      );
      expect(diff).toBeDefined();
      expect(diff?.products).toEqual([]);
      // Refrigeración sin capacidad, sin producto y sin notas: se descarta.
      expect(components.some((c) => c.kind === 'COOLANT')).toBe(false);
      expect(components.some((c) => c.kind === 'ENGINE_OIL')).toBe(true);
    });

    it('clasifica los componentes por nombre', () => {
      expect(castrolKind('Motor')).toBe('ENGINE_OIL');
      expect(castrolKind("Transmisión 'transaxle', manual")).toBe(
        'MANUAL_GEARBOX',
      );
      expect(castrolKind('Transmisión, automática')).toBe('AUTO_GEARBOX');
      expect(castrolKind('Sistema de refrigeración')).toBe('COOLANT');
      expect(castrolKind('Sistema hidráulico frenos y embrague')).toBe('BRAKE');
      expect(castrolKind('Dirección asistida')).toBe('POWER_STEERING');
      expect(castrolKind('Aire acondicionado')).toBe('AC');
      expect(castrolKind('Puntos de engrase')).toBe('GREASE');
      expect(castrolKind('Diferencial, del cambio automático')).toBe('OTHER');
      expect(castrolKind('Caja de transferencia, de automático')).toBe('OTHER');
      expect(castrolKind('Cosa rara')).toBe('OTHER');
    });

    it('el HTML del proveedor sale como texto plano', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        recommendations: () =>
          jsonResponse({
            components: [
              {
                name: '<b>Motor</b>',
                code: '<i>X1</i>&nbsp;',
                vehicleComponentVolumes: [
                  { value: '4', unit: 'litro', condition: '<u>seco</u>' },
                ],
                recommendedProduct: {
                  name: 'Aceite&nbsp;<script>x()</script>5W-30',
                  serviceIntervals: [],
                },
                alternateProducts: [],
              },
            ],
          }),
      });
      const [engine] = await provider.getProfile('1');
      expect(JSON.stringify(engine)).not.toMatch(/[<>]|&nbsp;/);
      expect(engine.label).toBe('Motor');
      expect(engine.capacityText).toBe('4 L (seco)');
      expect(engine.products[0].name).toBe('Aceite 5W-30');
      expect(engine.notes).toEqual(['Código: X1']);
    });
  });

  describe('degradación', () => {
    const search = () => provider.searchByPlate('1234BCD');

    it('captchaEnabled:true degrada sin más llamadas (y lo cachea 1 h)', async () => {
      const settings = fixture<Record<string, unknown>>(
        'castrol-country-settings-ESP.json',
      );
      const spy = mockFetch({
        currentCountrySetting: () =>
          jsonResponse({ ...settings, captchaEnabled: true }),
      });
      await expect(search()).rejects.toMatchObject({ kind: 'CAPTCHA' });
      await expect(provider.getProfile('1')).rejects.toMatchObject({
        kind: 'CAPTCHA',
      });
      expect(spy).toHaveBeenCalledTimes(1);
      now += 61 * 60 * 1000;
      await expect(search()).rejects.toMatchObject({ kind: 'CAPTCHA' });
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it('licensePlateSearchEnabled:false degrada sin buscar', async () => {
      const settings = fixture<Record<string, unknown>>(
        'castrol-country-settings-ESP.json',
      );
      const spy = mockFetch({
        currentCountrySetting: () =>
          jsonResponse({ ...settings, licensePlateSearchEnabled: false }),
      });
      await expect(search()).rejects.toMatchObject({ kind: 'UNAVAILABLE' });
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('cachea la configuración 1 h', async () => {
      const spy = mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => jsonResponse([]),
      });
      await search();
      await search();
      expect(spy).toHaveBeenCalledTimes(3); // 1 configuración + 2 búsquedas
      now += 60 * 60 * 1000;
      await search();
      expect(spy).toHaveBeenCalledTimes(5);
    });

    it.each([
      [401, 'AUTH'],
      [403, 'AUTH'],
      [429, 'RATE_LIMIT'],
      [500, 'UNAVAILABLE'],
      [503, 'UNAVAILABLE'],
    ])('estado %i -> %s', async (status, kind) => {
      mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => new Response('no', { status }),
      });
      await expect(search()).rejects.toMatchObject({ kind, status });
    });

    it('un fallo al leer la configuración también degrada', async () => {
      mockFetch({
        currentCountrySetting: () => new Response('x', { status: 500 }),
      });
      await expect(search()).rejects.toMatchObject({
        kind: 'UNAVAILABLE',
        status: 500,
      });
    });

    it.each([
      ['no es un array', { results: [] }],
      ['elemento sin id', [{ make: 'Audi', type: 'A4' }]],
      ['elemento no objeto', ['x']],
    ])(
      'forma inesperada en la búsqueda (%s) -> BAD_RESPONSE',
      async (_n, body) => {
        mockFetch({
          currentCountrySetting: okSettings,
          usaLicensePlateSearch: () => jsonResponse(body),
        });
        await expect(search()).rejects.toMatchObject({ kind: 'BAD_RESPONSE' });
      },
    );

    it('forma inesperada en la recomendación -> BAD_RESPONSE', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        recommendations: () => jsonResponse({ components: 'no' }),
      });
      await expect(provider.getProfile('1')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it('un cuerpo que no es JSON -> BAD_RESPONSE', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () =>
          new Response('<html>captcha</html>', { status: 200 }),
      });
      await expect(search()).rejects.toMatchObject({ kind: 'BAD_RESPONSE' });
    });

    it('timeout y red', async () => {
      mockFetch({
        currentCountrySetting: okSettings,
        usaLicensePlateSearch: () => {
          throw new TypeError('fetch failed');
        },
      });
      const err = await search().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(FluidsSourceError);
      expect((err as FluidsSourceError).kind).toBe('NETWORK');

      jest.restoreAllMocks();
      jest.spyOn(global, 'fetch').mockImplementation(
        (_u, init) =>
          new Promise((_res, rej) => {
            init?.signal?.addEventListener('abort', () => {
              const e = new Error('abort');
              e.name = 'AbortError';
              rej(e);
            });
          }),
      );
      jest.useFakeTimers();
      const pending = provider
        .searchByPlate('1234BCD')
        .catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(8000);
      expect(((await pending) as FluidsSourceError).kind).toBe('TIMEOUT');
      jest.useRealTimers();
    });
  });
});
