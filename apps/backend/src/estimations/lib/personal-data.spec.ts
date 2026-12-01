import {
  isPersonalDataMarker,
  reinjectPersonalData,
  tokenizePersonalData,
} from './job-text';

describe('tokenizePersonalData', () => {
  it('tokeniza matrículas actuales y provinciales y reinyecta', () => {
    const input = 'Coche 1234 BCD y también M-1234-AB, otra vez 1234BCD';
    const { text, map } = tokenizePersonalData(input);
    expect(text).toBe(
      'Coche [MATRICULA_1] y también [MATRICULA_2], otra vez [MATRICULA_1]',
    );
    expect(text).not.toMatch(/1234/);
    expect(reinjectPersonalData(text, map).replace(/\s|-/g, '')).toBe(
      input.replace(/\s|-/g, ''),
    );
    expect(map['[MATRICULA_2]']).toBe('M-1234-AB');
  });

  it('tokeniza teléfonos con y sin prefijo o espacios', () => {
    const { text, map } = tokenizePersonalData(
      'Llama al 600 123 456 o al +34 611223344 o 600123456 ya',
    );
    expect(text).toBe(
      'Llama al [TELEFONO_1] o al [TELEFONO_2] o [TELEFONO_1] ya',
    );
    expect(text).not.toMatch(/\d{6}/);
    expect(map['[TELEFONO_1]']).toBe('600 123 456');
    expect(reinjectPersonalData(text, map)).toContain('+34 611223344');
  });

  it('tokeniza correos y varios del mismo tipo', () => {
    const { text, map } = tokenizePersonalData(
      'a@b.com, c.d+x@mail.es y a@b.com',
    );
    expect(text).toBe('[CORREO_1], [CORREO_2] y [CORREO_1]');
    expect(text).not.toContain('@');
    expect(reinjectPersonalData(text, map)).toBe(
      'a@b.com, c.d+x@mail.es y a@b.com',
    );
  });

  it('mezcla de tipos, reinyecta y es repetible (lastIndex)', () => {
    const input = 'Matrícula 5678 KLM, tel 622 333 444, correo x@y.es';
    for (let i = 0; i < 3; i++) {
      const { text, map } = tokenizePersonalData(input);
      expect(text).toBe(
        'Matrícula [MATRICULA_1], tel [TELEFONO_1], correo [CORREO_1]',
      );
      expect(reinjectPersonalData(text, map)).toBe(input);
    }
  });

  it('deja intacto el texto sin datos y los marcadores desconocidos', () => {
    const { text, map } = tokenizePersonalData('Cambio de aceite');
    expect(text).toBe('Cambio de aceite');
    expect(reinjectPersonalData('[MATRICULA_9]', map)).toBe('[MATRICULA_9]');
  });

  it('isPersonalDataMarker', () => {
    const { map } = tokenizePersonalData('1234 BCD');
    expect(isPersonalDataMarker('[MATRICULA_1]', map)).toBe(true);
    expect(isPersonalDataMarker('[MATRICULA_2]', map)).toBe(false);
    expect(isPersonalDataMarker('1234 BCD', map)).toBe(false);
  });
});

describe('tokenizePersonalData: separadores y DNI/NIE', () => {
  it('teléfonos con puntos, paréntesis y guiones, y DNI/NIE', () => {
    const { text, map } = tokenizePersonalData(
      'a 600.123.456, (600) 12 34 56, +34 600-12-34-56, 12345678Z y X1234567L',
    );
    expect(text).not.toMatch(/\d{4}/);
    expect(text).toContain('[DNI_1]');
    expect(text).toContain('[DNI_2]');
    expect(map['[DNI_2]']).toBe('X1234567L');
    expect(reinjectPersonalData(text, map)).toContain('12345678Z');
  });
});
