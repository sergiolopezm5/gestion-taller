import { FluidComponent } from './fluid-profile.types';
import {
  cleanText,
  finalizeComponents,
  MAX_COMPONENTS,
  MAX_NOTES,
  MAX_PRODUCTS,
  MAX_TEXT_LENGTH,
} from './text';

const base = (over: Partial<FluidComponent> = {}): FluidComponent => ({
  kind: 'OTHER',
  label: 'X',
  capacityText: '1 L',
  notes: [],
  products: [],
  ...over,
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
