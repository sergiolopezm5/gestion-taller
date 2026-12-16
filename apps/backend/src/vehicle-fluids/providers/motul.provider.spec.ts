import { FluidsSourceError } from '../lib/fluid-profile.types';
import { fixture, htmlResponse, jsonResponse } from '../testing/helpers';
import {
  motulHtml,
  motulPage,
  MotulRecommendationSample,
  nextDataJson,
  toFlatted,
} from '../testing/motul-html';
import { MOTUL_COOLDOWN_MS, MotulFluidsProvider } from './motul.provider';

const GATEWAY = 'https://gateway.motul.test/api/';
const SITE = 'https://www.motul.test';

const sample = (id: string) =>
  fixture<MotulRecommendationSample>(`motul-recommendation-${id}.json`);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('MotulFluidsProvider', () => {
  let now: number;
  let provider: MotulFluidsProvider;
  let fetchSpy: jest.SpyInstance;

  const route = (handlers: { plate?: () => Response; page?: () => Response }) =>
    fetchSpy.mockImplementation(async (input: unknown) => {
      const url = String(input);
      if (url.includes('search-license-plate')) {
        if (!handlers.plate) throw new Error(`ruta sin simular: ${url}`);
        return handlers.plate();
      }
      if (url.includes('/lubricants/recommendations/')) {
        if (!handlers.page) throw new Error(`ruta sin simular: ${url}`);
        return handlers.page();
      }
      throw new Error(`ruta sin simular: ${url}`);
    });
  const page = (html: string, status = 200) => ({
    page: () => htmlResponse(html, status),
  });
  const profile = (id = '7034', overrides: Record<string, unknown> = {}) => {
    route(page(motulPage(sample(id), overrides)));
    return provider.getProfile(id);
  };
  const failure = async (promise: Promise<unknown>) => {
    const error = await promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FluidsSourceError);
    return error as FluidsSourceError;
  };

  beforeEach(() => {
    process.env.FLUIDS_MOTUL_GATEWAY_URL = GATEWAY;
    process.env.FLUIDS_MOTUL_SITE_URL = SITE;
    process.env.FLUIDS_USER_AGENT = '';
    now = 1_800_000_000_000;
    provider = new MotulFluidsProvider(() => now);
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.FLUIDS_MOTUL_GATEWAY_URL;
    delete process.env.FLUIDS_MOTUL_SITE_URL;
    delete process.env.FLUIDS_USER_AGENT;
  });

  describe('configuración', () => {
    it.each([
      ['sin ninguna variable', undefined, undefined],
      ['sin la del gateway', undefined, SITE],
      ['sin la del sitio', GATEWAY, undefined],
      ['vacías', '  ', ''],
    ])(
      '%s: isConfigured false y ninguna llamada de red',
      async (_n, gateway, site) => {
        for (const [key, value] of [
          ['FLUIDS_MOTUL_GATEWAY_URL', gateway],
          ['FLUIDS_MOTUL_SITE_URL', site],
        ] as const) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
        expect(provider.isConfigured()).toBe(false);
        expect((await failure(provider.searchByPlate('1234BCD'))).kind).toBe(
          'NOT_CONFIGURED',
        );
        expect((await failure(provider.getProfile('7034'))).kind).toBe(
          'NOT_CONFIGURED',
        );
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it('con las dos variables está configurado', () => {
      expect(provider.isConfigured()).toBe(true);
    });

    it('la búsqueda solo envía la matrícula y Accept + User-Agent genérico', async () => {
      route({
        plate: () => jsonResponse(fixture('motul-plate-5502NCV.json')),
      });
      await provider.searchByPlate('5502NCV');
      const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(String(url)).toBe(
        'https://gateway.motul.test/api/oil-advisor/search-license-plate?licensePlate=5502NCV&locale=es-ES&BU=Spain',
      );
      expect(init.method).toBe('GET');
      expect(init.body).toBeUndefined();
      expect(init.headers).toEqual({
        Accept: 'application/json',
        'User-Agent': 'GestionTaller/1.0',
      });
      expect(init.redirect).toBe('error');
    });

    it('la recomendación pide solo el id en la ruta del sitio, con Accept text/html', async () => {
      await profile('7034');
      const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(String(url)).toBe(`${SITE}/es-ES/lubricants/recommendations/7034`);
      expect(init.headers).toEqual({
        Accept: 'text/html',
        'User-Agent': 'GestionTaller/1.0',
      });
      expect(init.body).toBeUndefined();
      expect(init.redirect).toBe('error');
    });

    it('usa FLUIDS_USER_AGENT si está definido', async () => {
      process.env.FLUIDS_USER_AGENT = 'MiTaller/2';
      route({ plate: () => jsonResponse({ vehicles: [] }) });
      await provider.searchByPlate('1234BCD');
      const init = fetchSpy.mock.calls[0][1] as RequestInit;
      expect((init.headers as Record<string, string>)['User-Agent']).toBe(
        'MiTaller/2',
      );
    });
  });

  describe('variantes', () => {
    it('5502NCV da 1 variante con etiqueta, años y 210 kW', async () => {
      route({
        plate: () => jsonResponse(fixture('motul-plate-5502NCV.json')),
      });
      const variants = await provider.searchByPlate('5502NCV');
      expect(variants).toHaveLength(1);
      expect(variants[0]).toEqual({
        sourceVehicleId: '144886',
        make: 'Audi (EU)',
        model: 'A5, S5, RS 5',
        type: 'A5 50 TDI quattro (210 kW)',
        yearFrom: 2020,
        yearTo: 2025,
        kw: 210,
        label: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
      });
    });

    it('1234BCD da 4 variantes con su kw y años', async () => {
      route({
        plate: () => jsonResponse(fixture('motul-plate-1234BCD.json')),
      });
      const variants = await provider.searchByPlate('1234BCD');
      expect(variants.map((v) => v.sourceVehicleId)).toEqual([
        '7034',
        '6162',
        '7952',
        '4955',
      ]);
      expect(variants.map((v) => v.kw)).toEqual([81, 55, 81, 66]);
      expect(variants.map((v) => [v.yearFrom, v.yearTo])).toEqual([
        [1996, 2000],
        [1996, 2000],
        [1996, 2000],
        [1994, 2001],
      ]);
      expect(variants[3].label).toBe(
        'Audi (EU) A4 1.9 TDI (66 kW) (1994-2001)',
      );
    });

    it('sin vehículos -> lista vacía', async () => {
      route({ plate: () => jsonResponse({ vehicles: [] }) });
      await expect(provider.searchByPlate('0000BBB')).resolves.toEqual([]);
    });

    it('sin años ni kW no inventa nada; admite el id numérico', async () => {
      route({
        plate: () =>
          jsonResponse({
            vehicles: [
              { id: 99, brand: 'Seat', model: 'Leon', type: 'Leon 1.6' },
            ],
          }),
      });
      const [variant] = await provider.searchByPlate('1234BCD');
      expect(variant).toEqual({
        sourceVehicleId: '99',
        make: 'Seat',
        model: 'Leon',
        type: 'Leon 1.6',
        label: 'Seat Leon 1.6',
      });
    });

    it.each([
      ['sin la clave vehicles', {}],
      ['vehicles no es un array', { vehicles: 'x' }],
      ['id no numérico', { vehicles: [{ id: '../x', brand: 'A', type: 'B' }] }],
      ['sin marca', { vehicles: [{ id: '1', type: 'B' }] }],
      ['sin tipo', { vehicles: [{ id: '1', brand: 'A' }] }],
    ])('%s -> BAD_RESPONSE', async (_n, body) => {
      route({ plate: () => jsonResponse(body) });
      expect((await failure(provider.searchByPlate('1234BCD'))).kind).toBe(
        'BAD_RESPONSE',
      );
    });

    it('JSON inválido en la búsqueda -> BAD_RESPONSE', async () => {
      route({ plate: () => new Response('<html>', { status: 200 }) });
      expect((await failure(provider.searchByPlate('1234BCD'))).kind).toBe(
        'BAD_RESPONSE',
      );
    });

    it('un fallo de red es NETWORK y un 500 es UNAVAILABLE, sin enfriamiento', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('ECONNRESET'));
      expect((await failure(provider.searchByPlate('1234BCD'))).kind).toBe(
        'NETWORK',
      );
      route({ plate: () => new Response('', { status: 500 }) });
      expect((await failure(provider.searchByPlate('1234BCD'))).kind).toBe(
        'UNAVAILABLE',
      );
      // Sigue llamando: ni el fallo de red ni el 500 activan el enfriamiento.
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      route({ plate: () => jsonResponse({ vehicles: [] }) });
      await expect(provider.searchByPlate('1234BCD')).resolves.toEqual([]);
    });
  });

  describe('recomendación 7034 (Audi A4 1.9 TDI)', () => {
    it('motor: 3,8 L, intervalo, código, recomendado primero y alternativas con imagen', async () => {
      const components = await profile('7034');
      const motor = components.find((c) => c.kind === 'ENGINE_OIL')!;
      expect(motor).toMatchObject({
        label: 'Motor',
        capacityText: '3,8 L',
        capacityL: 3.8,
        interval: '15000 km/ 12 meses',
        notes: ['Código: AFN, AVG'],
      });
      expect(motor.products.map((p) => [p.productId, p.role])).toEqual([
        ['17720', 'RECOMMENDED'],
        ['17712', 'ALTERNATIVE'],
        ['17700', 'ALTERNATIVE'],
      ]);
      expect(motor.products[0].name).toBe('MOTUL 8100 X-Clean+ 5W-30');
      for (const p of motor.products)
        expect(p.imageUrl).toMatch(/^https:\/\/azupim01\.motul\.com\/media\//);
    });

    it('"todo clima" no se copia como nota del producto', async () => {
      const components = await profile('7034');
      for (const c of components)
        for (const p of c.products) expect(p.note).toBeUndefined();
    });

    it('un clima concreto sí viaja como nota', async () => {
      const data = clone(sample('7034'));
      (
        data.components[0] as any
      ).recommendations[0].products[0].temperatureName = 'clima frío';
      route(page(motulPage(data)));
      const [motor] = await provider.getProfile('7034');
      expect(motor.products[0].note).toBe('clima frío');
    });

    it('clasifica caja manual, automática, frenos, servodirección y refrigerante', async () => {
      const components = await profile('7034');
      expect(components.map((c) => c.kind)).toEqual([
        'ENGINE_OIL',
        'OTHER',
        'MANUAL_GEARBOX',
        'AUTO_GEARBOX',
        'BRAKE',
        'POWER_STEERING',
        'COOLANT',
      ]);
      const coolant = components.find((c) => c.kind === 'COOLANT')!;
      expect(coolant.capacityL).toBe(6.5);
    });

    it('un componente sin capacidad pero con productos se conserva', async () => {
      const brake = (await profile('7034')).find((c) => c.kind === 'BRAKE')!;
      expect(brake.capacityText).toBe('');
      expect(brake.capacityL).toBeUndefined();
      expect(brake.products).toHaveLength(3);
      expect(brake.interval).toBe('24 meses');
    });

    it('la recomendación se elige por las condiciones por defecto de uso y kilometraje', async () => {
      const data = clone(sample('7034'));
      const motor = data.components[0] as any;
      // Primero la del kilometraje no por defecto: no debe elegirse.
      const [low, high] = motor.recommendations;
      high.products = [
        { emg: '555', name: 'MOTUL ALTO KM 10W-40', temperatureName: '' },
      ];
      motor.recommendations = [high, low];
      route(page(motulPage(data)));
      const [m] = await provider.getProfile('7034');
      expect(m.products[0].productId).toBe('17720');
      expect(m.products.map((p) => p.name)).not.toContain(
        'MOTUL ALTO KM 10W-40',
      );
    });

    it('si el kilometraje por defecto es el otro, se usa ese', async () => {
      const data = clone(sample('7034'));
      (data as any).mileageConditions = [
        { default: false, label: '-150 000km', comments: [] },
        { default: true, label: '+150 000km', comments: [] },
      ];
      const motor = data.components[0] as any;
      motor.recommendations[1].products = [
        { emg: '555', name: 'MOTUL ALTO KM 10W-40' },
      ];
      route(page(motulPage(data)));
      const [m] = await provider.getProfile('7034');
      expect(m.products.map((p) => p.productId)).toEqual(['555']);
    });

    it('si ninguna recomendación casa con las condiciones se usa la primera', async () => {
      const data = clone(sample('7034'));
      (data as any).mileageConditions = [
        { default: true, label: 'otro', comments: [] },
      ];
      route(page(motulPage(data)));
      const [m] = await provider.getProfile('7034');
      expect(m.products[0].productId).toBe('17720');
    });

    it('como mucho 1 recomendado y 5 alternativas', async () => {
      const data = clone(sample('7034'));
      (data.components[0] as any).recommendations[0].products = Array.from(
        { length: 12 },
        (_v, i) => ({ emg: String(100 + i), name: `PRODUCTO ${i}` }),
      );
      route(page(motulPage(data)));
      const [m] = await provider.getProfile('7034');
      expect(m.products).toHaveLength(6);
      expect(m.products[0].role).toBe('RECOMMENDED');
    });

    it('el upsell de la ficha no se cuenta como alternativa', async () => {
      const [m] = await profile('7034');
      expect(m.products.map((p) => p.productId)).not.toContain('13607');
    });

    it('ignora los details_keys y el resto del producto', async () => {
      const text = JSON.stringify(await profile('7034'));
      expect(text).not.toContain('details_keys');
      expect(text).not.toContain('apporder');
      expect(text).not.toContain('technicalDataSheetHref');
    });
  });

  describe('recomendación 144886 (Audi A5 50 TDI)', () => {
    it('motor 6,1 L con el producto recomendado e imagen', async () => {
      const motor = (await profile('144886'))[0];
      expect(motor).toMatchObject({
        kind: 'ENGINE_OIL',
        capacityText: '6,1 L',
        capacityL: 6.1,
        notes: ['Código: DMGA'],
      });
      expect(motor.interval).toBeUndefined();
      expect(motor.products).toHaveLength(1);
      expect(motor.products[0]).toMatchObject({
        productId: '17724',
        role: 'RECOMMENDED',
        name: 'MOTUL 8100 X-CLEAN+ EFE 0W-30',
      });
    });

    it('varias capacidades: texto con todas y sin capacityL', async () => {
      const auto = (await profile('144886')).find(
        (c) => c.kind === 'AUTO_GEARBOX',
      )!;
      expect(auto.capacityText).toBe('8,6-9 L; 3,6-4 L');
      expect(auto.capacityL).toBeUndefined();
      expect(auto.products.map((p) => p.role)).toEqual([
        'RECOMMENDED',
        'ALTERNATIVE',
      ]);
    });

    it('un componente sin capacidad ni productos se descarta sin romper el perfil', async () => {
      const data = clone(sample('144886'));
      data.components.push({
        category: { name: 'Vacío', code: '' },
        capacities: [],
        conditions: {
          usage: [{ default: true, label: 'Normal', comments: [] }],
        },
        recommendations: [
          {
            conditions: { usage: 'Normal', mileage: '-150 000km' },
            products: [],
          },
        ],
      });
      route(page(motulPage(data)));
      const components = await provider.getProfile('144886');
      expect(components.map((c) => c.label)).not.toContain('Vacío');
      expect(components.length).toBeGreaterThan(0);
    });

    it('un componente con capacidad y sin recomendaciones no rompe el perfil', async () => {
      const data = clone(sample('144886'));
      data.components.push({
        category: { name: 'Dirección', code: '' },
        capacities: [{ value: '1,2 litro' }],
        conditions: {},
        recommendations: [],
      });
      route(page(motulPage(data)));
      const last = (await provider.getProfile('144886')).at(-1)!;
      expect(last).toMatchObject({ label: 'Dirección', capacityText: '1,2 L' });
      expect(last.products).toEqual([]);
    });

    // Bug encontrado en T-0088: Motul rellena los componentes sin producto con «No se han
    // encontrado los productos» (emg vacío, sin imagen), que se guardaba como RECOMENDADO.
    it('el producto de relleno «No se han encontrado los productos» se descarta y el componente se queda', async () => {
      const components = await profile('144886');
      const names = components.flatMap((c) => c.products.map((p) => p.name));
      expect(names).not.toContain('No se han encontrado los productos');
      const rear = components.filter((c) =>
        /^Diferencial, (atrás|trasero)/.test(c.label),
      );
      expect(rear.length).toBeGreaterThan(0);
      for (const c of rear) {
        expect(c.products).toEqual([]);
        expect(c.capacityText).not.toBe('');
      }
    });
  });

  describe('texto hostil y límites', () => {
    it('los nombres se limpian: sin HTML ni caracteres de control', async () => {
      const data = clone(sample('7034'));
      (data.components[0] as any).recommendations[0].products[0].name =
        '<img src=x onerror=alert(1)>ACEITE\u0000 X';
      route(page(motulPage(data)));
      const [m] = await provider.getProfile('7034');
      expect(m.products[0].name).not.toMatch(/[<>\u0000]/);
    });

    it('producto con id raro se descarta; imageUrl http o ajena la valida otra capa', async () => {
      const data = clone(sample('7034'));
      (data.components[0] as any).recommendations[0].products[0].emg =
        '../../x?y';
      route(page(motulPage(data)));
      const [m] = await provider.getProfile('7034');
      // Sin id válido el producto se descarta y pasa a recomendado el siguiente.
      expect(m.products.map((p) => p.name)).not.toContain(
        'MOTUL 8100 X-Clean+ 5W-30',
      );
      expect(m.products[0]).toMatchObject({
        productId: '17712',
        role: 'RECOMMENDED',
      });
    });

    it('un id de vehículo no numérico no hace fetch', async () => {
      for (const id of ['../x', '7034/../1', '1;2', '', 'abc', '1234567890123'])
        expect((await failure(provider.getProfile(id))).kind).toBe(
          'BAD_RESPONSE',
        );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('HTML y «flatted» rotos', () => {
    it.each([
      ['HTML sin __NEXT_DATA__', '<html><body>Hola</body></html>'],
      ['JSON inválido en __NEXT_DATA__', motulHtml('{"props":{"pageProps":')],
      ['__NEXT_DATA__ vacío', motulHtml('')],
      ['sin props', motulHtml('{}')],
      ['sin pageProps', motulHtml('{"props":{}}')],
      [
        'errorCode no nulo',
        motulPage(sample('7034'), { errorCode: 'NOT_FOUND' }),
      ],
      ['errorCode numérico', motulPage(sample('7034'), { errorCode: 404 })],
      [
        'components ausente',
        motulHtml(
          JSON.stringify({ props: { pageProps: { errorCode: null } } }),
        ),
      ],
      [
        'components no es un array «flatted»',
        motulHtml(
          JSON.stringify({
            props: { pageProps: { errorCode: null, components: { a: 1 } } },
          }),
        ),
      ],
      [
        'flatted con referencia fuera de rango',
        motulHtml(
          JSON.stringify({
            props: { pageProps: { components: [['99']] } },
          }),
        ),
      ],
      [
        'flatted con referencia no numérica',
        motulHtml(
          JSON.stringify({
            props: { pageProps: { components: [['abc'], 'x'] } },
          }),
        ),
      ],
      [
        'flatted raíz que no es un array',
        motulHtml(
          JSON.stringify({
            props: { pageProps: { components: [{ a: 'b' }, 'c'] } },
          }),
        ),
      ],
    ])('%s -> BAD_RESPONSE', async (_n, html) => {
      route(page(html));
      const error = await failure(provider.getProfile('7034'));
      expect(error.kind).toBe('BAD_RESPONSE');
    });

    it('entradas de components que no son objetos se saltan', async () => {
      route(
        page(
          motulHtml(
            JSON.stringify({
              props: {
                pageProps: {
                  errorCode: null,
                  components: [['1', '2'], 'x', 7],
                },
              },
            }),
          ),
        ),
      );
      await expect(provider.getProfile('7034')).resolves.toEqual([]);
    });

    it('el mensaje del error no incluye el contenido de la página', async () => {
      route(page('<html>SECRETO-DE-LA-PAGINA</html>'));
      const error = await failure(provider.getProfile('7034'));
      expect(`${error.message} ${JSON.stringify(error)}`).not.toContain(
        'SECRETO',
      );
    });

    it('una respuesta de más de 2 MB -> BAD_RESPONSE', async () => {
      route(page('x'.repeat(2_100_000)));
      expect((await failure(provider.getProfile('7034'))).kind).toBe(
        'BAD_RESPONSE',
      );
    });

    it('«flatted» con ciclo no cuelga ni rompe: se descarta lo ilegible', async () => {
      const nodes = toFlatted([{ category: { name: 'Motor' } }]);
      // El nodo del array de componentes se referencia a sí mismo.
      (nodes[0] as unknown[]).push('0');
      const json = JSON.stringify({
        props: { pageProps: { errorCode: null, components: nodes } },
      });
      route(page(motulHtml(json)));
      const result = await provider.getProfile('7034').catch((e: unknown) => e);
      expect(Array.isArray(result) || result instanceof FluidsSourceError).toBe(
        true,
      );
    });

    it('una página con la forma correcta y components vacío da un perfil vacío', async () => {
      route(page(motulHtml(nextDataJson({ components: [], errorCode: null }))));
      await expect(provider.getProfile('7034')).resolves.toEqual([]);
    });
  });

  describe('límites de lectura y extracción de __NEXT_DATA__ (security)', () => {
    const pageOf = (components: unknown[]) =>
      motulHtml(
        JSON.stringify({
          props: { pageProps: { errorCode: null, components } },
        }),
      );

    it('3000 componentes que apuntan al mismo nodo con 3000 capacidades repetidas: termina rápido y acotado', async () => {
      const N = 3000;
      const nodes = [
        new Array(N).fill('1'),
        { category: '2', capacities: '3' },
        { name: '4' },
        new Array(N).fill('5'),
        'Motor',
        { value: '6' },
        '3,8 litro',
      ];
      route(page(pageOf(nodes)));
      const started = Date.now();
      const result = await provider.getProfile('7034').catch((e: unknown) => e);
      expect(Date.now() - started).toBeLessThan(1000);
      if (Array.isArray(result)) {
        expect(result.length).toBeLessThanOrEqual(60);
        for (const c of result)
          expect(c.capacityText.split('; ').length).toBeLessThanOrEqual(10);
      } else {
        expect(result).toMatchObject({ kind: 'BAD_RESPONSE' });
      }
    });

    it('más de 60 componentes se cortan en 60', async () => {
      const data = clone(sample('7034'));
      const base = data.components[0] as Record<string, any>;
      data.components = Array.from({ length: 80 }, (_v, i) => ({
        ...clone(base),
        category: { name: `Motor ${i}`, code: String(i) },
      }));
      route(page(motulPage(data)));
      const result = await provider.getProfile('7034');
      expect(result.length).toBeGreaterThan(0);
      expect(result.length).toBeLessThanOrEqual(60);
      expect(result.map((c) => c.label)).not.toContain('Motor 79');
    });

    it('más de 10 capacidades se cortan en 10', async () => {
      const data = clone(sample('7034'));
      (data.components[0] as any).capacities = Array.from(
        { length: 15 },
        (_v, i) => ({ value: `${i + 1} litro` }),
      );
      route(page(motulPage(data)));
      const [motor] = await provider.getProfile('7034');
      expect(motor.capacityText.split('; ')).toHaveLength(10);
      expect(motor.capacityText).not.toContain('11 L');
    });

    it('~100 000 aperturas <script id="__NEXT_DATA__" sin cierre: BAD_RESPONSE rápido', async () => {
      route(page('<script id="__NEXT_DATA__" '.repeat(100_000)));
      const started = Date.now();
      expect((await failure(provider.getProfile('7034'))).kind).toBe(
        'BAD_RESPONSE',
      );
      expect(Date.now() - started).toBeLessThan(1000);
    });

    it.each([
      [
        'sin </script>',
        '<script id="__NEXT_DATA__" type="application/json">{}',
      ],
      ['sin > tras el marcador', '<html><script id="__NEXT_DATA__"'],
      ['cierre antes de la apertura', '</script><script id="__NEXT_DATA__"'],
    ])('%s -> BAD_RESPONSE', async (_n, html) => {
      route(page(html));
      expect((await failure(provider.getProfile('7034'))).kind).toBe(
        'BAD_RESPONSE',
      );
    });

    it('con atributos extra en la etiqueta sigue funcionando', async () => {
      const json = nextDataJson(sample('7034'));
      route(
        page(
          `<script id="__NEXT_DATA__" type="application/json" crossorigin="anonymous">${json}</script>`,
        ),
      );
      expect((await provider.getProfile('7034')).length).toBeGreaterThan(0);
    });
  });

  describe('plateSearchBlocked', () => {
    it('es false al principio, true tras un 403 o 429 y vuelve a false pasadas 6 h', async () => {
      expect(provider.plateSearchBlocked()).toBe(false);
      route({ plate: () => new Response('', { status: 429 }) });
      await failure(provider.searchByPlate('1234BCD'));
      expect(provider.plateSearchBlocked()).toBe(true);
      now += MOTUL_COOLDOWN_MS - 1;
      expect(provider.plateSearchBlocked()).toBe(true);
      now += 1;
      expect(provider.plateSearchBlocked()).toBe(false);
    });

    it('un 500 no lo activa', async () => {
      route({ plate: () => new Response('', { status: 500 }) });
      await failure(provider.searchByPlate('1234BCD'));
      expect(provider.plateSearchBlocked()).toBe(false);
    });
  });

  describe('estado HTTP y enfriamiento', () => {
    it.each([403, 429])(
      'un %i en la búsqueda es un error y la siguiente no hace fetch hasta pasadas 6 h',
      async (status) => {
        route({ plate: () => new Response('', { status }) });
        const first = await failure(provider.searchByPlate('1234BCD'));
        expect(first.kind).toBe(status === 403 ? 'AUTH' : 'RATE_LIMIT');
        expect(fetchSpy).toHaveBeenCalledTimes(1);

        const second = await failure(provider.searchByPlate('5502NCV'));
        expect(second.kind).toBe('UNAVAILABLE');
        expect(fetchSpy).toHaveBeenCalledTimes(1);

        now += MOTUL_COOLDOWN_MS - 1;
        await failure(provider.searchByPlate('5502NCV'));
        expect(fetchSpy).toHaveBeenCalledTimes(1);

        now += 1;
        route({
          plate: () => jsonResponse(fixture('motul-plate-5502NCV.json')),
        });
        const variants = await provider.searchByPlate('5502NCV');
        expect(variants).toHaveLength(1);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
      },
    );

    it('el enfriamiento es de 6 horas', () => {
      expect(MOTUL_COOLDOWN_MS).toBe(6 * 60 * 60 * 1000);
    });

    it('un 403 que se repite tras el enfriamiento lo renueva', async () => {
      route({ plate: () => new Response('', { status: 403 }) });
      await failure(provider.searchByPlate('1234BCD'));
      now += MOTUL_COOLDOWN_MS;
      await failure(provider.searchByPlate('1234BCD'));
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      await failure(provider.searchByPlate('1234BCD'));
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('el enfriamiento no bloquea la recomendación por id', async () => {
      route({ plate: () => new Response('', { status: 403 }) });
      await failure(provider.searchByPlate('1234BCD'));
      const components = await profile('7034');
      expect(components.length).toBeGreaterThan(0);
    });

    it('un 403 en la página de recomendación NO activa el enfriamiento de la búsqueda', async () => {
      route({
        plate: () => jsonResponse(fixture('motul-plate-5502NCV.json')),
        page: () => new Response('', { status: 403 }),
      });
      expect((await failure(provider.getProfile('7034'))).kind).toBe('AUTH');
      await expect(provider.searchByPlate('5502NCV')).resolves.toHaveLength(1);
    });

    it('un 500 en la recomendación es UNAVAILABLE', async () => {
      route({ page: () => new Response('', { status: 500 }) });
      expect((await failure(provider.getProfile('7034'))).kind).toBe(
        'UNAVAILABLE',
      );
    });
  });
});
