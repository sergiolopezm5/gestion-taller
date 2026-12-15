import { htmlFixture } from '../testing/helpers';
import { FluidsSourceError } from './fluid-profile.types';
import {
  isIadaId,
  parseIadaOptions,
  parseIadaRecommendation,
} from './iada-html';

const byLabel = (components: ReturnType<typeof parseIadaRecommendation>) =>
  Object.fromEntries(components.map((c) => [c.label, c]));

const SITE_BEFORE = process.env.FLUIDS_IADA_SITE_URL;
beforeAll(() => {
  process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.es';
});
afterAll(() => {
  if (SITE_BEFORE === undefined) delete process.env.FLUIDS_IADA_SITE_URL;
  else process.env.FLUIDS_IADA_SITE_URL = SITE_BEFORE;
});

describe('parseIadaOptions', () => {
  it('marcas: descarta «Seleccione una Opción» y conserva (EU)', () => {
    const makes = parseIadaOptions(htmlFixture('iada-makes-cat1.html'), true);
    expect(makes.find((m) => m.id === '0')).toBeUndefined();
    expect(makes.find((m) => m.label === 'Audi (EU)')).toMatchObject({
      id: 'd9fe4c31099efeab',
      name: 'Audi (EU)',
    });
  });

  it('modelos: años del sufijo, también el abierto «(2018- )»', () => {
    const models = parseIadaOptions(htmlFixture('iada-models-audi-eu.html'));
    expect(models.find((m) => m.id === '03090538f0b00f47')).toMatchObject({
      name: 'A5, S5, RS 5, F5',
      yearFrom: 2016,
      yearTo: 2025,
    });
    const open = models.find((m) => m.name === 'A1, GB');
    expect(open?.yearFrom).toBe(2018);
    expect(open?.yearTo).toBeUndefined();
  });

  it('tipos: el nombre conserva «(210 kW)» y hay dos A5 50 TDI', () => {
    const types = parseIadaOptions(htmlFixture('iada-types-audi-a5-f5.html'));
    const a550 = types.filter((t) => t.name === 'A5 50 TDI quattro (210 kW)');
    expect(a550.map((t) => [t.id, t.yearFrom, t.yearTo])).toEqual([
      ['2d5f6023f0e8ac17', 2018, 2020],
      ['709ab9376fa8ca99', 2020, 2025],
    ]);
  });

  it('descarta ids con formato raro y deja el texto sin etiquetas', () => {
    const options = parseIadaOptions(
      '<option value="0">x</option><option value="a b">malo</option>' +
        '<option value="../x">malo</option>' +
        '<option value="ab12"><b>Hola</b> &lt;i&gt;mundo&lt;/i&gt; (2001-2002)</option>',
    );
    expect(options).toHaveLength(1);
    expect(options[0].id).toBe('ab12');
    expect(options[0].label).not.toMatch(/<[a-z!/]/i);
    expect(options[0]).toMatchObject({ yearFrom: 2001, yearTo: 2002 });
  });

  it('sin ninguna <option> es BAD_RESPONSE; marcas vacías también', () => {
    expect(() => parseIadaOptions('<html>Error</html>')).toThrow(
      FluidsSourceError,
    );
    expect(() =>
      parseIadaOptions('<option value="0">Seleccione</option>', true),
    ).toThrow(FluidsSourceError);
    expect(parseIadaOptions('<option value="0">Seleccione</option>')).toEqual(
      [],
    );
  });

  it('opciones maliciosas: ni etiquetas ni entidades convertidas en etiquetas', () => {
    const json = JSON.stringify(
      parseIadaOptions(
        '<option value="a1"><script>alert(1)</script>A5 &lt;img src=x onerror=alert(1)&gt; (2020-2025)</option>' +
          '<option value="b2" onclick="x()">&lt;b&gt;Hola&lt;/b&gt;</option>',
      ),
    );
    expect(json).not.toMatch(/<[a-z!/]/i);
    expect(json).not.toMatch(/onerror|onclick|<script/i);
  });

  it('isIadaId', () => {
    expect(isIadaId('d9fe4c31099efeab')).toBe(true);
    expect(isIadaId('a'.repeat(33))).toBe(false);
    expect(isIadaId('a-b')).toBe(false);
    expect(isIadaId(5)).toBe(false);
  });
});

