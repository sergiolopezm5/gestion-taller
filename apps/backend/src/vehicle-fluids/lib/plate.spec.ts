import { isSpanishPlate, normalizeFluidPlate } from './plate';

describe('matrícula de fluidos', () => {
  it('normaliza a mayúsculas y solo A-Z0-9', () => {
    expect(normalizeFluidPlate(' 1234-bcd ')).toBe('1234BCD');
    expect(normalizeFluidPlate('m 1234 ab')).toBe('M1234AB');
    expect(normalizeFluidPlate('../1234BCD?x=1')).toBe('1234BCDX1');
  });
  it.each(['1234BCD', '5502NCV', 'M1234AB', 'GC1234', 'B1234'])(
    '%s es española',
    (plate) => expect(isSpanishPlate(plate)).toBe(true),
  );
  it.each([
    '',
    '1234AEI',
    '12345BCD',
    'ABC',
    '1234BC',
    'MMM1234AB',
    '1234BCDE',
  ])('"%s" no lo es', (plate) => expect(isSpanishPlate(plate)).toBe(false));
});
