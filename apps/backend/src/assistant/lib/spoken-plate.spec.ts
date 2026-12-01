import {
  extractPlate,
  formatPlate,
  normalizePlate,
  plateContainsDigits,
  platesEqual,
} from './spoken-plate';

describe('extractPlate', () => {
  it.each([
    ['1234 BCD', '1234BCD'],
    ['1234bcd', '1234BCD'],
    ['1234-bcd', '1234BCD'],
    ['empieza fichaje en la 1234 BCD', '1234BCD'],
    ['uno dos tres cuatro be ce de', '1234BCD'],
    ['Uno, dos, tres, cuatro... BE, CE, DE.', '1234BCD'],
    ['mil doscientos treinta y cuatro be ce de', '1234BCD'],
    ['mil doscientos treinta y cuatro bcd', '1234BCD'],
    ['doce treinta y cuatro be ce de', '1234BCD'],
    ['uno dos treinta y cuatro efe ge hache', '1234FGH'],
    ['cinco mil seiscientos setenta y ocho jota ka ele', '5678JKL'],
    ['mil veinticuatro erre ese te', '1024RST'],
    ['cero cero cero uno eme eme eme', '0001MMM'],
    [
      'uno dos tres cuatro be de barcelona ce de casa de de dinamarca',
      '1234BCD',
    ],
    ['uno dos tres cuatro uve doble equis zeta', '1234WXZ'],
    ['9876 pe erre ese', '9876PRS'],
    ['M 1234 AB', 'M1234AB'],
    ['M-1234-AB', 'M1234AB'],
    ['m1234ab', 'M1234AB'],
    ['eme uno dos tres cuatro a be', 'M1234AB'],
    ['eme uno dos tres cuatro be', 'M1234B'],
    ['bi mil doscientos treinta y cuatro ce', 'BI1234C'],
  ])('reconoce %j', (text, expected) => {
    expect(extractPlate(text).plate).toBe(expected);
  });

  it.each([
    ['la del 1234', '1234'],
    ['empieza fichaje en la del mil doscientos treinta y cuatro', '1234'],
    ['la 1234 be ce', '1234'],
    ['para fichaje', null],
    ['hola que tal', null],
    ['necesito 12 piezas', null],
    ['de 1234 la', '1234'],
    ['1234 aeiou', '1234'],
  ])('solo dígitos o nada: %j', (text, digits) => {
    const result = extractPlate(text);
    expect(result.plate).toBeNull();
    expect(result.digits).toBe(digits);
  });

  it('no inventa una matrícula con vocales o Q en el formato actual', () => {
    expect(extractPlate('1234 abc').plate).toBeNull();
    expect(extractPlate('1234 qrs').plate).toBeNull();
  });
});

describe('normalizePlate y comparación', () => {
  it('normaliza mayúsculas, espacios, guiones y tildes', () => {
    expect(normalizePlate(' 1234-bcd ')).toBe('1234BCD');
    expect(normalizePlate('m 1234 ab')).toBe('M1234AB');
    expect(normalizePlate(null)).toBe('');
  });
  it('compara normalizando los dos lados', () => {
    expect(platesEqual('1234 BCD', '1234bcd')).toBe(true);
    expect(platesEqual('M-1234-AB', 'm1234ab')).toBe(true);
    expect(platesEqual('1234 BCD', '1234 BCF')).toBe(false);
    expect(platesEqual('', '')).toBe(false);
  });
  it('coincidencia parcial por dígitos', () => {
    expect(plateContainsDigits('1234 BCD', '1234')).toBe(true);
    expect(plateContainsDigits('M 1234 AB', '1234')).toBe(true);
    expect(plateContainsDigits('5678 FGH', '1234')).toBe(false);
    expect(plateContainsDigits(null, '1234')).toBe(false);
  });
  it('formatea para mensajes', () => {
    expect(formatPlate('1234BCD')).toBe('1234 BCD');
    expect(formatPlate('m1234ab')).toBe('M 1234 AB');
  });
});
