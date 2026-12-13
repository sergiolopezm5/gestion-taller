import {
  extractPlate,
  formatPlate,
  normalizePlate,
  plateContainsDigits,
  platesEqual,
  replaceSpokenPlates,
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

describe('replaceSpokenPlates', () => {
  it.each([
    [
      'apunta hora y media a la uno dos tres cuatro be ce de por el embrague',
      'apunta hora y media a la 1234 BCD por el embrague',
    ],
    [
      'mil doscientos treinta y cuatro be de Barcelona ce de casa de de dinamarca y aceite',
      '1234 BCD y aceite',
    ],
    ['Uno, dos, tres, cuatro... BE, CE, DE. Gracias', '1234 BCD. Gracias'],
    ['en la M-1234-AB cambio de aceite', 'en la M 1234 AB cambio de aceite'],
    ['eme uno dos tres cuatro a be freno', 'M 1234 AB freno'],
    ['la 1234bcd y la 5678jkl', 'la 1234 BCD y la 5678 JKL'],
  ])('sustituye en %j', (text, expected) => {
    expect(replaceSpokenPlates(text)).toBe(expected);
  });

  it('deja igual lo que no es una matrícula completa', () => {
    for (const text of [
      'la del 1234 por el embrague',
      'cuatro litros de aceite',
      'hola que tal',
    ])
      expect(replaceSpokenPlates(text)).toBe(text);
  });
});

describe('«un» + dígitos (Safari transcribe 1234 como «un 234»)', () => {
  it('reconoce «un 234 BCD» como 1234BCD', () => {
    expect(extractPlate('un 234 BCD').plate).toBe('1234BCD');
    expect(
      extractPlate('ficha en la matrícula Un 234 bcd por favor').plate,
    ).toBe('1234BCD');
    expect(extractPlate('un 234 be ce de').plate).toBe('1234BCD');
  });

  it('replaceSpokenPlates la sustituye entera', () => {
    expect(replaceSpokenPlates('ficha en un 234 BCD ahora')).toBe(
      'ficha en 1234 BCD ahora',
    );
  });

  it('no hay falsos positivos en frases de cantidad', () => {
    for (const text of [
      'un 2 de aceite',
      'un 234 de tornillos',
      'ponle un 234 euros',
      'un 234 BCDE',
      'un 234',
    ])
      expect(extractPlate(text).plate).toBeNull();
    expect(replaceSpokenPlates('un 234 de tornillos')).toBe(
      'un 234 de tornillos',
    );
  });
});
