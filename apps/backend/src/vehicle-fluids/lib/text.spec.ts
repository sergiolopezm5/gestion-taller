import { toComponentView } from '../fluid-profile.store';
import { RawFluidComponent } from './fluid-profile.types';
import {
  cleanText,
  finalizeComponents,
  MAX_COMPONENTS,
  MAX_NOTES,
  MAX_PRODUCTS,
  MAX_TEXT_LENGTH,
  readStoredComponents,
} from './text';

const base = (over: Partial<RawFluidComponent> = {}): RawFluidComponent => ({
  kind: 'OTHER',
  label: 'X',
  capacityText: '1 L',
  notes: [],
  products: [],
  ...over,
});

describe('cleanText: entrada gigante', () => {
  it('un texto enorme no cuelga y sale acotado', () => {
    const started = Date.now();
    for (const chunk of ['<a', '&amp;', '<<<>>>', 'x ']) {
      const out = cleanText(chunk.repeat(3_000_000));
      expect(out.length).toBeLessThanOrEqual(MAX_TEXT_LENGTH);
    }
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it('un texto normal no cambia', () => {
    expect(cleanText('MOTUL 8100 X-CLEAN+ 5W-30')).toBe(
      'MOTUL 8100 X-CLEAN+ 5W-30',
    );
  });
});

describe('cleanText', () => {
  it('quita etiquetas y entidades y junta espacios', () => {
    expect(
      cleanText(
        '<p>Aceite&nbsp;  <b>5W-30</b><br />para m&aacute;s&amp;m&aacute;s</p>',
      ),
    ).toBe('Aceite 5W-30 para más&más');
  });
  it('no deja HTML aunque las entidades lo reconstruyan', () => {
    const out = cleanText(
      '&lt;script&gt;alert(1)&lt;/script&gt; hola &#60;b&#62;',
    );
    expect(out).not.toMatch(/[<>]/);
    expect(out).toContain('hola');
  });
  it('un signo suelto no es una etiqueta y se conserva sin ser ASCII', () => {
    const out = cleanText('Agua y >-40°C, o <5 L');
    expect(out).not.toMatch(/[<>]/);
    expect(out).toBe('Agua y ＞-40°C, o ＜5 L');
  });
  it('descarta script y style con su contenido', () => {
    expect(cleanText('a<script>evil()</script>b<style>x{}</style>c')).toBe(
      'a b c',
    );
  });
  it('recorta a 200 caracteres y tolera no-textos', () => {
    expect(cleanText('a'.repeat(500))).toHaveLength(MAX_TEXT_LENGTH);
    expect(cleanText(null)).toBe('');
    expect(cleanText(42)).toBe('');
  });
});

describe('finalizeComponents', () => {
  it('limpia textos y descarta los componentes vacíos', () => {
    const out = finalizeComponents([
      base({ label: '<i>Motor</i>', notes: ['<b>nota</b>'] }),
      base({ capacityText: '', notes: [], products: [] }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].label).toBe('Motor');
    expect(out[0].notes).toEqual(['nota']);
  });
  it('aplica los topes de componentes, productos y notas', () => {
    const many = Array.from({ length: 50 }, (_, i) =>
      base({
        label: `C${i}`,
        notes: Array.from({ length: 30 }, (_, n) => `n${n}`),
        products: Array.from({ length: 30 }, (_, n) => ({ name: `p${n}` })),
      }),
    );
    const out = finalizeComponents(many);
    expect(out).toHaveLength(MAX_COMPONENTS);
    expect(out[0].notes).toHaveLength(MAX_NOTES);
    expect(out[0].products).toHaveLength(MAX_PRODUCTS);
  });
});

describe('finalizeComponents: rol, id e imagen de los productos (T-0081)', () => {
  it('el primero es el único RECOMMENDED y el resto ALTERNATIVE, en orden', () => {
    const [out] = finalizeComponents([
      base({
        products: [
          { name: 'A', role: 'ALTERNATIVE' },
          { name: 'B', role: 'RECOMMENDED' },
          { name: 'A' },
          { name: 'C' },
        ],
      }),
    ]);
    expect(out.products.map((p) => [p.name, p.role])).toEqual([
      ['A', 'RECOMMENDED'],
      ['B', 'ALTERNATIVE'],
      ['C', 'ALTERNATIVE'],
    ]);
  });

  it('un producto sin nombre no se queda el rol de recomendado', () => {
    const [out] = finalizeComponents([
      base({ products: [{ name: '<b></b>' }, { name: 'B' }] }),
    ]);
    expect(out.products).toEqual([{ name: 'B', role: 'RECOMMENDED' }]);
  });

  it('conserva id e imagen válidos y descarta los que no lo son', () => {
    const [out] = finalizeComponents([
      base({
        products: [
          {
            name: 'Bueno',
            productId: '468567',
            imageUrl: 'https://cdn.example.com/a.jpg?v=1',
          },
          {
            name: 'Malo',
            productId: '../etc/passwd',
            imageUrl: 'http://cdn.example.com/a.jpg',
          },
          { name: 'Script', imageUrl: 'javascript:alert(1)' },
        ],
      }),
    ]);
    expect(out.products).toEqual([
      {
        name: 'Bueno',
        productId: '468567',
        role: 'RECOMMENDED',
        imageUrl: 'https://cdn.example.com/a.jpg?v=1',
      },
      { name: 'Malo', role: 'ALTERNATIVE' },
      { name: 'Script', role: 'ALTERNATIVE' },
    ]);
  });
});

describe('finalizeComponents: repetidos por condición (T-0091)', () => {
  const component = (products: Record<string, unknown>[]) =>
    finalizeComponents([
      {
        kind: 'COOLANT',
        label: 'Refrigerante',
        capacityText: '6,4 L',
        notes: [],
        products: products as never,
      },
    ])[0].products;

  it('sin byCondition, el mismo nombre con otra nota se descarta (Castrol, Motul, Eni)', () => {
    expect(
      component([
        { name: 'A', note: '40%' },
        { name: 'A', note: '50%' },
      ]).map((p) => p.name),
    ).toEqual(['A']);
  });

  it('con byCondition, el mismo nombre con otra nota se queda; con la misma, no', () => {
    const out = component([
      { name: 'A', note: '40%', byCondition: true },
      { name: 'A', note: '50%', byCondition: true },
      { name: 'A', note: '50%', byCondition: true },
    ]);
    expect(out.map((p) => [p.name, p.note, p.role])).toEqual([
      ['A', '40%', 'RECOMMENDED'],
      ['A', '50%', 'ALTERNATIVE'],
    ]);
  });

  it('al releer lo guardado se conserva byCondition (y los repetidos por condición)', () => {
    const saved = {
      v: 2,
      components: [
        {
          kind: 'COOLANT',
          label: 'Refrigerante',
          capacityText: '6,4 L',
          notes: [],
          products: [
            { name: 'A', note: '40%', role: 'RECOMMENDED', byCondition: true },
            { name: 'A', note: '50%', role: 'ALTERNATIVE', byCondition: true },
          ],
        },
      ],
    };
    const [coolant] = readStoredComponents(saved);
    expect(coolant.products).toHaveLength(2);
    expect(coolant.products.every((p) => p.byCondition === true)).toBe(true);
  });

  it('byCondition no sale al cliente', () => {
    const [view] = toComponentView(
      finalizeComponents([
        {
          kind: 'COOLANT',
          label: 'Refrigerante',
          capacityText: '6,4 L',
          notes: [],
          products: [{ name: 'A', note: '40%', byCondition: true }],
        },
      ]),
      'SHELL',
    );
    expect(view.products[0]).not.toHaveProperty('byCondition');
  });
});

describe('readStoredComponents (perfiles guardados, sin migración)', () => {
  const legacyEngine = {
    kind: 'ENGINE_OIL',
    label: 'Motor',
    capacityText: '5,2 L',
    capacityL: 5.2,
    notes: ['Código: X'],
    interval: 'Cada 30.000 km',
    products: [
      { name: 'Castrol EDGE 5W-30 LL', note: 'Recomendado' },
      { name: 'Castrol EDGE 0W-30 LL' },
    ],
  };

  it('v: 1 antiguo: el primero recomendado, sin id y sin la nota «Recomendado»', () => {
    const out = readStoredComponents({ v: 1, components: [legacyEngine] });
    expect(out).toEqual([
      {
        kind: 'ENGINE_OIL',
        label: 'Motor',
        capacityText: '5,2 L',
        capacityL: 5.2,
        notes: ['Código: X'],
        interval: 'Cada 30.000 km',
        products: [
          { name: 'Castrol EDGE 5W-30 LL', role: 'RECOMMENDED' },
          { name: 'Castrol EDGE 0W-30 LL', role: 'ALTERNATIVE' },
        ],
      },
    ]);
  });

  it('v: 1 de IADA conserva sus notas de producto (solo se quita «Recomendado»)', () => {
    const [out] = readStoredComponents({
      v: 1,
      components: [
        {
          ...legacyEngine,
          products: [{ name: 'ALTIOR 5W30', note: 'todo clima' }],
        },
      ],
    });
    expect(out.products).toEqual([
      { name: 'ALTIOR 5W30', note: 'todo clima', role: 'RECOMMENDED' },
    ]);
  });

  it('v: 2 se lee tal cual, con id, rol e imagen', () => {
    const product = {
      name: 'ELF EVOLUTION',
      productId: '5282dfa97a068e4f54cc6020f8db8686',
      role: 'RECOMMENDED',
      imageUrl: 'https://total-cdn.example.com/x.jpg',
    };
    const [out] = readStoredComponents({
      v: 2,
      components: [{ ...legacyEngine, products: [product] }],
    });
    expect(out.products).toEqual([product]);
  });

  it('v: 2 con la nota «Recomendado» en un producto la respeta (no es legado)', () => {
    const [out] = readStoredComponents({
      v: 2,
      components: [
        { ...legacyEngine, products: [{ name: 'X', note: 'Recomendado' }] },
      ],
    });
    expect(out.products[0].note).toBe('Recomendado');
  });

  it('un data raro no rompe: sin components, tipos erróneos o kind desconocido', () => {
    expect(readStoredComponents(null)).toEqual([]);
    expect(readStoredComponents('x')).toEqual([]);
    expect(readStoredComponents({ v: 1 })).toEqual([]);
    expect(readStoredComponents({ components: 'x' })).toEqual([]);
    const out = readStoredComponents({
      components: [
        null,
        42,
        {
          kind: 'HACK',
          label: '<script>x</script>Caja',
          capacityText: 7,
          capacityL: 'NaN',
          notes: 'no-array',
          products: [null, { name: 3 }, { name: 'P', imageUrl: 5 }],
        },
      ],
    });
    expect(out).toEqual([
      {
        kind: 'OTHER',
        label: 'Caja',
        capacityText: '',
        notes: [],
        products: [{ name: 'P', role: 'RECOMMENDED' }],
      },
    ]);
  });
});
