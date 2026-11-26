import { normalizeTaxId } from './lock-client';

describe('normalizeTaxId', () => {
  it('quita separadores y pasa a mayúsculas', () => {
    expect(normalizeTaxId(' b-12.345 678 ')).toBe('B12345678');
  });
  it('vacío o nulo -> null', () => {
    expect(normalizeTaxId(' - ')).toBeNull();
    expect(normalizeTaxId(null)).toBeNull();
    expect(normalizeTaxId(undefined)).toBeNull();
  });
});
