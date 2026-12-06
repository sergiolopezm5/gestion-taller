import {
  locateDays,
  locateTimes,
  sameSpokenDay,
  sameSpokenTime,
} from './spoken-date';
import { locateEmails } from './spoken-email';
import { locateDurations, locateQuantities } from './spoken-amount';
import { locatePhones } from './spoken-phone';
import {
  locatePlates,
  replaceSpokenPlates,
  extractPlate,
} from './spoken-plate';
import { locateStatusVerbs } from './spoken-status';

const slice = (text: string, a: { start: number; end: number }) =>
  text.slice(a.start, a.end);

describe('locatePlates', () => {
  it.each([
    ['cambio de aceite a la 1234 BCD por favor', '1234BCD', '1234 BCD'],
    [
      'frenos a la uno dos tres cuatro be ce de ahora',
      '1234BCD',
      'uno dos tres cuatro be ce de',
    ],
    ['ficha en la un 234 BCD ya', '1234BCD', 'un 234 BCD'],
    ['el coche M 1234 AB entra hoy', 'M1234AB', 'M 1234 AB'],
  ])('«%s» → %s', (text, plate, said) => {
    const [found] = locatePlates(text);
    expect(found.plate).toBe(plate);
    expect(slice(text, found)).toBe(said);
  });

  it('da la misma matrícula que extractPlate y respeta el límite de replaceSpokenPlates', () => {
    const text = 'ficha en la 1234 BCD y luego la 5678 FGH';
    expect(locatePlates(text).map((p) => p.plate)).toEqual([
      '1234BCD',
      '5678FGH',
    ]);
    expect(extractPlate(text).plate).toBe('1234BCD');
    expect(replaceSpokenPlates(text)).toBe(text);
  });

  it.each([
    'cambia la referencia 5W30 de 4 litros',
    'neumáticos 205 55 R16 delanteros',
    'pastillas 1234 de la marca',
    'el seat ibiza de 2018 a las 10',
  ])('sin falsos positivos: «%s»', (text) => {
    expect(locatePlates(text)).toEqual([]);
  });
});

describe('locatePlates · referencias de pieza, modelos y neumáticos (D-178, SEC-31)', () => {
  it.each([
    'cambia el filtro referencia 0986 AF 123 del Golf',
    'aceite 10W40 4 litros y filtro 5W30',
    'neumáticos 205/55 R16 91V delanteros',
    'llantas de 17 pulgadas 225 45 R17',
    'Peugeot 308 de 2015 con 1.6 HDi 110 CV',
    'Renault Clio 1.5 dCi 90 a las 10',
    'pastillas ref 1234 567 y discos 2 unidades',
    'pon 2 bujías NGK y 4 tornillos M10',
    'bombilla H7 55W y fusible 15A',
    'cita el lunes a las 9 con 30 minutos',
  ])('sin falsos positivos: «%s»', (text) => {
    expect(locatePlates(text)).toEqual([]);
  });

  it('una matrícula dictada con palabras de aclaración abarca todo lo dicho', () => {
    const text =
      'ficha en la 1234 be de barcelona ce de casa de de dinamarca ya';
    const [found] = locatePlates(text);
    expect(found.plate).toBe('1234BCD');
    expect(slice(text, found)).toBe(
      '1234 be de barcelona ce de casa de de dinamarca',
    );
  });

  it('dos matrículas en la frase se localizan por separado y sin solape', () => {
    const text = 'pasa de la 1234 BCD a la 5678 FGH';
    const found = locatePlates(text);
    expect(found.map((p) => slice(text, p))).toEqual(['1234 BCD', '5678 FGH']);
    expect(found[0].end).toBeLessThanOrEqual(found[1].start);
  });
});

