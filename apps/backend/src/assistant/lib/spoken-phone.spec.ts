import { tokenizePersonalData } from '../../estimations/lib/job-text';
import { replaceSpokenPhones } from './spoken-phone';

describe('replaceSpokenPhones', () => {
  it.each([
    [
      'centenas y pares (600 12 34 56)',
      'teléfono seiscientos doce treinta y cuatro cincuenta y seis',
      'teléfono 600123456',
    ],
    [
      'centenas en lectura aditiva (612 34 56 78)',
      'teléfono seiscientos doce treinta y cuatro cincuenta y seis setenta y ocho',
      'teléfono 612345678',
    ],
    [
      'cifra a cifra',
      'llámale al seis cero cero uno dos tres cuatro cinco seis',
      'llámale al 600123456',
    ],
    [
      'mezcla con cifras',
      'tel 600 doce 34 56 y listo',
      'tel 600123456 y listo',
    ],
    [
      'cifra y palabras',
      'es el 6 cero cero doce treinta y cuatro cincuenta y seis',
      'es el 600123456',
    ],
    [
      'con más treinta y cuatro',
      'más treinta y cuatro seiscientos doce treinta y cuatro cincuenta y seis',
      '+34600123456',
    ],
    [
      'con más treinta y cuatro y cifra a cifra',
      'más treinta y cuatro seis uno dos tres cuatro cinco seis siete ocho',
      '+34612345678',
    ],
    [
      'con cero cero treinta y cuatro',
      'cero cero treinta y cuatro seis uno dos tres cuatro cinco seis siete ocho',
      '0034612345678',
    ],
    [
      'fijo que empieza por 9',
      'nueve uno dos tres cuatro cinco seis siete ocho',
      '912345678',
    ],
    [
      'veintitantos',
      'seis veinte veintiuno veintidós treinta y tres',
      '620212233',
    ],
    [
      'mayúsculas, tildes y punto final',
      'Seiscientos Doce Treinta y Cuatro Cincuenta y Seis.',
      '600123456.',
    ],
    [
      'detrás de una hora dicha',
      'a las diez, seis cero cero uno dos tres cuatro cinco seis',
      'a las diez, 600123456',
    ],
    [
      'pegado a la hora',
      'a las diez seis cero cero uno dos tres cuatro cinco seis',
      'a las diez 600123456',
    ],
    [
      'en la frase completa del prompt',
      'cita para la 1234 BCD el jueves a las diez, cambio de aceite, a nombre de Luis, teléfono seiscientos doce treinta y cuatro cincuenta y seis',
      'cita para la 1234 BCD el jueves a las diez, cambio de aceite, a nombre de Luis, teléfono 600123456',
    ],
  ])('convierte: %s', (_n, input, expected) => {
    expect(replaceSpokenPhones(input)).toBe(expected);
  });

  it.each([
    'treinta minutos',
    'a las diez',
    'dos litros de aceite',
    'cita para la 1234 BCD el jueves a las 10',
    'uno dos tres cuatro be ce de',
    'mil doscientos treinta y cuatro be de',
    'seiscientos euros',
    'seis cero cero',
    'dame seiscientos doce treinta y cuatro',
    'el 600 12 34 56', // ya con cifras: lo detecta la tokenización normal
    'más treinta y cuatro cinco',
    'cinco seis siete ocho nueve cero uno dos tres', // 9 cifras pero empieza por 5
    'seis uno dos tres cuatro cinco seis siete ocho nueve', // 10 cifras
    'cambia dos filtros, cuatro bujías y seis tornillos',
    'ciento veinte mil kilómetros',
    '',
  ])('deja intacto: %p', (input) => {
    expect(replaceSpokenPhones(input)).toBe(input);
  });

  it('una coma corta la secuencia', () => {
    const input = 'seis cero cero, uno dos tres, cuatro cinco seis';
    expect(replaceSpokenPhones(input)).toBe(input);
  });

  it('convierte varios teléfonos en el mismo texto', () => {
    expect(
      replaceSpokenPhones(
        'el seis uno dos tres cuatro cinco seis siete ocho o el nueve uno dos tres cuatro cinco seis siete ocho',
      ),
    ).toBe('el 612345678 o el 912345678');
  });

  it('el resultado lo tokeniza tokenizePersonalData como teléfono', () => {
    const { text, map } = tokenizePersonalData(
      replaceSpokenPhones(
        'cambio de aceite, teléfono seiscientos doce treinta y cuatro cincuenta y seis setenta y ocho, mañana',
      ),
    );
    expect(text).toBe('cambio de aceite, teléfono [TELEFONO_1], mañana');
    expect(map['[TELEFONO_1]']).toBe('612345678');
  });
});
