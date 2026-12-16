import * as textLib from '../lib/text';
import { FluidsSourceError } from '../lib/fluid-profile.types';
import { fixture, jsonResponse } from '../testing/helpers';
import { SHELL_COOLDOWN_MS, ShellFluidsProvider } from './shell.provider';

const BASE = 'https://shell.test/api/oats';
type Json = Record<string, any>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('ShellFluidsProvider', () => {
  let provider: ShellFluidsProvider;
  let fetchSpy: jest.SpyInstance;
  let now: number;

  const reply = (body: unknown, status = 200) =>
    fetchSpy.mockImplementation(async () =>
      typeof body === 'string'
        ? new Response(body, { status })
        : jsonResponse(body, status),
    );
  const profileOf = (equipment: Json) => {
    reply({ equipment });
    return provider.getProfile('FawEcAxbo');
  };
  const shellEquipment = (id = 'FawEcAxbo') =>
    clone(fixture<Json>(`shell-equipment-${id}.json`).equipment as Json);

  beforeEach(() => {
    process.env.FLUIDS_SHELL_BASE_URL = `${BASE}/`;
    process.env.FLUIDS_USER_AGENT = '';
    now = 1_800_000_000_000;
    provider = new ShellFluidsProvider(() => now);
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    delete process.env.FLUIDS_SHELL_BASE_URL;
    delete process.env.FLUIDS_USER_AGENT;
  });

  describe('configuración', () => {
    it('sin FLUIDS_SHELL_BASE_URL (o vacía) no está configurado y no llama', async () => {
      for (const value of [undefined, '', '   ']) {
        if (value === undefined) delete process.env.FLUIDS_SHELL_BASE_URL;
        else process.env.FLUIDS_SHELL_BASE_URL = value;
        expect(provider.isConfigured()).toBe(false);
        await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
          kind: 'NOT_CONFIGURED',
        });
        await expect(provider.getProfile('FawEcAxbo')).rejects.toMatchObject({
          kind: 'NOT_CONFIGURED',
        });
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('con la variable está configurado', () => {
      expect(provider.isConfigured()).toBe(true);
    });
  });

  describe('searchByPlate', () => {
    it('5502NCV: una variante; solo la matrícula en la URL y User-Agent genérico', async () => {
      reply(fixture('shell-vrm-5502NCV.json'));
      const variants = await provider.searchByPlate('5502NCV');
      expect(variants).toHaveLength(1);
      expect(variants[0]).toMatchObject({
        sourceVehicleId: 'FawEcBVf0',
        make: 'AUDI',
        model: 'A5',
        type: 'A5 Sportback (F5A, F5F) 50 TDI Mild Hybrid quattro 210kW (DMGA)',
        yearFrom: 2020,
        kw: 210,
        engineCode: 'DMGA',
      });
      expect(variants[0].yearTo).toBeUndefined();
      expect(variants[0].label).toBe(
        'AUDI A5 Sportback (F5A, F5F) 50 TDI Mild Hybrid quattro 210kW (DMGA) (2020-) · Diésel/Eléctrico',
      );
      const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(
        `${BASE}/vrm_search?language=es&vrm_type=spa:vrm:chatham&q=5502NCV`,
      );
      expect(init.method).toBe('GET');
      expect(init.headers).toEqual({
        Accept: 'application/json',
        'User-Agent': 'GestionTaller/1.0',
      });
      expect(init.body).toBeUndefined();
    });

    it('1234BCD: una variante', async () => {
      reply(fixture('shell-vrm-1234BCD.json'));
      const variants = await provider.searchByPlate('1234BCD');
      expect(variants).toHaveLength(1);
      expect(variants[0].sourceVehicleId).toBe('FawEcAxbo');
      expect(variants[0]).toMatchObject({ yearFrom: 1995, yearTo: 2000 });
    });

    it('sin resultado (200 con total_matches "0"): lista vacía, no es un error', async () => {
      reply(fixture('shell-vrm-inexistente-0000AAA.json'));
      expect(await provider.searchByPlate('0000AAA')).toEqual([]);
    });

    it('un único equipo como objeto (no lista) también se lee', async () => {
      const raw = clone(fixture<Json>('shell-vrm-5502NCV.json'));
      raw.equipment_list.equipment = raw.equipment_list.equipment[0];
      reply(raw);
      expect(await provider.searchByPlate('5502NCV')).toHaveLength(1);
    });

    it('limpia HTML de los textos', async () => {
      const raw = clone(fixture<Json>('shell-vrm-5502NCV.json'));
      raw.equipment_list.equipment[0].manufacturer =
        '<b>AUDI</b><script>x()</script>';
      reply(raw);
      const [variant] = await provider.searchByPlate('5502NCV');
      expect(variant.make).toBe('AUDI');
      expect(JSON.stringify(variant)).not.toMatch(/[<>]/);
    });

    it.each([
      ['sin equipment_list', {}],
      ['equipment_list no objeto', { equipment_list: 'x' }],
      [
        'equipo sin @id',
        { equipment_list: { equipment: [{ manufacturer: 'A', model: 'B' }] } },
      ],
      [
        'id con caracteres no permitidos',
        {
          equipment_list: {
            equipment: [{ '@id': '../x', manufacturer: 'A', model: 'B' }],
          },
        },
      ],
      [
        'equipo sin modelo',
        { equipment_list: { equipment: [{ '@id': 'a1' }] } },
      ],
    ])('forma inesperada (%s) -> BAD_RESPONSE', async (_n, body) => {
      reply(body);
      await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it('JSON roto -> BAD_RESPONSE', async () => {
      reply('<html>error</html>');
      await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it('respuesta de más de 2 MB -> BAD_RESPONSE', async () => {
      reply(JSON.stringify({ x: 'a'.repeat(2_100_000) }));
      await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it.each([
      [401, 'AUTH'],
      [403, 'AUTH'],
      [429, 'RATE_LIMIT'],
      [500, 'UNAVAILABLE'],
      [503, 'UNAVAILABLE'],
    ])('estado %i -> %s', async (status, kind) => {
      reply('no', status);
      await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
        kind,
        status,
      });
    });

    it('red caída -> NETWORK; tiempo agotado -> TIMEOUT', async () => {
      fetchSpy.mockRejectedValueOnce(new TypeError('fetch failed'));
      const err = await provider.searchByPlate('1').catch((e: unknown) => e);
      expect(err).toBeInstanceOf(FluidsSourceError);
      expect((err as FluidsSourceError).kind).toBe('NETWORK');

      fetchSpy.mockImplementation(
        (_u: unknown, init?: RequestInit) =>
          new Promise((_res, rej) => {
            init?.signal?.addEventListener('abort', () => {
              const e = new Error('abort');
              e.name = 'AbortError';
              rej(e);
            });
          }),
      );
      jest.useFakeTimers();
      const pending = provider.searchByPlate('1').catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(8000);
      expect(((await pending) as FluidsSourceError).kind).toBe('TIMEOUT');
    });
  });

  describe('getProfile con las muestras reales', () => {
    it('A4 B5 (FawEcAxbo): un motor (sus dos aplicaciones juntas), caja automática, refrigerante y engrase', async () => {
      reply(fixture('shell-equipment-FawEcAxbo.json'));
      const components = await provider.getProfile('FawEcAxbo');
      expect(fetchSpy.mock.calls[0][0]).toBe(
        `${BASE}/equipment/FawEcAxbo?language=es`,
      );
      expect(components.map((c) => [c.kind, c.label, c.capacityText])).toEqual([
        ['ENGINE_OIL', 'Motor', '3,8 L'],
        ['AUTO_GEARBOX', 'Transmisión (automática)', '9,0 L'],
        ['COOLANT', 'Refrigerante', '7,0 L'],
        ['GREASE', 'Puntos de Engrase', ''],
      ]);
      expect(components[0].capacityL).toBe(3.8);
      expect(components[1].capacityL).toBe(9);
      expect(components[2].capacityL).toBe(7);
      expect(components[3].capacityL).toBeUndefined();
    });

    it('productos: t1 recomendado, resto alternativas, productId y packshot https; sin msds', async () => {
      reply(fixture('shell-equipment-FawEcAxbo.json'));
      const [motor] = await provider.getProfile('FawEcAxbo');
      expect(
        motor.products.slice(0, 4).map((p) => [p.name, p.role, p.productId]),
      ).toEqual([
        ['Helix Ultra ECT C2/C3 0W-30', 'RECOMMENDED', '001F2651'],
        ['Helix Ultra ECT MULTI 5W-30', 'ALTERNATIVE', '001I2701'],
        ['Helix Extra ECT Multi 5W-30', 'ALTERNATIVE', '001N7179'],
        ['Helix HX8 ECT 5W-30', 'ALTERNATIVE', '001F9607'],
      ]);
      expect(motor.products[0].imageUrl).toBe(
        'https://s3.amazonaws.com/oats.packshots/shell/lubematch/shell/001F2651.png',
      );
      const urls = motor.products.slice(0, 4).map((p) => p.imageUrl);
      expect(urls.every((u) => u?.startsWith('https://'))).toBe(true);
      expect(JSON.stringify(motor)).not.toContain('epc.shell.com');
      expect(JSON.stringify(motor)).not.toContain('shell-livedocs');
    });

    it('el t1 va primero aunque la fuente lo ponga después', async () => {
      const equipment = shellEquipment();
      const app = equipment.application[0];
      app.product = [app.product[1], app.product[0], app.product[2]];
      const [motor] = await profileOf(equipment);
      expect(motor.products[0]).toMatchObject({
        name: 'Helix Ultra ECT C2/C3 0W-30',
        role: 'RECOMMENDED',
      });
      expect(motor.products.slice(1, 3).map((p) => p.productId)).toEqual([
        '001I2701',
        '001N7179',
      ]);
    });

    it('intervalo por id de aplicación (al juntar, el primero que haya)', async () => {
      reply(fixture('shell-equipment-FawEcAxbo.json'));
      const [motor] = await provider.getProfile('FawEcAxbo');
      expect(motor.interval).toBe('15000 Km / 12 Meses');
    });

    // T-0091: las «Recomendaciones alternativas» y la condición salían en la cabecera común del
    // fluido, sin marca, y Shell se quedaba sin alternativas.
    it('condición y «Recomendaciones alternativas» van a los productos de Shell, no a las notas', async () => {
      reply(fixture('shell-equipment-FawEcAxbo.json'));
      const components = await provider.getProfile('FawEcAxbo');
      const [motor] = components;
      expect(motor.notes).toEqual([]);
      expect(JSON.stringify(components)).not.toContain(
        'Recomendaciones alternativas',
      );
      // La segunda aplicación (régimen fijo) aporta sus productos con su condición; los que ya
      // estaban en la primera, una vez. Tope de 10 productos.
      const fixed = 'Fixed interval:Time/Distance Dependent Service';
      expect(motor.products.map((p) => [p.name, p.note])).toEqual([
        ['Helix Ultra ECT C2/C3 0W-30', undefined],
        ['Helix Ultra ECT MULTI 5W-30', undefined],
        ['Helix Extra ECT Multi 5W-30', undefined],
        ['Helix HX8 ECT 5W-30', undefined],
        ['Helix Ultra 0W-40', fixed],
        ['Helix Ultra 5W-40', fixed],
        ['Helix HX7 5W-40', fixed],
        ['Helix HX7 Professional AV 5W-30', fixed],
        ['Helix HX7 10W-40', fixed],
        ['Helix HX6 10W-40', fixed],
      ]);
      // Id e imagen, del producto del mismo nombre en otra aplicación de la respuesta.
      expect(motor.products[2]).toMatchObject({ productId: '001N7179' });
      expect(motor.products[7].productId).toBeUndefined();
      expect(motor.products[7].imageUrl).toBeUndefined();
    });

    it('refrigerante: cada mezcla es una alternativa, aunque se repita el producto', async () => {
      reply(fixture('shell-equipment-FawEcAxbo.json'));
      const coolant = (await provider.getProfile('FawEcAxbo'))[2];
      expect(coolant.notes).toEqual([]);
      expect(coolant.products.map((p) => [p.name, p.note])).toEqual([
        [
          'Coolant Longlife Ready to Use',
          'Agua desionizada con 60% anticongelante y ＞-40°C',
        ],
        [
          'Coolant Longlife Ready to Use (Med)',
          'Agua desionizada con 60% anticongelante y ＞-40°C',
        ],
        [
          'Coolant Longlife Ready to Use',
          'Agua desionizada con 40% anticongelante, ＞-25°C',
        ],
        [
          'Coolant Longlife Ready to Use (Med)',
          'Agua desionizada con 40% anticongelante, ＞-25°C',
        ],
        [
          'Coolant Longlife Ready to Use',
          'Agua desionizada con 50% anticongelante, ＞-35°C',
        ],
        [
          'Coolant Longlife Ready to Use (Med)',
          'Agua desionizada con 50% anticongelante, ＞-35°C',
        ],
      ]);
      expect(coolant.products[2].productId).toBe(coolant.products[0].productId);
    });

    // T-0091 (2): Shell da una aplicación por grupo de motores; salían cuatro bloques de Shell en
    // el aceite y dos en el refrigerante, y la cabecera se llenaba con sus notas de intervalos.
    it('Megane IV (FawEcBTCO): un componente por fluido, el motor en lo que no vale para todos', async () => {
      reply(fixture('shell-equipment-FawEcBTCO.json'));
      const components = await provider.getProfile('FawEcBTCO');
      expect(components.map((c) => [c.kind, c.label])).toEqual([
        ['ENGINE_OIL', 'Motor'],
        ['MANUAL_GEARBOX', 'Transmisión (Manual)'],
        ['COOLANT', 'Refrigerante'],
      ]);
      const [motor, , coolant] = components;
      const k9k854 =
        'Código del motor: K9K-854 y Estándar de emisiones: EURO 6b';
      expect(motor.products.map((p) => [p.name, p.role, p.note])).toEqual([
        ['Helix Ultra Professional AR-L 0W-20', 'RECOMMENDED', '＞-30°C'],
        ['Helix Extra Professional AR-L RN17 5W-30', 'ALTERNATIVE', '＞-30°C'],
        ['Helix Ultra Professional AR-L RN17 5W-30', 'ALTERNATIVE', '＞-30°C'],
        ['Helix Extra Professional AR-L RN17 5W-30', 'ALTERNATIVE', '＞-25°C'],
        ['Helix Ultra Professional AR-L RN17 5W-30', 'ALTERNATIVE', '＞-25°C'],
        ['Helix Extra Professional AR-L 5W-30', 'ALTERNATIVE', k9k854],
        ['Helix Ultra Professional AR-L 5W-30', 'ALTERNATIVE', k9k854],
      ]);
      // Sin las notas de intervalos («Intervalos de cambio de aceite…»); sí las de capacidad.
      expect(motor.notes).toEqual([
        'Antes de 19/07/2020, 5,7 litros',
        '＞= 20/07/2020, 5,9 litros',
      ]);
      expect(JSON.stringify(components)).not.toContain('Intervalos de cambio');
      expect(motor.capacityText).toBe('5,7-5,9 L');
      expect(motor.capacityL).toBeUndefined();

      // Las dos aplicaciones del refrigerante traen los mismos productos: una vez y sin motor.
      expect(coolant.products.map((p) => [p.name, p.role, p.note])).toEqual([
        ['Coolant Longlife Ready to Use', 'RECOMMENDED', undefined],
        ['Coolant Longlife Ready to Use (Med)', 'ALTERNATIVE', undefined],
      ]);
      expect(coolant.capacityText).toBe('6,0-9,5 L');
      expect(coolant.notes).toEqual([
        'Templada, 6,0 litros',
        'Regiones de frío extremo, 6,5 litros',
      ]);
      expect(coolant.interval).toBe('150000 Km / 60 Meses');
    });

    it('alternativas: «C2/C3» es un nombre, un trozo cortado se descarta y la nota entera se lee', async () => {
      const long =
        'Helix Ultra ECT C2/C3 0W-30 / ' + 'Helix X 5W-30 / '.repeat(14);
      const [motor] = await profileOf({
        '@id': 'x1',
        app_note: [
          { '@id': 'cond-1', '#text': '>-30°C' },
          {
            '@id': 'altrec_1_1',
            '#text': `Recomendaciones alternativas, >-25°C: ${long}Helix Final 0W-40; Hel…`,
          },
          { '@id': 'otra', '#text': 'Llenado para toda la vida' },
        ],
        application: {
          '@id': '1',
          name: 'Motor',
          app_type_original: 'Engine',
          display_capacity: '4,6',
          note_ref: [
            { '@id': 'cond-1' },
            { '@id': 'altrec_1_1' },
            { '@id': 'otra' },
          ],
          product: {
            name: 'Helix Ultra 0W-40',
            external_id: 'H1',
            '@tier': 't1',
          },
        },
      });
      expect(motor.notes).toEqual(['Llenado para toda la vida']);
      expect(motor.products.map((p) => [p.name, p.note])).toEqual([
        ['Helix Ultra 0W-40', '＞-30°C'],
        ['Helix Ultra ECT C2/C3 0W-30', '＞-25°C'],
        ['Helix X 5W-30', '＞-25°C'],
        ['Helix Final 0W-40', '＞-25°C'],
      ]);
    });

    it('sin productos, condición y alternativas se quedan como notas', async () => {
      const [motor] = await profileOf({
        '@id': 'x1',
        app_note: [
          { '@id': 'cond-1', '#text': '>-30°C' },
          {
            '@id': 'altrec_1_1',
            '#text': 'Recomendaciones alternativas, >-25°C: A / B',
          },
        ],
        application: {
          '@id': '1',
          name: 'Motor',
          app_type_original: 'Engine',
          display_capacity: '4,6',
          note_ref: [{ '@id': 'cond-1' }, { '@id': 'altrec_1_1' }],
        },
      });
      expect(motor.products).toEqual([]);
      expect(motor.notes).toEqual([
        '＞-30°C',
        'Recomendaciones alternativas, ＞-25°C: A / B',
      ]);
    });

    it('A5 (FawEcBVf0): rango de capacidad, componentes sin producto y la caja sin capacidad', async () => {
      reply(fixture('shell-equipment-FawEcBVf0.json'));
      const components = await provider.getProfile('FawEcBVf0');
      expect(
        components.map((c) => [c.kind, c.capacityText, c.products.length]),
      ).toEqual([
        ['ENGINE_OIL', '6,1 L', 1],
        ['OTHER', '0,8 L', 0],
        ['AUTO_GEARBOX', '3,6 - 4,0 L', 2],
        ['OTHER', '0,9 L', 0],
      ]);
      const gearbox = components[2];
      expect(gearbox.capacityL).toBe(4);
      expect(components[1].capacityL).toBe(0.8);
      // Las notas de intervalos de lubricante no se guardan (D-506); las de capacidad, sí.
      expect(components[0].notes).toEqual([]);
      expect(components[1].notes).toEqual([
        'Llenado para toda la vida, 0,8 litros',
      ]);
    });
  });

  describe('aplicaciones raras', () => {
    const base = (apps: unknown[]): Json => ({
      '@id': 'x1',
      application: apps,
      app_note: [],
    });

    it('sin capacidad ni productos ni notas: se descarta; no rompe el resto', async () => {
      const components = await profileOf(
        base([
          { '@id': '1', name: 'Vacío', app_type_original: 'Other' },
          'texto',
          null,
          {
            '@id': '2',
            name: 'Motor',
            app_type_original: 'Engine',
            display_capacity: '4,0',
          },
        ]),
      );
      expect(components).toHaveLength(1);
      expect(components[0]).toMatchObject({
        kind: 'ENGINE_OIL',
        capacityText: '4,0 L',
      });
    });

    it('producto sin packshot, con packshot http o con otro tipo de recurso: sin imagen', async () => {
      const [motor] = await profileOf(
        base([
          {
            '@id': '1',
            name: 'Motor',
            app_type_original: 'Engine',
            display_capacity: '4,0',
            product: [
              { name: 'Sin recursos', '@tier': 't1', external_id: 'A1' },
              {
                name: 'Packshot http',
                external_id: 'A2',
                resource: [
                  {
                    '@type': 'packshot',
                    '@href': 'http://s3.amazonaws.com/oats.packshots/a.png',
                  },
                ],
              },
              {
                name: 'Solo ficha',
                external_id: 'A3',
                resource: [
                  {
                    '@type': 'tds',
                    '@href': 'https://www.shell-livedocs.com/a.pdf',
                  },
                  { '@type': 'msds', '@href': 'http://www.epc.shell.com/x' },
                ],
              },
              {
                name: 'Con javascript',
                external_id: 'A4',
                resource: [
                  { '@type': 'packshot', '@href': 'javascript:alert(1)' },
                ],
              },
            ],
          },
        ]),
      );
      expect(motor.products).toHaveLength(4);
      for (const product of motor.products)
        expect(product.imageUrl).toBeUndefined();
    });

    it('external_id no válido: el producto se queda sin productId (sin imagen servible)', async () => {
      const [motor] = await profileOf(
        base([
          {
            '@id': '1',
            name: 'Motor',
            app_type_original: 'Engine',
            display_capacity: '4',
            product: [
              { name: 'Raro', external_id: '../../x', '@tier': 't1' },
              { name: 'Sin nombre', external_id: 'B1' },
              { name: '', external_id: 'B2' },
            ],
          },
        ]),
      );
      expect(motor.products.map((p) => [p.name, p.productId])).toEqual([
        ['Raro', undefined],
        ['Sin nombre', 'B1'],
      ]);
    });

    it('capacity: choice con varias opciones, range y valores basura', async () => {
      const apps = [
        {
          capacity: { '@type': 'choice', option: ['3.6', '4.2'] },
          display_capacity: '3,6 / 4,2',
        },
        {
          capacity: { '@type': 'range', min: '1.0', max: '2,5' },
          display_capacity: '1,0 - 2,5',
        },
        { capacity: { '@type': 'range', max: 'abc' }, display_capacity: '1' },
        {
          capacity: { '@type': 'choice', option: '-3' },
          display_capacity: '2',
        },
        { capacity: 'x', display_capacity: '5' },
      ].map((a, i) => ({
        '@id': String(i),
        name: `Motor ${i}`,
        app_type_original: 'Engine',
        ...a,
      }));
      const components = await profileOf(base(apps));
      expect(components.map((c) => c.capacityL)).toEqual([
        4.2,
        2.5,
        undefined,
        undefined,
        undefined,
      ]);
      expect(components[0].capacityText).toBe('3,6 / 4,2 L');
    });

    it('otra unidad (capacity_unit) se muestra tal cual y no da capacityL', async () => {
      const equipment = base([
        {
          '@id': '1',
          name: 'Motor',
          app_type_original: 'Engine',
          display_capacity: '4,0',
          capacity: { '@type': 'choice', option: '4.0' },
        },
      ]);
      equipment.capacity_unit = 'quarts';
      const [motor] = await profileOf(equipment);
      expect(motor.capacityText).toBe('4,0 quarts');
      expect(motor.capacityL).toBeUndefined();
    });

    it('un solo application o product como objeto (no lista) y note_ref como objeto', async () => {
      const [motor] = await profileOf({
        '@id': 'x1',
        app_note: { '@id': 'n1', '#text': 'Nota <i>uno</i>' },
        application: {
          '@id': '1',
          name: 'Motor',
          app_type_original: 'Engine',
          display_capacity: '4,0',
          note_ref: { '@id': 'n1' },
          product: { name: 'Helix', external_id: 'H1', '@tier': 't1' },
        },
      });
      expect(motor.products).toHaveLength(1);
      expect(motor.notes).toEqual(['Nota uno']);
    });

    it('note_ref a una nota inexistente se ignora; textos con HTML se limpian y se acotan', async () => {
      const [motor] = await profileOf({
        '@id': 'x1',
        app_note: [
          { '@id': 'n1', '#text': `<script>x()</script>${'a'.repeat(500)}` },
        ],
        application: [
          {
            '@id': '1',
            name: '<b>Motor</b>',
            app_type_original: 'Engine',
            display_capacity: '4,0',
            note_ref: [{ '@id': 'no-existe' }, { '@id': 'n1' }],
          },
        ],
      });
      expect(motor.label).toBe('Motor');
      expect(motor.notes).toHaveLength(1);
      expect(motor.notes[0]).toHaveLength(200);
      expect(motor.notes[0]).not.toContain('<');
    });

    it('topes: no se leen más de 60 aplicaciones ni 20 productos por aplicación', async () => {
      const products = Array.from({ length: 50 }, (_, i) => ({
        name: `P${i}`,
        external_id: `X${i}`,
      }));
      const apps = Array.from({ length: 200 }, (_, i) => ({
        '@id': String(i),
        name: `Motor ${i}`,
        app_type_original: 'Engine',
        display_capacity: '4,0',
        product: products,
      }));
      const components = await profileOf(base(apps));
      expect(components.length).toBeLessThanOrEqual(30);
      expect(components[0].products.length).toBeLessThanOrEqual(10);
    });

    it('sin application: perfil vacío; equipment ausente -> BAD_RESPONSE', async () => {
      expect(await profileOf({ '@id': 'x1' })).toEqual([]);
      reply({});
      await expect(provider.getProfile('FawEcAxbo')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
    });

    it('JSON roto y 5xx en el detalle', async () => {
      reply('{no');
      await expect(provider.getProfile('FawEcAxbo')).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
      reply('x', 503);
      await expect(provider.getProfile('FawEcAxbo')).rejects.toMatchObject({
        kind: 'UNAVAILABLE',
        status: 503,
      });
    });
  });

  describe('id de variante', () => {
    it.each([
      '',
      '../etc/passwd',
      'a/b',
      'a?x=1',
      'a#b',
      'a b',
      'a%2fb',
      'x'.repeat(65),
      'é',
      'a\nb',
    ])('%j no es válido: BAD_RESPONSE y ninguna petición', async (id) => {
      await expect(provider.getProfile(id)).rejects.toMatchObject({
        kind: 'BAD_RESPONSE',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('un id válido va tal cual (charset OATS) en la URL', async () => {
      reply({ equipment: { application: [] } });
      await provider.getProfile('Faw_Ec-Axbo9');
      expect(fetchSpy.mock.calls[0][0]).toBe(
        `${BASE}/equipment/Faw_Ec-Axbo9?language=es`,
      );
    });

    it('la matrícula se codifica en la URL', async () => {
      reply(fixture('shell-vrm-inexistente-0000AAA.json'));
      await provider.searchByPlate('A&B=1');
      expect(String(fetchSpy.mock.calls[0][0])).toContain('&q=A%26B%3D1');
    });
  });

  describe('enfriamiento ante 403/429 en la búsqueda por matrícula', () => {
    it.each([403, 429])(
      'tras un %i no se vuelve a buscar durante 6 h y luego sí',
      async (status) => {
        reply('no', status);
        await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
          status,
        });
        expect(provider.plateSearchBlocked()).toBe(true);
        fetchSpy.mockClear();
        await expect(provider.searchByPlate('5502NCV')).rejects.toMatchObject({
          kind: 'UNAVAILABLE',
        });
        expect(fetchSpy).not.toHaveBeenCalled();

        now += SHELL_COOLDOWN_MS - 1;
        expect(provider.plateSearchBlocked()).toBe(true);
        now += 1;
        expect(provider.plateSearchBlocked()).toBe(false);
        reply(fixture('shell-vrm-5502NCV.json'));
        expect(await provider.searchByPlate('5502NCV')).toHaveLength(1);
      },
    );

    it('un 5xx o un fallo de red no enfría', async () => {
      reply('x', 503);
      await provider.searchByPlate('5502NCV').catch(() => undefined);
      expect(provider.plateSearchBlocked()).toBe(false);
    });

    it('el enfriamiento no bloquea el detalle por id', async () => {
      reply('no', 429);
      await provider.searchByPlate('5502NCV').catch(() => undefined);
      reply({ equipment: { application: [] } });
      expect(await provider.getProfile('FawEcAxbo')).toEqual([]);
    });
  });

  describe('robustez de texto', () => {
    it('series con listas anidadas profundas no desborda la pila ni se recorre', async () => {
      let nested: unknown = 'A5';
      for (let i = 0; i < 3000; i++) nested = [nested];
      const raw = clone(fixture<Json>('shell-vrm-5502NCV.json'));
      raw.equipment_list.equipment[0].series = nested;
      reply(raw);
      const [variant] = await provider.searchByPlate('5502NCV');
      // Solo se mira un nivel: no hay texto y el modelo cae al del equipo.
      expect(variant.model).toContain('A5 Sportback');
    });

    it('un texto repetido se limpia una sola vez por respuesta', async () => {
      const spy = jest.spyOn(textLib, 'cleanText');
      await profileOf(shellEquipment());
      const single = spy.mock.calls.length;
      spy.mockClear();
      const doubled = shellEquipment();
      doubled.application = [...doubled.application, ...doubled.application];
      await profileOf(doubled);
      // El segundo pase añade solo la limpieza final de `finalizeComponents`, no la de cada nodo.
      expect(spy.mock.calls.length).toBeLessThan(single * 2);
      spy.mockRestore();
    });
  });
});
