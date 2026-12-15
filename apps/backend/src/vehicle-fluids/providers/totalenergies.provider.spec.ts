import { FluidsSourceError } from '../lib/fluid-profile.types';
import { fakeJwt, fixture, jsonResponse } from '../testing/helpers';
import {
  TotalEnergiesFluidsProvider,
  totalKind,
} from './totalenergies.provider';

const BASE = 'https://total.test';
const SITE = 'https://total.test/SITE';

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

const header = (init: RequestInit | undefined, name: string) =>
  (init?.headers as Record<string, string>)[name];

describe('TotalEnergiesFluidsProvider', () => {
  let now: number;
  let provider: TotalEnergiesFluidsProvider;
  const nowSeconds = () => Math.floor(now / 1000);

  beforeEach(() => {
    process.env.FLUIDS_TOTAL_BASE_URL = BASE;
    process.env.FLUIDS_TOTAL_SITE_URL = SITE;
    process.env.FLUIDS_TOTAL_CONFIGURATION = '356';
    process.env.FLUIDS_USER_AGENT = '';
    now = 1_800_000_000_000;
    provider = new TotalEnergiesFluidsProvider(() => now);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    for (const k of [
      'FLUIDS_TOTAL_BASE_URL',
      'FLUIDS_TOTAL_SITE_URL',
      'FLUIDS_TOTAL_CONFIGURATION',
      'FLUIDS_USER_AGENT',
    ])
      delete process.env[k];
  });

  const login = (exp?: number | null) => () =>
    jsonResponse({
      access_token: fakeJwt(
        exp === null ? undefined : (exp ?? nowSeconds() + 3600),
      ),
    });

  describe('configuración', () => {
    it.each([
      'FLUIDS_TOTAL_BASE_URL',
      'FLUIDS_TOTAL_SITE_URL',
      'FLUIDS_TOTAL_CONFIGURATION',
    ])('sin %s no está configurado y no llama a la red', async (name) => {
      delete process.env[name];
      const spy = jest.spyOn(global, 'fetch');
      expect(provider.isConfigured()).toBe(false);
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'NOT_CONFIGURED',
      });
      await expect(provider.getProfile('x')).rejects.toMatchObject({
        kind: 'NOT_CONFIGURED',
      });
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('variantes (vrm)', () => {
    it('1234BCD: engineCode AFF y 55 kW; solo viaja la matrícula', async () => {
      const spy = mockFetch({
        'auth/login': login(),
        'global/vrm': () =>
          jsonResponse(fixture('totalenergies-vrm-1234BCD.json')),
      });
      const variants = await provider.searchByPlate('1234BCD');
      expect(variants).toHaveLength(1);
      expect(variants[0]).toMatchObject({
        sourceVehicleId: 'FawEcAxbo',
        make: 'AUDI',
        model: 'A4',
        type: 'A4 B5 (8D2) 1.9 TDI 55kW (AFF)',
        engineCode: 'AFF',
        kw: 55,
        yearFrom: 1995,
        yearTo: 2000,
      });
      const [loginUrl, loginInit] = spy.mock.calls[0];
      expect(String(loginUrl)).toBe(
        `${BASE}/api/lubadvisor/auth/login?url=${encodeURIComponent(SITE)}`,
      );
      expect(loginInit?.method).toBe('POST');
      const [vrmUrl, vrmInit] = spy.mock.calls[1];
      expect(String(vrmUrl)).toBe(
        `${BASE}/api/lubadvisor/global/vrm?q=1234BCD`,
      );
      expect(vrmInit?.method).toBe('POST');
      expect(vrmInit?.body).toBe('{}');
      expect(header(vrmInit, 'X-Configuration')).toBe('356');
      expect(header(vrmInit, 'x-api-key')).toMatch(/^Bearer ey/);
      expect(header(vrmInit, 'User-Agent')).toBe('GestionTaller/1.0');
      expect(vrmInit?.redirect).toBe('error');
    });

    it('5502NCV: kw 210 y código DMGA', async () => {
      mockFetch({
        'auth/login': login(),
        'global/vrm': () =>
          jsonResponse(fixture('totalenergies-vrm-5502NCV.json')),
      });
      const [variant] = await provider.searchByPlate('5502NCV');
      expect(variant).toMatchObject({
        kw: 210,
        engineCode: 'DMGA',
        yearFrom: 2020,
      });
      expect(variant.yearTo).toBeUndefined();
    });

    it('sin resultados: 0 variantes', async () => {
      mockFetch({
        'auth/login': login(),
        'global/vrm': () => jsonResponse({ total: 0, results: [] }),
      });
      await expect(provider.searchByPlate('0000BBB')).resolves.toEqual([]);
    });
  });

  describe('detalle (equipment)', () => {
    it('FawEcAxbo: motor, cajas, refrigerante y frenos; descarta los vacíos', async () => {
      const spy = mockFetch({
        'auth/login': login(),
        'global/equipment/': () =>
          jsonResponse(fixture('totalenergies-equipment-FawEcAxbo.json')),
      });
      const components = await provider.getProfile('FawEcAxbo');
      expect(String(spy.mock.calls[1][0])).toBe(
        `${BASE}/api/lubadvisor/global/equipment/FawEcAxbo?search_type=plate`,
      );
      expect(components.map((c) => [c.kind, c.capacityText])).toEqual([
        ['ENGINE_OIL', '3,8 L'],
        ['ENGINE_OIL', '3,8 L'],
        ['MANUAL_GEARBOX', '2,25 L'],
        ['AUTO_GEARBOX', '9,0 L'],
        ['COOLANT', '7,0 L'],
        ['BRAKE', '1,0 L'],
      ]);
      const [llx, fixedInterval, manual, auto, coolant, brake] = components;
      expect(llx.capacityL).toBe(3.8);
      expect(llx.notes).toEqual([
        'Régimen: Mantenimiento de larga duración',
        'Régimen: Longlife Service:Flexible interval',
      ]);
      expect(llx.products.map((p) => p.name)).toEqual([
        'ELF EVOLUTION FULL-TECH LLX 0W-30',
        'ELF EVOLUTION FULL-TECH LLX 5W-30',
        'ELF SPORTI 9 LONG LIFE 5W-30',
      ]);
      // `uid` como id, `packshot` como imagen y el orden de la fuente decide el rol (T-0081).
      expect(llx.products.map((p) => [p.productId, p.role])).toEqual([
        ['5282dfa97a068e4f54cc6020f8db8686', 'RECOMMENDED'],
        ['ec856d3c0325ab5d32618a91242d61fa', 'ALTERNATIVE'],
        ['1119ddddef3e4010599d361b286e2747', 'ALTERNATIVE'],
      ]);
      expect(llx.products[0].imageUrl).toBe(
        'https://total-cdn-lmdb.afineo.io/PREVIEWS/visuels/HIGH/8000/8374_bjVzZmlCU29nc0o1ZmJSUm9vMWNLbEhUdENKK25QZXpKV0pYUVB4UGs4Yz0=.jpg?1701954508',
      );
      expect(llx.interval).toBeUndefined();
      expect(fixedInterval.notes).toContain('Todas las temperaturas');
      expect(fixedInterval.interval).toBe('15.000 Km / 12 Meses');
      expect(manual.capacityL).toBe(2.25);
      expect(manual.products).toEqual([]);
      expect(auto.products[0].name).toBe('ELF ELFMATIC DVI MV');
      expect(coolant.notes).toEqual([
        'Agua desionizada con 60% anticongelante y ＞-40°C',
      ]);
      expect(coolant.capacityL).toBe(7);
      expect(brake.interval).toBe('24 Meses');
      // Dirección, grasa y aire acondicionado sin datos: descartados.
      expect(
        components.some((c) =>
          ['POWER_STEERING', 'GREASE', 'AC'].includes(c.kind),
        ),
      ).toBe(false);
    });

    it('clasifica por tipo original y nombre', () => {
      expect(totalKind('Engine', 'Motor')).toBe('ENGINE_OIL');
      expect(totalKind('Transmission', 'Transmisión (Manual)')).toBe(
        'MANUAL_GEARBOX',
      );
      expect(totalKind('Transmission', 'Transmisión (automática)')).toBe(
        'AUTO_GEARBOX',
      );
      expect(totalKind('Transmission', 'Diferencial')).toBe('OTHER');
      expect(totalKind('Coolant', 'Refrigerante')).toBe('COOLANT');
      expect(totalKind('Brake and Clutch', 'Sistema de freno')).toBe('BRAKE');
      expect(totalKind('Steering', 'Dirección asistida')).toBe(
        'POWER_STEERING',
      );
      expect(totalKind('Greases', 'Puntos de Engrase')).toBe('GREASE');
      expect(totalKind('Other', 'Aire acondicionado')).toBe('AC');
      expect(totalKind('Other', 'Otra cosa')).toBe('OTHER');
    });

    it('el HTML del proveedor sale como texto plano', async () => {
      mockFetch({
        'auth/login': login(),
        'global/equipment/': () =>
          jsonResponse({
            application_type: [
              {
                name_original: 'Coolant',
                application: [
                  {
                    name: '<b>Refrigerante</b>',
                    display_capacity: '7,0',
                    capacity: 7,
                    note_ref: ['<p>Mezcla&nbsp;50%</p><script>x()</script>'],
                    products: [{ brandName: '<i>ELF</i> Glacelf' }],
                    partConditions: [],
                  },
                ],
              },
            ],
          }),
      });
      const [coolant] = await provider.getProfile('x');
      expect(JSON.stringify(coolant)).not.toMatch(/[<>]|&nbsp;/);
      expect(coolant.label).toBe('Refrigerante');
      expect(coolant.notes).toEqual(['Mezcla 50%']);
      expect(coolant.products[0].name).toBe('ELF Glacelf');
    });
  });

  describe('token anónimo', () => {
    const vrm = () => jsonResponse({ results: [] });

    it('se reutiliza hasta el exp menos 60 s y se renueva al caducar', async () => {
      const spy = mockFetch({
        'auth/login': login(nowSeconds() + 600),
        'global/vrm': vrm,
      });
      const logins = () =>
        spy.mock.calls.filter(([u]) => String(u).includes('auth/login')).length;
      await provider.searchByPlate('1234BCD');
      await provider.searchByPlate('1234BCD');
      expect(logins()).toBe(1);
      now += 539_000; // 61 s antes del exp
      await provider.searchByPlate('1234BCD');
      expect(logins()).toBe(1);
      now += 2_000; // dentro del margen de 60 s
      await provider.searchByPlate('1234BCD');
      expect(logins()).toBe(2);
    });

    it('sin exp dura 10 min', async () => {
      const spy = mockFetch({ 'auth/login': login(null), 'global/vrm': vrm });
      const logins = () =>
        spy.mock.calls.filter(([u]) => String(u).includes('auth/login')).length;
      await provider.searchByPlate('1234BCD');
      now += 9 * 60_000;
      await provider.searchByPlate('1234BCD');
      expect(logins()).toBe(1);
      now += 2 * 60_000;
      await provider.searchByPlate('1234BCD');
      expect(logins()).toBe(2);
    });

    it('un 401 renueva el token y reintenta una sola vez', async () => {
      let vrmCalls = 0;
      let loginCalls = 0;
      mockFetch({
        'auth/login': () => {
          loginCalls += 1;
          return jsonResponse({
            access_token: fakeJwt(nowSeconds() + 3600) + loginCalls,
          });
        },
        'global/vrm': (_u, init) => {
          vrmCalls += 1;
          return header(init, 'x-api-key').endsWith('1')
            ? new Response('no', { status: 401 })
            : jsonResponse(fixture('totalenergies-vrm-1234BCD.json'));
        },
      });
      const variants = await provider.searchByPlate('1234BCD');
      expect(variants).toHaveLength(1);
      expect(loginCalls).toBe(2);
      expect(vrmCalls).toBe(2);
    });

    it('si el segundo intento también da 401, falla sin más reintentos', async () => {
      let vrmCalls = 0;
      mockFetch({
        'auth/login': login(),
        'global/vrm': () => {
          vrmCalls += 1;
          return new Response('no', { status: 401 });
        },
      });
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'AUTH',
        status: 401,
      });
      expect(vrmCalls).toBe(2);
    });

    it('un 403 no renueva el token', async () => {
      const spy = mockFetch({
        'auth/login': login(),
        'global/vrm': () => new Response('waf', { status: 403 }),
      });
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'AUTH',
        status: 403,
      });
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it('varias peticiones a la vez comparten un solo login', async () => {
      const spy = mockFetch({ 'auth/login': login(), 'global/vrm': vrm });
      await Promise.all([
        provider.searchByPlate('1234BCD'),
        provider.searchByPlate('5502NCV'),
      ]);
      expect(
        spy.mock.calls.filter(([u]) => String(u).includes('auth/login')),
      ).toHaveLength(1);
    });

    it('un login sin access_token -> BAD_RESPONSE', async () => {
      mockFetch({ 'auth/login': () => jsonResponse({ nope: 1 }) });
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });
  });

  describe('degradación', () => {
    it.each([
      [403, 'AUTH'],
      [429, 'RATE_LIMIT'],
      [500, 'UNAVAILABLE'],
    ])('estado %i -> %s', async (status, kind) => {
      mockFetch({
        'auth/login': login(),
        'global/vrm': () => new Response('x', { status }),
      });
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind,
        status,
      });
    });

    it.each([
      ['results no es array', { results: 'x' }],
      ['sin objeto', 'x'],
      ['resultado sin id', { results: [{ model: 'A4' }] }],
    ])('forma inesperada en vrm (%s) -> BAD_RESPONSE', async (_n, body) => {
      mockFetch({
        'auth/login': login(),
        'global/vrm': () => jsonResponse(body),
      });
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it('forma inesperada en equipment -> BAD_RESPONSE', async () => {
      mockFetch({
        'auth/login': login(),
        'global/equipment/': () => jsonResponse({ application_type: {} }),
      });
      await expect(provider.getProfile('x')).rejects.toBeInstanceOf(
        FluidsSourceError,
      );
    });

    it('red y timeout', async () => {
      mockFetch({
        'auth/login': () => {
          throw new TypeError('fetch failed');
        },
      });
      await expect(provider.searchByPlate('1234BCD')).rejects.toMatchObject({
        kind: 'NETWORK',
      });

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
    });
  });
});
