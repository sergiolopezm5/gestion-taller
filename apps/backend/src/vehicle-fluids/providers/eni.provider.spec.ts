import { Logger } from '@nestjs/common';
import { FluidComponent } from '../lib/fluid-profile.types';
import { fakeJwt, fixture, jsonResponse } from '../testing/helpers';
import {
  ENI_COOLDOWN_MS,
  ENI_TOKEN_MARGIN_MS,
  EniFluidsProvider,
} from './eni.provider';

const API = 'https://eni.test/api';
const CUSTOMER = 'cliente-eni';
const KEY = 'clave-secreta-de-prueba-0123456789';
const NOW = 1_800_000_000_000;
type Json = Record<string, any>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('EniFluidsProvider', () => {
  let provider: EniFluidsProvider;
  let fetchSpy: jest.SpyInstance;
  let now: number;
  let tokenCalls: number;
  let dataCalls: number;
  let tokenExp: number | undefined;

  const tokenResponse = () =>
    new Response(fakeJwt(tokenExp), {
      status: 200,
      headers: { 'content-type': 'text/plain' },
    });

  /** `data` responde con el cuerpo dado (o una función por llamada); el token, con un JWT. */
  const serve = (data: unknown | ((n: number) => Response)) =>
    fetchSpy.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/authentication/token')) {
        tokenCalls++;
        return tokenResponse();
      }
      dataCalls++;
      return typeof data === 'function'
        ? (data as (n: number) => Response)(dataCalls)
        : jsonResponse(data);
    });

  const type = (components: unknown[]) => ({
    data: { type: { id: 1, components } },
  });
  const profileOf = (body: unknown, id = '144886') => {
    serve(body);
    return provider.getProfile(id);
  };
  const sample = (id: string) => clone(fixture<Json>(`eni-type-${id}.json`));
  const component = (over: Json = {}) => ({
    appOrder: 1,
    componentName: 'Motor',
    componentCode: 'ABC',
    capacities: [{ appOrder: 1, condition: '', text: 'litro', value: '4,5' }],
    uses: [
      {
        appOrder: 1,
        intervals: [],
        recommendations: [],
      },
    ],
    ...over,
  });
  const rec = (n: number, over: Json = {}) => ({
    productName: `Eni producto ${n} - (${1000 + n})`,
    productImage: `https://cdn.test/${n}.png`,
    productUrl: `https://oilproducts.eni.com/media/pdf/download/e-${1000 + n}_ESN.pdf`,
    temperatureName: 'todo clima',
    productAppOrder: n,
    productIsHighMileage: false,
    ...over,
  });
  const motor = (profile: FluidComponent[]) =>
    profile.find((c) => c.kind === 'ENGINE_OIL')!;

  beforeEach(() => {
    process.env.FLUIDS_ENI_API_URL = `${API}/`;
    process.env.FLUIDS_ENI_CUSTOMER = CUSTOMER;
    process.env.FLUIDS_ENI_SUBSCRIPTION_KEY = KEY;
    process.env.FLUIDS_USER_AGENT = '';
    now = NOW;
    tokenCalls = 0;
    dataCalls = 0;
    tokenExp = Math.floor(NOW / 1000) + 24 * 3600;
    provider = new EniFluidsProvider(() => now);
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    for (const k of [
      'FLUIDS_ENI_API_URL',
      'FLUIDS_ENI_CUSTOMER',
      'FLUIDS_ENI_SUBSCRIPTION_KEY',
      'FLUIDS_USER_AGENT',
    ])
      delete process.env[k];
  });

  describe('configuración', () => {
    it.each([
      'FLUIDS_ENI_API_URL',
      'FLUIDS_ENI_CUSTOMER',
      'FLUIDS_ENI_SUBSCRIPTION_KEY',
    ])('sin %s (o vacía) no está configurado y no llama', async (name) => {
      for (const value of [undefined, '', '   ']) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
        expect(provider.isConfigured()).toBe(false);
        await expect(provider.getProfile('144886')).rejects.toMatchObject({
          kind: 'NOT_CONFIGURED',
        });
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('una clave con espacios o caracteres de control no se acepta', () => {
      process.env.FLUIDS_ENI_SUBSCRIPTION_KEY = 'una clave';
      expect(provider.isConfigured()).toBe(false);
    });

    it('con las tres variables está configurado', () => {
      expect(provider.isConfigured()).toBe(true);
    });

    it('searchByPlate lanza sin tocar la red', async () => {
      await expect(provider.searchByPlate()).rejects.toMatchObject({
        kind: 'UNAVAILABLE',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('token', () => {
    it('GET del token con las cabeceras de cliente y suscripción, y POST /data con Bearer', async () => {
      await profileOf(sample('144886'));
      const [tokenUrl, tokenInit] = fetchSpy.mock.calls[0] as [
        string,
        RequestInit,
      ];
      expect(tokenUrl).toBe(`${API}/auth/authentication/token`);
      expect(tokenInit.method).toBe('GET');
      expect(tokenInit.headers).toMatchObject({
        'x-oly-customer': CUSTOMER,
        'x-oly-subscription': KEY,
      });
      const [dataUrl, dataInit] = fetchSpy.mock.calls[1] as [
        string,
        RequestInit,
      ];
      expect(dataUrl).toBe(`${API}/data`);
      expect(dataInit.method).toBe('POST');
      expect(dataInit.headers).toMatchObject({
        Authorization: `Bearer ${fakeJwt(tokenExp)}`,
        'x-oly-dataset': 'default',
        'x-oly-customer': CUSTOMER,
        'x-oly-subscription': KEY,
        'Content-Type': 'application/json',
      });
    });

    it('el cuerpo es la consulta mínima getType con id entero y language es', async () => {
      await profileOf(sample('144886'), '144886');
      const init = fetchSpy.mock.calls[1][1] as RequestInit;
      const body = JSON.parse(init.body as string) as Json;
      expect(body.operationName).toBe('getType');
      expect(body.variables).toEqual({ id: 144886, language: 'es' });
      expect(typeof body.variables.id).toBe('number');
      expect(body.query).not.toContain('@include');
      expect(body.query).not.toContain('consumable');
    });

    it('se reutiliza mientras no caduque y se renueva 5 min antes del exp', async () => {
      serve(sample('144886'));
      await provider.getProfile('144886');
      await provider.getProfile('144886');
      expect(tokenCalls).toBe(1);
      now = tokenExp! * 1000 - ENI_TOKEN_MARGIN_MS - 1;
      await provider.getProfile('144886');
      expect(tokenCalls).toBe(1);
      now = tokenExp! * 1000 - ENI_TOKEN_MARGIN_MS + 1;
      tokenExp = Math.floor(now / 1000) + 24 * 3600;
      await provider.getProfile('144886');
      expect(tokenCalls).toBe(2);
    });

    it('sin exp vale 24 h menos el margen', async () => {
      tokenExp = undefined;
      serve(sample('144886'));
      await provider.getProfile('144886');
      now = NOW + 24 * 3600 * 1000 - ENI_TOKEN_MARGIN_MS - 1;
      await provider.getProfile('144886');
      expect(tokenCalls).toBe(1);
      now += 2;
      await provider.getProfile('144886');
      expect(tokenCalls).toBe(2);
    });

    it('peticiones simultáneas comparten una sola renovación', async () => {
      serve(sample('144886'));
      await Promise.all([
        provider.getProfile('144886'),
        provider.getProfile('7034'),
        provider.getProfile('144886'),
      ]);
      expect(tokenCalls).toBe(1);
      expect(dataCalls).toBe(3);
    });

    it('un 401 en /data renueva el token y reintenta una sola vez', async () => {
      serve((n) =>
        n === 1
          ? new Response('', { status: 401 })
          : jsonResponse(sample('144886')),
      );
      const profile = await provider.getProfile('144886');
      expect(profile.length).toBeGreaterThan(0);
      expect(tokenCalls).toBe(2);
      expect(dataCalls).toBe(2);
    });

    it('dos 401 seguidos: falla sin más reintentos', async () => {
      serve(() => new Response('', { status: 401 }));
      await expect(provider.getProfile('144886')).rejects.toMatchObject({
        kind: 'AUTH',
        status: 401,
      });
      expect(dataCalls).toBe(2);
      expect(tokenCalls).toBe(2);
    });

    it.each([
      ['no es un JWT', 'esto no es un token'],
      ['demasiado largo', `a.${'b'.repeat(5000)}.c`],
      ['vacío', ''],
    ])(
      'un token que %s es BAD_RESPONSE y no se llama a /data',
      async (_n, body) => {
        fetchSpy.mockImplementation(async () => new Response(body));
        await expect(provider.getProfile('144886')).rejects.toMatchObject({
          kind: 'BAD_RESPONSE',
        });
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      },
    );
  });

  describe('enfriamiento (403 y 429)', () => {
    it.each([403, 429])(
      '%i en /data: 6 h sin llamar (plateSearchBlocked y profileBlocked)',
      async (status) => {
        serve(() => new Response('', { status }));
        await expect(provider.getProfile('144886')).rejects.toMatchObject({
          status,
        });
        expect(provider.plateSearchBlocked()).toBe(true);
        expect(provider.profileBlocked()).toBe(true);
        fetchSpy.mockClear();
        await expect(provider.getProfile('144886')).rejects.toMatchObject({
          kind: 'UNAVAILABLE',
        });
        expect(fetchSpy).not.toHaveBeenCalled();
        now += ENI_COOLDOWN_MS - 1;
        expect(provider.profileBlocked()).toBe(true);
        now += 1;
        expect(provider.profileBlocked()).toBe(false);
      },
    );

    it.each([403, 429])(
      '%i al pedir el token también enfría',
      async (status) => {
        fetchSpy.mockImplementation(async () => new Response('', { status }));
        await expect(provider.getProfile('144886')).rejects.toMatchObject({
          status,
        });
        expect(provider.profileBlocked()).toBe(true);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      },
    );

    it.each([401, 403, 429])(
      '%i al pedir el token: enfría y no se vuelve a llamar',
      async (status) => {
        fetchSpy.mockImplementation(async () => new Response('', { status }));
        await expect(provider.getProfile('144886')).rejects.toBeDefined();
        expect(provider.profileBlocked()).toBe(true);
        expect(provider.plateSearchBlocked()).toBe(true);
        fetchSpy.mockClear();
        await expect(provider.getProfile('144886')).rejects.toMatchObject({
          kind: 'UNAVAILABLE',
        });
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it('un token que llega ya caducado es BAD_RESPONSE y no se guarda', async () => {
      tokenExp = Math.floor(NOW / 1000) + 60;
      serve(sample('144886'));
      await expect(provider.getProfile('144886')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
      expect(dataCalls).toBe(0);
    });

    it.each([
      'http://eni.test/api',
      'ftp://eni.test',
      'https://user:pw@eni.test/api',
      'https://eni.test/api?x=1',
      'https://eni.test/api#a',
      'https://eni.test/api?',
      'eni.test/api',
      'https://',
    ])('la URL %s deja Eni sin configurar', (url) => {
      process.env.FLUIDS_ENI_API_URL = url;
      expect(provider.isConfigured()).toBe(false);
    });

    it('un 500 no enfría', async () => {
      serve(() => new Response('', { status: 500 }));
      await expect(provider.getProfile('144886')).rejects.toMatchObject({
        kind: 'UNAVAILABLE',
      });
      expect(provider.profileBlocked()).toBe(false);
    });
  });

  describe('respuestas inesperadas', () => {
    it.each([
      ['con errors', { errors: [{ message: 'x' }], data: null }],
      ['con errors y type', { errors: [{ message: 'x' }], data: { type: {} } }],
      ['sin data', {}],
      ['type null', { data: { type: null } }],
      ['sin components', { data: { type: { id: 1 } } }],
      ['components no es lista', { data: { type: { components: {} } } }],
      ['un array', []],
    ])('%s: BAD_RESPONSE', async (_n, body) => {
      await expect(profileOf(body)).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it('un cuerpo que no es JSON: BAD_RESPONSE', async () => {
      fetchSpy.mockImplementation(async (url: string) =>
        url.endsWith('/token') ? tokenResponse() : new Response('<html>'),
      );
      await expect(provider.getProfile('144886')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it.each(['abc', '../1', '1; drop', '', '99999999999', '2147483648', '1.5'])(
      'el id %p no llega a la consulta',
      async (id) => {
        serve(sample('144886'));
        await expect(provider.getProfile(id)).rejects.toMatchObject({
          kind: 'BAD_RESPONSE',
        });
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it('el máximo entero de 32 bits se admite', async () => {
      await expect(profileOf(type([]), '2147483647')).resolves.toEqual([]);
    });
  });

  describe('normalización con las muestras reales', () => {
    it('144886: los componentes sin nada que enseñar se descartan y el resto se lee', async () => {
      const profile = await profileOf(sample('144886'));
      expect(profile.length).toBeGreaterThan(0);
      for (const c of profile) {
        expect(c.capacityText || c.interval || c.products.length).toBeTruthy();
      }
      expect(JSON.stringify(profile)).not.toContain('Consulte el manual');
    });

    it('7034: motor con capacidad, intervalo, producto recomendado y 5 alternativas', async () => {
      const profile = await profileOf(sample('7034'), '7034');
      const oil = motor(profile);
      expect(oil.label).toContain('Motor');
      expect(oil.capacityText).toBe('3,8 L');
      expect(oil.capacityL).toBe(3.8);
      expect(oil.interval).toBe('Cambiar cada 15000 km/ 12 meses');
      expect(oil.notes).toContain('Código: AFN, AVG');
      expect(oil.products).toHaveLength(6);
      expect(oil.products[0]).toMatchObject({
        role: 'RECOMMENDED',
        name: 'Eni i-Sint 5W-30',
        productId: '1016',
      });
      expect(oil.products.slice(1).every((p) => p.role === 'ALTERNATIVE')).toBe(
        true,
      );
      expect(oil.products[0].imageUrl).toMatch(
        /^https:\/\/cdn-oly-moa-customer-prod/,
      );
    });

    it('7034: «Consulte el manual» sin código ni imagen no es producto y su componente sin datos se descarta', async () => {
      const profile = await profileOf(sample('7034'), '7034');
      expect(profile.find((c) => c.label.startsWith('Servodirección'))).toBe(
        undefined,
      );
      const brakes = profile.find((c) =>
        c.label.startsWith('Sistema hidráulico'),
      )!;
      expect(brakes.capacityText).toBe('');
      expect(brakes.interval).toBe('Cambiar cada 24 meses');
      expect(brakes.products.map((p) => p.name)).toEqual([
        'Eni Brake Fluid DOT 4',
      ]);
    });

    it('7034: nombres sin sufijo; el código sale de la ficha o del nombre «(16770)»', async () => {
      const profile = await profileOf(sample('7034'), '7034');
      const atf = profile.find((c) =>
        c.label.startsWith('Transmisión, automática'),
      )!;
      expect(atf.products.map((p) => [p.name, p.productId])).toEqual([
        ['Eni Rotra ATF II E', '1267'],
        ['Eni Rotra ATF Multi', '1310'],
        ['Eni Rotra ATF MBX', '16770'],
      ]);
      expect(JSON.stringify(profile)).not.toMatch(/\(\d+\)/);
    });

    it('7034: el producto sin imagen (null o vacía) no lleva imageUrl y el de nombre con espacios se codifica', async () => {
      const profile = await profileOf(sample('7034'), '7034');
      const atf = profile.find((c) =>
        c.label.startsWith('Transmisión, automática'),
      )!;
      expect(atf.products[0].imageUrl).toBeUndefined();
      expect(atf.products[2].imageUrl).toMatch(
        /eni%20rotra%20atf%20mbx1\.png$/,
      );
    });

    it('7034: la temperatura distinta de «todo clima» va como nota', async () => {
      const profile = await profileOf(sample('7034'), '7034');
      const notes = motor(profile)
        .products.map((p) => p.note)
        .filter(Boolean);
      // Seis de «todo clima» (sin nota) van antes; entre los de otra temperatura, el de menor orden.
      expect(notes).toEqual(['Inferior a 15°C']);
    });
  });

  describe('productos', () => {
    const withRecs = (recs: unknown[], extra: Json = {}) =>
      type([
        component({
          uses: [{ appOrder: 1, intervals: [], recommendations: recs }],
          ...extra,
        }),
      ]);

    it('primero «todo clima», después por productAppOrder', async () => {
      const [m] = await profileOf(
        withRecs([
          rec(1, { temperatureName: 'Inferior a 15°C', productAppOrder: 1 }),
          rec(3, { productAppOrder: 30 }),
          rec(2, { productAppOrder: 20 }),
          rec(4, { temperatureName: 'Superior a -15°C', productAppOrder: 2 }),
        ]),
      );
      expect(m.products.map((p) => p.name)).toEqual([
        'Eni producto 2',
        'Eni producto 3',
        'Eni producto 1',
        'Eni producto 4',
      ]);
      expect(m.products.find((p) => p.name.endsWith('1'))?.note).toBe(
        'Inferior a 15°C',
      );
      expect(m.products[0].note).toBeUndefined();
    });

    it('sin los de alto kilometraje si hay otros; con solo esos, se dejan', async () => {
      const [a] = await profileOf(
        withRecs([
          rec(1, { productIsHighMileage: true, productAppOrder: 1 }),
          rec(2, { productAppOrder: 2 }),
        ]),
      );
      expect(a.products.map((p) => p.name)).toEqual(['Eni producto 2']);
      const [b] = await profileOf(
        withRecs([rec(1, { productIsHighMileage: true })]),
      );
      expect(b.products.map((p) => p.name)).toEqual(['Eni producto 1']);
    });

    it('un recomendado y 5 alternativas como mucho', async () => {
      const [m] = await profileOf(
        withRecs(Array.from({ length: 12 }, (_, i) => rec(i + 1))),
      );
      expect(m.products).toHaveLength(6);
      expect(m.products[0].role).toBe('RECOMMENDED');
    });

    it('un código repetido no duplica el producto', async () => {
      const [m] = await profileOf(
        withRecs([rec(1), rec(1, { productAppOrder: 9 })]),
      );
      expect(m.products).toHaveLength(1);
    });

    it.each([
      [
        'sin código',
        { productName: 'Eni algo', productUrl: '', productImage: null },
      ],
      [
        'código no numérico en la ficha',
        { productName: 'Eni algo', productUrl: 'https://x.test/e-abc_ESN.pdf' },
      ],
      ['nombre vacío', { productName: '   - (1)' }],
    ])('%s: no es un producto', async (_n, over) => {
      const result = await profileOf(withRecs([rec(1, over)]));
      expect(result[0]?.products ?? []).toEqual([]);
    });

    it('la imagen que no es https no se guarda', async () => {
      const [m] = await profileOf(
        withRecs([
          rec(1, { productImage: 'http://cdn.test/a.png' }),
          rec(2, { productImage: 'javascript:alert(1)' }),
          rec(3, { productImage: 'https://u:p@cdn.test/a.png' }),
        ]),
      );
      expect(m.products.map((p) => p.imageUrl)).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
    });

    it('el HTML de los textos se limpia', async () => {
      const [m] = await profileOf(
        withRecs(
          [
            rec(1, {
              productName: '<b>Eni</b><script>x()</script> top - (1001)',
            }),
          ],
          {
            componentName: '<i>Motor</i>',
          },
        ),
      );
      expect(m.label).toBe('Motor');
      expect(JSON.stringify(m)).not.toMatch(/[<>]/);
    });
  });

  describe('capacidad, uso e intervalo', () => {
    it('capacidades con condición, unidas con «; » y sin capacityL si hay más de una', async () => {
      const [m] = await profileOf(
        type([
          component({
            capacities: [
              {
                appOrder: 2,
                condition: 'Con filtro',
                text: 'litro',
                value: '8,6-9',
              },
              {
                appOrder: 1,
                condition: 'Llenado en seco',
                text: 'litro',
                value: '10',
              },
            ],
          }),
        ]),
      );
      expect(m.capacityText).toBe(
        '10 L (Llenado en seco); 8,6-9 L (Con filtro)',
      );
      expect(m.capacityL).toBeUndefined();
    });

    it('una capacidad con rango: capacityL es el límite superior; otra unidad se deja', async () => {
      const [a] = await profileOf(
        type([
          component({
            capacities: [
              {
                appOrder: 1,
                condition: 'Llenado en seco',
                text: 'litro',
                value: '8,6-9',
              },
            ],
          }),
        ]),
      );
      expect(a.capacityText).toBe('8,6-9 L (Llenado en seco)');
      expect(a.capacityL).toBe(9);
      const [b] = await profileOf(
        type([
          component({ capacities: [{ appOrder: 1, text: 'kg', value: '2' }] }),
        ]),
      );
      expect(b.capacityText).toBe('2 kg');
      expect(b.capacityL).toBeUndefined();
    });

    it('el uso de menor appOrder da los productos y el intervalo', async () => {
      const [m] = await profileOf(
        type([
          component({
            uses: [
              {
                appOrder: 5,
                intervals: [
                  {
                    appOrder: 1,
                    intervalType: 'Cambiar cada',
                    intervalName: '99 km',
                  },
                ],
                recommendations: [rec(9)],
              },
              {
                appOrder: 2,
                intervals: [
                  {
                    appOrder: 2,
                    intervalType: 'Cambiar cada',
                    intervalName: '12 meses',
                  },
                  {
                    appOrder: 1,
                    intervalType: 'Cambiar cada',
                    intervalName: '15000 km',
                  },
                ],
                recommendations: [rec(1)],
              },
            ],
          }),
        ]),
      );
      expect(m.interval).toBe('Cambiar cada 15000 km; Cambiar cada 12 meses');
      expect(m.products.map((p) => p.name)).toEqual(['Eni producto 1']);
    });

    it('con solo intervalo y código el componente se conserva; sin nada se descarta', async () => {
      const result = await profileOf(
        type([
          component({
            capacities: [],
            uses: [
              {
                appOrder: 1,
                intervals: [
                  {
                    appOrder: 1,
                    intervalType: 'Comprobar cada',
                    intervalName: '60000 km',
                  },
                ],
                recommendations: [],
              },
            ],
          }),
          component({ componentName: 'Vacío', capacities: [], uses: [] }),
        ]),
      );
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        capacityText: '',
        interval: 'Comprobar cada 60000 km',
        products: [],
      });
    });

    it('los componentes salen por appOrder', async () => {
      const result = await profileOf(
        type([
          component({ componentName: 'Diferencial', appOrder: 3 }),
          component({ componentName: 'Motor', appOrder: 1 }),
          component({ componentName: 'Caja de cambios', appOrder: 2 }),
        ]),
      );
      expect(result.map((c) => c.label)).toEqual([
        'Motor',
        'Caja de cambios',
        'Diferencial',
      ]);
    });
  });

  describe('topes', () => {
    it('solo se leen 60 componentes y 30 como mucho salen', async () => {
      const result = await profileOf(
        type(
          Array.from({ length: 200 }, (_, i) =>
            component({ componentName: `Comp ${i}`, appOrder: i }),
          ),
        ),
      );
      expect(result.length).toBeLessThanOrEqual(30);
    });

    it('con miles de recomendaciones solo se lee una parte y salen 6 productos', async () => {
      const recs = Array.from({ length: 5000 }, (_, i) => rec(i + 1));
      const [m] = await profileOf(
        type([
          component({
            uses: [{ appOrder: 1, intervals: [], recommendations: recs }],
          }),
        ]),
      );
      expect(m.products).toHaveLength(6);
    });

    it('un texto repetido se limpia una vez por respuesta', async () => {
      const textLib =
        jest.requireActual<typeof import('../lib/text')>('../lib/text');
      const spy = jest.spyOn(textLib, 'cleanText');
      const recs = Array.from({ length: 50 }, (_, i) =>
        rec(i + 1, { temperatureName: 'Inferior a 15°C' }),
      );
      await profileOf(
        type([
          component({
            uses: [{ appOrder: 1, intervals: [], recommendations: recs }],
          }),
        ]),
      );
      const temperatureCalls = spy.mock.calls.filter(
        ([v]) => v === 'Inferior a 15°C',
      ).length;
      // Una vez en la normalización (memo) y alguna más en la última pasada, no 50.
      expect(temperatureCalls).toBeLessThan(10);
    });
  });

  describe('la clave no se filtra', () => {
    it('ni en errores ni en logs', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const bodies = [{ status: 403 }, { status: 500 }, { status: 401 }];
      for (const { status } of bodies) {
        const p = new EniFluidsProvider(() => now);
        serve(() => new Response(`error ${status}`, { status }));
        const failure = await p.getProfile('144886').catch((e: unknown) => e);
        expect(JSON.stringify(failure)).not.toContain(KEY);
        expect(String((failure as Error).message)).not.toContain(KEY);
        expect(String((failure as Error).stack)).not.toContain(KEY);
      }
      fetchSpy.mockRejectedValue(new TypeError(`fallo con ${KEY}`));
      const network = await new EniFluidsProvider(() => now)
        .getProfile('144886')
        .catch((e: unknown) => e);
      expect(String((network as Error).message)).not.toContain(KEY);
      for (const spy of [warn, log, error])
        expect(JSON.stringify(spy.mock.calls)).not.toContain(KEY);
    });
  });
});