describe('locatePhones', () => {
  it('teléfono dictado con palabras', () => {
    const text =
      'a nombre de Luis teléfono seis cero cero uno dos tres cuatro cinco seis ya';
    const [phone] = locatePhones(text);
    expect(phone.digits).toBe('600123456');
    expect(slice(text, phone)).toBe(
      'seis cero cero uno dos tres cuatro cinco seis',
    );
  });

  it('segunda lectura (aditiva) si la primera no da teléfono', () => {
    const text =
      'llámale al seiscientos doce treinta y cuatro cincuenta y seis setenta y ocho';
    const [phone] = locatePhones(text);
    expect(phone.digits).toBe('612345678');
    expect(slice(text, phone)).toMatch(/^seiscientos doce/);
  });

  it('teléfono escrito con separadores, sin el espacio final', () => {
    const text = 'teléfono 600 123 456 y cambio de aceite';
    const [phone] = locatePhones(text);
    expect(phone.digits).toBe('600123456');
    expect(slice(text, phone)).toBe('600 123 456');
  });

  it('una hora, una cantidad o una matrícula no son un teléfono', () => {
    expect(locatePhones('a las diez, dos litros, 1234 BCD')).toEqual([]);
  });
});

describe('locateEmails', () => {
  it('dictado y escrito', () => {
    const a = 'mándalo a juan arroba gmail punto com gracias';
    const [first] = locateEmails(a);
    expect(a.slice(first[0], first[1])).toBe('juan arroba gmail punto com');
    const b = 'escribe a ana@taller.es ya';
    const [second] = locateEmails(b);
    expect(b.slice(second[0], second[1])).toBe('ana@taller.es');
  });
});

describe('locateDays', () => {
  it.each([
    [
      'dame cita el lunes por la mañana',
      'lunes',
      { kind: 'WEEKDAY', weekday: 1 },
    ],
    ['apúntalo el miércoles', 'miércoles', { kind: 'WEEKDAY', weekday: 3 }],
    ['para mañana a las 9', 'mañana', { kind: 'TOMORROW' }],
    ['pasado mañana a las 9', 'pasado mañana', { kind: 'DAY_AFTER' }],
    ['hoy mismo', 'hoy', { kind: 'TODAY' }],
    [
      'el 15 de enero por la mañana',
      '15 de enero',
      { kind: 'DATE', date: '15-01' },
    ],
    ['el quince de enero', 'quince de enero', { kind: 'DATE', date: '15-01' }],
    ['la semana que viene', 'la semana que viene', { kind: 'NEXT_WEEK' }],
  ])('«%s»', (text, said, day) => {
    const [found] = locateDays(text);
    expect(slice(text, found)).toBe(said);
    expect(found.day).toEqual(day);
  });

  it('«por la mañana» no es el día de mañana', () => {
    expect(locateDays('el viernes por la mañana')).toHaveLength(1);
    expect(locateDays('esta mañana a las 9')).toEqual([]);
  });

  it('«mañana por la mañana» solo da una vez el día', () => {
    const text = 'mañana por la mañana';
    const found = locateDays(text);
    expect(found).toHaveLength(1);
    expect(slice(text, found[0])).toBe('mañana');
  });

  it('una fecha imposible no es un día', () => {
    expect(locateDays('el 31 de febrero')).toEqual([]);
  });

  it('sameSpokenDay compara tipo y valor', () => {
    expect(
      sameSpokenDay(
        { kind: 'WEEKDAY', weekday: 1 },
        { kind: 'WEEKDAY', weekday: 1 },
      ),
    ).toBe(true);
    expect(
      sameSpokenDay(
        { kind: 'WEEKDAY', weekday: 1 },
        { kind: 'WEEKDAY', weekday: 2 },
      ),
    ).toBe(false);
    expect(sameSpokenDay({ kind: 'TODAY' }, { kind: 'TOMORROW' })).toBe(false);
  });
});

