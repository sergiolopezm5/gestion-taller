import { convertQuantity } from './unit-conversion';

describe('convertQuantity', () => {
  const cases: [number, any, any, number | 'MAGNITUDE' | 'DECIMALS'][] = [
    [500, 'ml', 'L', 0.5],
    [2, 'kg', 'g', 2000],
    [25, 'cl', 'L', 0.25],
    [1, 'L', 'ud', 'MAGNITUDE'],
    [1, 'ud', 'L', 'MAGNITUDE'],
    [1, 'kg', 'L', 'MAGNITUDE'],
    [3, 'L', 'L', 3],
    [3, 'ud', 'ud', 3],
    [1, 'ml', 'L', 0.001],
    [0.5, 'g', 'kg', 'DECIMALS'],
    [1.5, 'L', 'ml', 1500],
    [250, 'cm', 'm', 2.5],
    [30, 'mm', 'cm', 3],
    [7, 'mm', 'm', 0.007],
    [0.1, 'ml', 'L', 'DECIMALS'],
    [0.3, 'L', 'ml', 300],
  ];
  it.each(cases)('%s %s → %s = %s', (q, from, to, expected) => {
    const out = convertQuantity(q, from, to);
    if (typeof expected === 'number')
      expect(out).toEqual({ ok: true, quantity: expected, reason: null });
    else expect(out).toEqual({ ok: false, quantity: null, reason: expected });
  });
});

describe('convertQuantity: cantidades por debajo de la precisión de la línea', () => {
  // La línea de material guarda 3 decimales: 0,0004 ml no puede convertirse en «0 L» y darse por buena.
  it.each([
    [0.0004, 'ml', 'L'],
    [0.0001, 'g', 'kg'],
  ] as const)('%s %s → %s no devuelve una cantidad 0 válida', (q, from, to) => {
    const out = convertQuantity(q, from, to);
    expect(out.ok && out.quantity === 0).toBe(false);
  });
});

describe('convertQuantity: tope de la línea tras convertir', () => {
  it('20 L → ml (20000) supera 9999 y no se convierte', () => {
    expect(convertQuantity(20, 'L', 'ml')).toEqual({
      ok: false,
      quantity: null,
      reason: 'RANGE',
    });
  });
  it('9,999 L → ml (9999) sí cabe', () => {
    expect(convertQuantity(9.999, 'L', 'ml')).toEqual({
      ok: true,
      quantity: 9999,
      reason: null,
    });
  });
});