describe('parseIadaRecommendation', () => {
  it('Seat León 1.6: motor con filtro, caja, servo y refrigerante', () => {
    const c = byLabel(
      parseIadaRecommendation(
        htmlFixture('iada-recommendation-seat-leon-1.6.html'),
      ),
    );
    const motor = c['Motor'];
    expect(motor).toMatchObject({
      kind: 'ENGINE_OIL',
      capacityText: '4,5 L; 0,5 L (filtro)',
      capacityL: 4.5,
      filterCapacityL: 0.5,
    });
    expect(motor.notes).toContain('Código: AEH, AKL');
    // El slug sale del enlace a la página del producto; la imagen, en T-0084.
    expect(motor.products[0]).toEqual({
      name: 'ALTIOR 5W30 FULLY SYNTHETIC',
      note: 'todo clima',
      productId: 'altior-5w30-fully-snthetic',
      role: 'RECOMMENDED',
    });
    expect(motor.products.slice(1).every((p) => p.role === 'ALTERNATIVE')).toBe(
      true,
    );
    expect(motor.products.every((p) => p.imageUrl === undefined)).toBe(true);
    const cold = motor.products.find(
      (p) => p.name === 'MULTIGRADO 15W40 TDI-GTI',
    );
    expect(cold?.note).toBe('Superior a -15°C');
    const coolant = c['Sistema de refrigeración'];
    expect(coolant).toMatchObject({
      kind: 'COOLANT',
      capacityText: '5 L',
      capacityL: 5,
    });
    expect(coolant.products[0].name).toBe('AR GLYCOGEL ORGANICO 50%');
    expect(c["Transmisión 'transaxle', manual"]).toMatchObject({
      kind: 'MANUAL_GEARBOX',
      capacityL: 1.9,
    });
    expect(c['Servodirección'].kind).toBe('POWER_STEERING');
  });

  it('A5 50 TDI: motor 6,1 L con uso flexible, varias capacidades y li sin enlace', () => {
    const list = parseIadaRecommendation(
      htmlFixture('iada-recommendation-audi-a5-50tdi.html'),
    );
    const motor = list.find((c) => c.kind === 'ENGINE_OIL');
    expect(motor).toMatchObject({ capacityText: '6,1 L', capacityL: 6.1 });
    expect(motor?.notes).toContain('Uso: Flexible (máx.)');
    const auto = list.find((c) => c.kind === 'AUTO_GEARBOX' && c.capacityText);
    expect(auto?.capacityText).toBe(
      '8,6-9 L (Llenado en seco); 3,6-4 L (Llenado tras el mantenimiento)',
    );
    expect(auto?.capacityL).toBeUndefined();
    const transfer = list.find((c) =>
      c.label.startsWith('Caja de transferencia'),
    );
    expect(transfer?.products).toEqual([]);
    expect(transfer?.notes).toContain('CONSULTE CON EL DEP. TECNICO DE IADA');
  });

  it('ningún campo contiene etiquetas HTML ni scripts', () => {
    for (const name of [
      'iada-recommendation-seat-leon-1.6.html',
      'iada-recommendation-audi-a5-50tdi.html',
    ]) {
      const json = JSON.stringify(parseIadaRecommendation(htmlFixture(name)));
      expect(json).not.toMatch(/<[a-z!/]/i);
      expect(json).not.toMatch(/getElementsByClassName|href=/);
    }
  });

  it('HTML inesperado o vacío es BAD_RESPONSE', () => {
    expect(() => parseIadaRecommendation('')).toThrow(FluidsSourceError);
    expect(() => parseIadaRecommendation('<p>Error 500</p>')).toThrow(
      FluidsSourceError,
    );
    expect(() =>
      parseIadaRecommendation(
        '<button class="accordion"><b>Motor</b></button><div class="panel"></div>',
      ),
    ).toThrow(FluidsSourceError);
  });

  it('Seat: los rangos de temperatura de cada producto llegan como nota, sin espacios dobles', () => {
    const motor = parseIadaRecommendation(
      htmlFixture('iada-recommendation-seat-leon-1.6.html'),
    ).find((c) => c.kind === 'ENGINE_OIL');
    const adrax = motor?.products.find(
      (p) => p.name === 'ADRAX SYNTHETIC 10W40',
    );
    expect(adrax?.note).toBe('De -15°C a 15°C');
    expect(motor?.products.every((p) => !/\s{2,}/.test(p.note ?? ''))).toBe(
      true,
    );
  });

  it('fixture malicioso: sin etiquetas ni restos de script, y se conserva lo útil', () => {
    const list = parseIadaRecommendation(
      htmlFixture('iada-recommendation-malicious.html'),
    );
    const json = JSON.stringify(list);
    expect(json).not.toMatch(/<[a-z!/]/i);
    expect(json).not.toMatch(/onerror|onclick|onload|javascript:|<script/i);
    const motor = list.find((c) => c.kind === 'ENGINE_OIL');
    expect(motor).toMatchObject({ capacityL: 5, filterCapacityL: 0.5 });
    const coolant = list.find((c) => c.kind === 'COOLANT');
    expect(coolant?.products[0].name).toBe('AR GLYCOGEL ORGANICO 50%');
    // `javascript:` y `href="x"` no son páginas de producto de IADA: sin id.
    expect(
      list.flatMap((c) => c.products).every((p) => p.productId === undefined),
    ).toBe(true);
  });

  it('solo se guarda el slug de enlaces https://www.iada.es/product/<slug>/', () => {
    const li = (href: string) =>
      `<li><a href="${href}"><u>ACEITE</u></a> nota</li>`;
    const html = (hrefs: string[]) =>
      `<button class="accordion"><b>Motor</b></button><div class="panel"><div class="item-box"><div class="item-panel"><div class="item-literal">Producto/s</div><div class="item"><ul>${hrefs
        .map((h, i) => li(h).replace('ACEITE', `ACEITE ${i}`))
        .join('')}</ul></div></div></div></div>`;
    const [motor] = parseIadaRecommendation(
      html([
        'https://www.iada.es/product/techplus-0w30-fully-synthetic/',
        'https://www.iada.es.evil.com/product/x/',
        'http://www.iada.es/product/x/',
        'https://www.iada.es/product/X_Y/',
        'https://www.iada.es/product/x/../../admin/',
      ]),
    );
    expect(motor.products.map((p) => p.productId)).toEqual([
      'techplus-0w30-fully-synthetic',
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('páginas que no son una recomendación (login, error, doc completo) son BAD_RESPONSE', () => {
    for (const html of [
      '',
      '   ',
      '<!doctype html><html><body><h1>Acceso</h1><form></form></body></html>',
      '<div class="panel"><div class="item-panel"></div></div>',
      '<button class="accordion"></button>',
      '{"error":"x"}',
    ])
      expect(() => parseIadaRecommendation(html)).toThrow(FluidsSourceError);
  });
});