describe('locateTimes', () => {
  it.each([
    ['el lunes a las 9 de la mañana', 'a las 9 de la mañana', '09:00', 'AM'],
    ['a las 5 de la tarde', 'a las 5 de la tarde', '05:00', 'PM'],
    ['a las 9:30', 'a las 9:30', '09:30', 'ANY'],
    ['a las 9 y media', 'a las 9 y media', '09:30', 'ANY'],
    ['a las nueve y cuarto', 'a las nueve y cuarto', '09:15', 'ANY'],
    ['a las 10 menos cuarto', 'a las 10 menos cuarto', '09:45', 'ANY'],
    ['a la una', 'a la una', '01:00', 'ANY'],
    ['mañana a las 17:00 por favor', 'a las 17:00', '17:00', 'ANY'],
    ['cita 17:30 mañana', '17:30', '17:30', 'ANY'],
  ])('«%s»', (text, said, time, partOfDay) => {
    const [found] = locateTimes(text);
    expect(slice(text, found)).toBe(said);
    expect(found.time).toBe(time);
    expect(found.partOfDay).toBe(partOfDay);
  });

  it('una cifra suelta no es una hora', () => {
    expect(locateTimes('ponle las 2 pastillas y 4 litros')).toEqual([]);
  });

  it('sameSpokenTime tolera 24 h frente a mañana/tarde', () => {
    expect(sameSpokenTime('05:00', '05:00')).toBe(true);
    expect(sameSpokenTime('17:00', '05:00')).toBe(true);
    expect(sameSpokenTime('09:00', '05:00')).toBe(false);
    expect(sameSpokenTime('09:30', '09:00')).toBe(false);
  });
});

describe('locateDurations', () => {
  it.each([
    ['tres horas de embrague', 'tres horas', 180],
    ['media hora de frenos', 'media hora', 30],
    ['hora y media de mano de obra', 'hora y media', 90],
    ['una hora y media de frenos', 'una hora y media', 90],
    ['dos horas y media', 'dos horas y media', 150],
    ['90 minutos de diagnosis', '90 minutos', 90],
    ['2 horas 30 minutos', '2 horas 30 minutos', 150],
    ['cuarto de hora', 'cuarto de hora', 15],
    ['1,5 horas', '1,5 horas', 90],
    ['unos 45 min', '45 min', 45],
    ['30min de revisión', '30min', 30],
  ])('«%s»', (text, said, minutes) => {
    const [found] = locateDurations(text);
    expect(slice(text, found)).toBe(said);
    expect(found.value).toBe(minutes);
  });

  it('una cifra sin unidad o una hora de reloj no es una duración', () => {
    expect(locateDurations('a las 9 y 4 litros')).toEqual([]);
  });
});

describe('locateQuantities', () => {
  it.each([
    ['apunta 500 ml de aceite', '500 ml', 500, 'ml'],
    ['500 mililitros de aceite', '500 mililitros', 500, 'ml'],
    ['medio litro de refrigerante', 'medio litro', 0.5, 'L'],
    ['4 litros de aceite 5W30', '4 litros', 4, 'L'],
    ['un litro y medio de aceite', 'un litro y medio', 1.5, 'L'],
    ['dos litros y medio', 'dos litros y medio', 2.5, 'L'],
    ['500ml de aceite', '500ml', 500, 'ml'],
    ['2 kg de grasa', '2 kg', 2, 'kg'],
    ['dos filtros de aceite', 'dos', 2, null],
    ['4 bujías', '4', 4, null],
    ['1 filtro', '1', 1, null],
  ])('«%s»', (text, said, quantity, unit) => {
    const found = locateQuantities(text);
    const [first] = found;
    expect(slice(text, first)).toBe(said);
    expect(first.value).toEqual({ quantity, unit });
  });

  it('«un filtro» (1 sin cifra ni unidad) no se localiza, «un litro» sí', () => {
    expect(locateQuantities('un filtro de aceite')).toEqual([]);
    expect(locateQuantities('un litro de aceite')[0].value).toEqual({
      quantity: 1,
      unit: 'L',
    });
  });

  it('las horas, minutos y días no son cantidades', () => {
    expect(
      locateQuantities('dos horas, 30 minutos, tres días, a las 9'),
    ).toEqual([]);
  });
});

describe('locateStatusVerbs', () => {
  it.each([
    ['anula la cita de mañana', 'anula', 'CANCELLED'],
    ['cancélala por favor', 'cancélala', 'CANCELLED'],
    ['el cliente no se presentó ayer', 'no se presentó', 'NO_SHOW'],
    ['no vino a la cita', 'no vino', 'NO_SHOW'],
    ['reactiva la cita de la 1234 BCD', 'reactiva', 'SCHEDULED'],
    ['recupera la cita', 'recupera', 'SCHEDULED'],
  ])('«%s»', (text, said, status) => {
    const [found] = locateStatusVerbs(text);
    expect(slice(text, found)).toBe(said);
    expect(found.status).toBe(status);
  });
});
