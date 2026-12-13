import { replaceSpokenPhones } from '../../assistant/lib/spoken-phone';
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

describe('tokenizePersonalData · [NOMBRE_n]', () => {
  const tokenizeName = (input: string) => tokenizePersonalData(input);

  it.each([
    [
      'a nombre de Luis',
      'cambio de aceite a nombre de Luis',
      'cambio de aceite a nombre de [NOMBRE_1]',
      'Luis',
    ],
    [
      'nombre y apellidos',
      'a nombre de Luis García Pérez, teléfono',
      'a nombre de [NOMBRE_1], teléfono',
      'Luis García Pérez',
    ],
    [
      'con "de" y "de la"',
      'a nombre de María de la Fuente López',
      'a nombre de [NOMBRE_1]',
      'María de la Fuente López',
    ],
    [
      'con "del"',
      'cliente Juan del Río.',
      'cliente [NOMBRE_1].',
      'Juan del Río',
    ],
    [
      'minúsculas con disparador fuerte',
      'a nombre de luis garcía teléfono',
      'a nombre de [NOMBRE_1] teléfono',
      'luis garcía',
    ],
    [
      'cliente en minúsculas',
      'el cliente pedro martínez viene el lunes',
      'el cliente [NOMBRE_1] viene el lunes',
      'pedro martínez',
    ],
    [
      'del cliente',
      'ficha del cliente Ana Ruiz',
      'ficha del cliente [NOMBRE_1]',
      'Ana Ruiz',
    ],
    ['se llama', 'se llama Carmen', 'se llama [NOMBRE_1]', 'Carmen'],
    ['contacto', 'contacto: Jose Luis', 'contacto: [NOMBRE_1]', 'Jose Luis'],
    [
      '"para" con mayúscula',
      'cita para Luis García, cambio de aceite',
      'cita para [NOMBRE_1], cambio de aceite',
      'Luis García',
    ],
    [
      'corta en un día',
      'a nombre de Luis el jueves',
      'a nombre de [NOMBRE_1] el jueves',
      'Luis',
    ],
    [
      'corta en "para"',
      'a nombre de Luis para mañana',
      'a nombre de [NOMBRE_1] para mañana',
      'Luis',
    ],
    [
      'máximo cuatro palabras',
      'a nombre de Ana María López García Pérez',
      'a nombre de [NOMBRE_1] Pérez',
      'Ana María López García',
    ],
    [
      'apellido con apóstrofo o guion',
      "a nombre de Pedro O'Neil-Ruiz",
      'a nombre de [NOMBRE_1]',
      "Pedro O'Neil-Ruiz",
    ],
    [
      'de parte de',
      'llama de parte de Marta Ruiz',
      'llama de parte de [NOMBRE_1]',
      'Marta Ruiz',
    ],
    [
      'de parte de, minúsculas',
      'viene de parte de luis',
      'viene de parte de [NOMBRE_1]',
      'luis',
    ],
    [
      'señor',
      'ha venido el señor Pérez por el coche',
      'ha venido el señor [NOMBRE_1] por el coche',
      'Pérez',
    ],
    [
      'señora',
      'la señora López García quiere cita',
      'la señora [NOMBRE_1] quiere cita',
      'López García',
    ],
    [
      'don',
      'don Antonio viene el lunes',
      'don [NOMBRE_1] viene el lunes',
      'Antonio',
    ],
    ['doña', 'cita para doña Carmen', 'cita para doña [NOMBRE_1]', 'Carmen'],
    [
      'apunta a (mayúscula)',
      'apunta a Luis García para el jueves',
      'apunta a [NOMBRE_1] para el jueves',
      'Luis García',
    ],
    [
      'llamar a (mayúscula)',
      'hay que llamar a Pedro mañana',
      'hay que llamar a [NOMBRE_1] mañana',
      'Pedro',
    ],
    // T-0062: los positivos siguen funcionando junto a la detección de negaciones.
    [
      'cliente se llama',
      'el cliente se llama Juan Pérez',
      'el cliente se llama [NOMBRE_1]',
      'Juan Pérez',
    ],
    [
      'cliente Pepe',
      'cliente Pepe, cambio de aceite',
      'cliente [NOMBRE_1], cambio de aceite',
      'Pepe',
    ],
    [
      'a nombre de María',
      'a nombre de María',
      'a nombre de [NOMBRE_1]',
      'María',
    ],
    ['para Luis', 'cita para Luis', 'cita para [NOMBRE_1]', 'Luis'],
    [
      'negación lejos del disparador',
      'no tengo los datos del cliente Juan',
      'no tengo los datos del cliente [NOMBRE_1]',
      'Juan',
    ],
  ])('detecta: %s', (_n, input, expected, name) => {
    const { text, map } = tokenizeName(input);
    expect(text).toBe(expected);
    expect(map['[NOMBRE_1]']).toBe(name);
    expect(reinjectPersonalData(text, map)).toBe(input);
  });

  it.each([
    'cita para el jueves',
    'cita para la 1234 BCD',
    'cambio de aceite para mañana',
    'para cambio de aceite',
    'Para fichaje',
    'para el fichaje.',
    'para Mañana a las diez',
    'para Jueves',
    'para Seat Ibiza',
    'revisión para Ford Focus',
    'para dos horas',
    'para Cambio de pastillas',
    'cliente nuevo',
    'es cliente habitual del taller',
    'contacto con el proveedor',
    'se llama la atención',
    'a nombre de la empresa',
    'a nombre de [TELEFONO_1]',
    'para qué sirve esto',
    'apunta a las diez',
    'apunta a mañana',
    'llamar a Seat Ibiza',
    'llamar a mañana por la tarde',
    'llamar a la tienda',
    'don',
    'el señor de la tienda',
    'de parte de la empresa',
    'golpe de parte de atrás',
    'ruido de parte de delante',
    'cliente',
    'a nombre de',
    '',
    // T-0062: el cliente negado o sin asignar no es un nombre.
    'No tengo cliente asignado y el trabajo es revisar los frenos',
    'no tengo cliente asignado',
    'sin cliente asignado',
    'sin cliente, cambio de aceite',
    'no hay cliente todavía',
    'no hay ningún cliente',
    'no tengo ningún cliente asignado',
    'ningún cliente asignado',
    'ninguna cliente',
    'todavía no tengo cliente asignado',
    'aún no tengo cliente asignado',
    'cliente sin asignar',
    'cliente asignado ninguno',
    'cliente desconocido',
    'el cliente no lo sé',
    'sin contacto asignado',
    'no tiene cliente asignado',
  ])('no toca: %p', (input) => {
    const { text, map } = tokenizeName(input);
    expect(text.replace(/\[MATRICULA_1\]/, '1234 BCD')).toBe(input);
    expect(Object.keys(map).filter((k) => k.startsWith('[NOMBRE'))).toEqual([]);
  });

  it('el mismo nombre repetido usa el mismo marcador; nombres distintos, otro', () => {
    const { text, map } = tokenizeName(
      'a nombre de Luis, y cliente luis; contacto Ana',
    );
    expect(text).toBe(
      'a nombre de [NOMBRE_1], y cliente [NOMBRE_1]; contacto [NOMBRE_2]',
    );
    expect(map['[NOMBRE_2]']).toBe('Ana');
  });

  it('la frase del asistente no deja nombre, teléfono ni matrícula', () => {
    const input =
      'cita para la 1234 BCD el jueves a las 10, cambio de aceite, a nombre de Luis, teléfono 600 12 34 56';
    const { text, map } = tokenizeName(input);
    expect(text).toBe(
      'cita para la [MATRICULA_1] el jueves a las 10, cambio de aceite, a nombre de [NOMBRE_1], teléfono [TELEFONO_1]',
    );
    for (const secret of ['Luis', '600', '12 34 56', '1234']) {
      expect(text).not.toContain(secret);
    }
    expect(reinjectPersonalData(text, map)).toBe(input);
  });

  it('con el teléfono dicho en palabras (tras replaceSpokenPhones) tampoco', () => {
    const spoken =
      'cita para la 1234 BCD el jueves a las 10, cambio de aceite, a nombre de Luis, teléfono seiscientos doce treinta y cuatro cincuenta y seis';
    const { text, map } = tokenizeName(replaceSpokenPhones(spoken));
    expect(text).toBe(
      'cita para la [MATRICULA_1] el jueves a las 10, cambio de aceite, a nombre de [NOMBRE_1], teléfono [TELEFONO_1]',
    );
    for (const secret of [
      'Luis',
      '600',
      '123456',
      '1234',
      'seiscientos',
      'cincuenta',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(map['[TELEFONO_1]']).toBe('600123456');
  });

  it('la frase de producción (T-0062) solo tokeniza la matrícula', () => {
    const input =
      'Crear una orden de reparación a la matrícula 7874JZV. No tengo cliente asignado y el trabajo es revisar los frenos';
    const { text, map } = tokenizeName(input);
    expect(text).toBe(
      'Crear una orden de reparación a la matrícula [MATRICULA_1]. No tengo cliente asignado y el trabajo es revisar los frenos',
    );
    expect(Object.keys(map)).toEqual(['[MATRICULA_1]']);
  });

  it('un nombre dicho sin disparador no se detecta (riesgo residual conocido)', () => {
    expect(tokenizeName('pásale el coche a Luis García el jueves').text).toBe(
      'pásale el coche a Luis García el jueves',
    );
  });
});
