import {
  parseSpokenWhen,
  resolveSpokenWhen,
  type HoursInterval,
  type ResolvedWhen,
  type SpokenWhen,
} from './spoken-date';

const TZ = 'Europe/Madrid';
// Jueves 3 de diciembre de 2026, 10:00 en Madrid (CET, UTC+1).
const NOW = new Date('2026-12-03T09:00:00Z');

const when = (
  partial: Partial<SpokenWhen> & Pick<SpokenWhen, 'mode'>,
): SpokenWhen => ({
  day: null,
  time: null,
  partOfDay: 'ANY',
  ...partial,
});

const resolve = (
  w: SpokenWhen,
  now = NOW,
  hours?: (date: string) => HoursInterval[] | null,
): ResolvedWhen => resolveSpokenWhen(w, { now, timeZone: TZ, hours });

const exactIso = (r: ResolvedWhen) => {
  expect(r.kind).toBe('EXACT');
  return r.kind === 'EXACT' ? r.startAt.toISOString() : '';
};

describe('resolveSpokenWhen · EXACT', () => {
  const table: Array<[string, SpokenWhen, string, string]> = [
    [
      'sin día = hoy',
      when({ mode: 'EXACT', time: '16:00' }),
      '2026-12-03',
      '2026-12-03T15:00:00.000Z',
    ],
    [
      'TODAY',
      when({ mode: 'EXACT', day: { kind: 'TODAY' }, time: '17:30' }),
      '2026-12-03',
      '2026-12-03T16:30:00.000Z',
    ],
    [
      'TOMORROW',
      when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '10:00' }),
      '2026-12-04',
      '2026-12-04T09:00:00.000Z',
    ],
    [
      'DAY_AFTER',
      when({ mode: 'EXACT', day: { kind: 'DAY_AFTER' }, time: '10:00' }),
      '2026-12-05',
      '2026-12-05T09:00:00.000Z',
    ],
    [
      'WEEKDAY viernes',
      when({
        mode: 'EXACT',
        day: { kind: 'WEEKDAY', weekday: 5 },
        time: '10:00',
      }),
      '2026-12-04',
      '2026-12-04T09:00:00.000Z',
    ],
    [
      'WEEKDAY lunes',
      when({
        mode: 'EXACT',
        day: { kind: 'WEEKDAY', weekday: 1 },
        time: '10:00',
      }),
      '2026-12-07',
      '2026-12-07T09:00:00.000Z',
    ],
    [
      'jueves dicho en jueves = el de la semana siguiente',
      when({
        mode: 'EXACT',
        day: { kind: 'WEEKDAY', weekday: 4 },
        time: '10:00',
      }),
      '2026-12-10',
      '2026-12-10T09:00:00.000Z',
    ],
    [
      'DATE futura de este año',
      when({
        mode: 'EXACT',
        day: { kind: 'DATE', date: '24-12' },
        time: '10:00',
      }),
      '2026-12-24',
      '2026-12-24T09:00:00.000Z',
    ],
    [
      'DATE de hoy = hoy',
      when({
        mode: 'EXACT',
        day: { kind: 'DATE', date: '03-12' },
        time: '12:00',
      }),
      '2026-12-03',
      '2026-12-03T11:00:00.000Z',
    ],
    [
      'DATE ya pasada = año siguiente',
      when({
        mode: 'EXACT',
        day: { kind: 'DATE', date: '02-12' },
        time: '10:00',
      }),
      '2027-12-02',
      '2027-12-02T09:00:00.000Z',
    ],
    [
      '"el 2 de enero" dicho en diciembre',
      when({
        mode: 'EXACT',
        day: { kind: 'DATE', date: '02-01' },
        time: '10:00',
      }),
      '2027-01-02',
      '2027-01-02T09:00:00.000Z',
    ],
    [
      '29-02 en año no bisiesto = siguiente bisiesto',
      when({
        mode: 'EXACT',
        day: { kind: 'DATE', date: '29-02' },
        time: '10:00',
      }),
      '2028-02-29',
      '2028-02-29T09:00:00.000Z',
    ],
    [
      'PM con hora 1-11 suma 12',
      when({
        mode: 'EXACT',
        day: { kind: 'TOMORROW' },
        time: '04:00',
        partOfDay: 'PM',
      }),
      '2026-12-04',
      '2026-12-04T15:00:00.000Z',
    ],
    [
      'PM con 12 se queda en 12',
      when({
        mode: 'EXACT',
        day: { kind: 'TOMORROW' },
        time: '12:00',
        partOfDay: 'PM',
      }),
      '2026-12-04',
      '2026-12-04T11:00:00.000Z',
    ],
    [
      'AM tal cual',
      when({
        mode: 'EXACT',
        day: { kind: 'TOMORROW' },
        time: '04:00',
        partOfDay: 'AM',
      }),
      '2026-12-04',
      '2026-12-04T03:00:00.000Z',
    ],
    [
      'hora de 24 h con ANY no es ambigua',
      when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '16:00' }),
      '2026-12-04',
      '2026-12-04T15:00:00.000Z',
    ],
  ];
  it.each(table)('%s', (_name, w, date, iso) => {
    const r = resolve(w);
    expect(exactIso(r)).toBe(iso);
    if (r.kind === 'EXACT') expect(r.date).toBe(date);
  });

  it('fin de mes: 31-01 + mañana = 1 de febrero', () => {
    const r = resolve(
      when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '10:00' }),
      new Date('2027-01-31T09:00:00Z'),
    );
    expect(r.kind === 'EXACT' && r.date).toBe('2027-02-01');
  });

  it('fin de año: 31-12 + mañana = 1 de enero', () => {
    const r = resolve(
      when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '10:00' }),
      new Date('2026-12-31T09:00:00Z'),
    );
    expect(r.kind === 'EXACT' && r.date).toBe('2027-01-01');
    expect(exactIso(r)).toBe('2027-01-01T09:00:00.000Z');
  });

  it('usa la fecha local del taller, no la UTC (23:30 UTC ya es el día siguiente en Madrid)', () => {
    const late = new Date('2026-12-03T23:30:00Z'); // 00:30 del 4 en Madrid
    const today = resolve(
      when({ mode: 'EXACT', day: { kind: 'TODAY' }, time: '10:00' }),
      late,
    );
    expect(today.kind === 'EXACT' && today.date).toBe('2026-12-04');
    const tomorrow = resolve(
      when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '10:00' }),
      late,
    );
    expect(tomorrow.kind === 'EXACT' && tomorrow.date).toBe('2026-12-05');
    const past = resolve(
      when({
        mode: 'EXACT',
        day: { kind: 'TODAY' },
        time: '00:10',
        partOfDay: 'AM',
      }),
      late,
    );
    expect(past.kind === 'DOUBT' && past.reason).toBe('PAST');
  });

  describe('cambio de hora', () => {
    it('marzo: antes y después del salto (CET → CEST)', () => {
      const now = new Date('2026-03-27T09:00:00Z'); // viernes
      const sat = resolve(
        when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '10:00' }),
        now,
      );
      const sun = resolve(
        when({ mode: 'EXACT', day: { kind: 'DAY_AFTER' }, time: '10:00' }),
        now,
      );
      expect(exactIso(sat)).toBe('2026-03-28T09:00:00.000Z'); // UTC+1
      expect(exactIso(sun)).toBe('2026-03-29T08:00:00.000Z'); // UTC+2
    });

    it('marzo: la hora inexistente (02:30) se adelanta a 03:30 sin romper', () => {
      const now = new Date('2026-03-27T09:00:00Z');
      const r = resolve(
        when({
          mode: 'EXACT',
          day: { kind: 'DAY_AFTER' },
          time: '02:30',
          partOfDay: 'AM',
        }),
        now,
      );
      expect(r.kind).toBe('EXACT');
      if (r.kind === 'EXACT') {
        expect(r.adjustedForClockChange).toBe(true);
        expect(r.startAt.toISOString()).toBe('2026-03-29T01:30:00.000Z'); // 03:30 CEST
      }
    });

    it('octubre: antes y después del salto (CEST → CET)', () => {
      const now = new Date('2026-10-23T09:00:00Z'); // viernes
      const sat = resolve(
        when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '10:00' }),
        now,
      );
      const sun = resolve(
        when({ mode: 'EXACT', day: { kind: 'DAY_AFTER' }, time: '10:00' }),
        now,
      );
      expect(exactIso(sat)).toBe('2026-10-24T08:00:00.000Z'); // UTC+2
      expect(exactIso(sun)).toBe('2026-10-25T09:00:00.000Z'); // UTC+1
    });

    it('octubre: la hora repetida (02:30) da un instante válido y estable', () => {
      const now = new Date('2026-10-23T09:00:00Z');
      const w = when({
        mode: 'EXACT',
        day: { kind: 'DAY_AFTER' },
        time: '02:30',
        partOfDay: 'AM',
      });
      const a = resolve(w, now);
      const b = resolve(w, now);
      expect(a.kind).toBe('EXACT');
      expect(a.kind === 'EXACT' && a.adjustedForClockChange).toBe(false);
      expect(exactIso(a)).toBe(exactIso(b));
    });
  });

  describe('hora en el pasado', () => {
    it('hoy a las 9 (AM) siendo las 10 → duda PAST', () => {
      const r = resolve(
        when({
          mode: 'EXACT',
          day: { kind: 'TODAY' },
          time: '09:00',
          partOfDay: 'AM',
        }),
      );
      expect(r.kind).toBe('DOUBT');
      expect(r.kind === 'DOUBT' && r.reason).toBe('PAST');
      expect(r.kind === 'DOUBT' && r.message).toMatch(/ya ha pasado/);
    });

    it('justo ahora también es pasado; un minuto después, no', () => {
      expect(resolve(when({ mode: 'EXACT', time: '10:00' })).kind).toBe(
        'DOUBT',
      );
      expect(resolve(when({ mode: 'EXACT', time: '10:01' })).kind).toBe(
        'EXACT',
      );
    });
  });

  describe('"a las 4" sin mañana ni tarde', () => {
    const w = when({ mode: 'EXACT', day: { kind: 'TOMORROW' }, time: '04:00' });
    const onlyAfternoon = () => [
      { start: '09:00', end: '14:00' },
      { start: '16:00', end: '20:00' },
    ];
    const allDay = () => [{ start: '00:00', end: '23:59' }];

    it('solo cabe la tarde → la tarde', () => {
      expect(exactIso(resolve(w, NOW, onlyAfternoon))).toBe(
        '2026-12-04T15:00:00.000Z',
      );
    });

    it('solo cabe la mañana → la mañana', () => {
      const r = resolve(w, NOW, () => [{ start: '03:00', end: '08:00' }]);
      expect(exactIso(r)).toBe('2026-12-04T03:00:00.000Z');
    });

    it('caben las dos → duda AMBIGUOUS_HOUR con las dos candidatas', () => {
      const r = resolve(w, NOW, allDay);
      expect(r.kind).toBe('DOUBT');
      if (r.kind === 'DOUBT') {
        expect(r.reason).toBe('AMBIGUOUS_HOUR');
        expect(r.candidates?.map((d) => d.toISOString())).toEqual([
          '2026-12-04T03:00:00.000Z',
          '2026-12-04T15:00:00.000Z',
        ]);
      }
    });

    it('caben las dos pero hoy la de la mañana ya pasó → la tarde', () => {
      const today = when({
        mode: 'EXACT',
        day: { kind: 'TODAY' },
        time: '04:00',
      });
      expect(exactIso(resolve(today, NOW, allDay))).toBe(
        '2026-12-03T15:00:00.000Z',
      );
    });

    it('ninguna cabe o sin horario → tarde para 1-7', () => {
      expect(exactIso(resolve(w, NOW, () => null))).toBe(
        '2026-12-04T15:00:00.000Z',
      );
      expect(exactIso(resolve(w, NOW, () => []))).toBe(
        '2026-12-04T15:00:00.000Z',
      );
      expect(exactIso(resolve(w))).toBe('2026-12-04T15:00:00.000Z');
    });

    it('ninguna cabe o sin horario → mañana para 8-11', () => {
      const nine = when({
        mode: 'EXACT',
        day: { kind: 'TOMORROW' },
        time: '09:00',
      });
      expect(exactIso(resolve(nine))).toBe('2026-12-04T08:00:00.000Z');
      const eleven = when({
        mode: 'EXACT',
        day: { kind: 'TOMORROW' },
        time: '11:30',
      });
      expect(exactIso(resolve(eleven, NOW, () => null))).toBe(
        '2026-12-04T10:30:00.000Z',
      );
    });
  });

  it('EXACT con NEXT_WEEK no tiene un día concreto → duda AMBIGUOUS_DAY', () => {
    const r = resolve(
      when({ mode: 'EXACT', day: { kind: 'NEXT_WEEK' }, time: '10:00' }),
    );
    expect(r.kind === 'DOUBT' && r.reason).toBe('AMBIGUOUS_DAY');
  });
});

describe('resolveSpokenWhen · rangos', () => {
  it('FIRST_FREE = desde hoy, 21 días', () => {
    expect(resolve(when({ mode: 'FIRST_FREE' }))).toEqual({
      kind: 'RANGE',
      fromDate: '2026-12-03',
      days: 21,
      preference: 'ANY',
      fromDayLabel: null,
    });
  });

  it('FIRST_FREE con tarde como preferencia', () => {
    const r = resolve(when({ mode: 'FIRST_FREE', partOfDay: 'PM' }));
    expect(r.kind === 'RANGE' && r.preference).toBe('PM');
  });

  it('ON_DAY = ese día, 1 día, con su etiqueta', () => {
    const r = resolve(
      when({
        mode: 'ON_DAY',
        day: { kind: 'WEEKDAY', weekday: 4 },
        partOfDay: 'AM',
      }),
    );
    expect(r).toEqual({
      kind: 'RANGE',
      fromDate: '2026-12-10',
      days: 1,
      preference: 'AM',
      fromDayLabel: 'el jueves',
    });
  });

  it.each([
    ['TOMORROW', { kind: 'TOMORROW' as const }, '2026-12-04', 'mañana'],
    [
      'DAY_AFTER',
      { kind: 'DAY_AFTER' as const },
      '2026-12-05',
      'pasado mañana',
    ],
    ['TODAY', { kind: 'TODAY' as const }, '2026-12-03', 'hoy'],
    [
      'DATE',
      { kind: 'DATE' as const, date: '02-01' },
      '2027-01-02',
      'el 2 de enero',
    ],
  ])('ON_DAY %s', (_n, day, fromDate, label) => {
    const r = resolve(when({ mode: 'ON_DAY', day }));
    expect(r.kind === 'RANGE' && [r.fromDate, r.days, r.fromDayLabel]).toEqual([
      fromDate,
      1,
      label,
    ]);
  });

  it.each([
    ['dicho en jueves', '2026-12-03T09:00:00Z', '2026-12-07'],
    ['dicho en domingo', '2026-12-06T09:00:00Z', '2026-12-07'],
    [
      'dicho en lunes (la semana que viene es la otra)',
      '2026-12-07T09:00:00Z',
      '2026-12-14',
    ],
    ['dicho en sábado', '2026-12-05T09:00:00Z', '2026-12-07'],
    ['cruzando fin de año', '2026-12-28T09:00:00Z', '2027-01-04'],
  ])('NEXT_WEEK %s: lunes a domingo', (_n, now, monday) => {
    const r = resolve(
      when({ mode: 'ON_DAY', day: { kind: 'NEXT_WEEK' } }),
      new Date(now),
    );
    expect(r).toEqual({
      kind: 'RANGE',
      fromDate: monday,
      days: 7,
      preference: 'ANY',
      fromDayLabel: 'la semana que viene',
    });
  });
});

describe('parseSpokenWhen', () => {
  it('acepta un when completo y válido', () => {
    expect(
      parseSpokenWhen({
        mode: 'EXACT',
        day: { kind: 'WEEKDAY', weekday: 4 },
        time: '10:00',
        partOfDay: 'AM',
      }),
    ).toEqual({
      mode: 'EXACT',
      day: { kind: 'WEEKDAY', weekday: 4 },
      time: '10:00',
      partOfDay: 'AM',
    });
  });

  it('EXACT sin día = hoy (day null); partOfDay por defecto ANY', () => {
    expect(parseSpokenWhen({ mode: 'EXACT', time: '09:30' })).toEqual({
      mode: 'EXACT',
      day: null,
      time: '09:30',
      partOfDay: 'ANY',
    });
  });

  it('acepta 29-02 y los otros kinds', () => {
    expect(
      parseSpokenWhen({ mode: 'ON_DAY', day: { kind: 'DATE', date: '29-02' } })
        ?.day,
    ).toEqual({
      kind: 'DATE',
      date: '29-02',
    });
    for (const kind of ['TODAY', 'TOMORROW', 'DAY_AFTER', 'NEXT_WEEK']) {
      expect(parseSpokenWhen({ mode: 'ON_DAY', day: { kind } })?.day).toEqual({
        kind,
      });
    }
    expect(parseSpokenWhen({ mode: 'FIRST_FREE' })).toEqual({
      mode: 'FIRST_FREE',
      day: null,
      time: null,
      partOfDay: 'ANY',
    });
  });

  it('descarta campos desconocidos', () => {
    const parsed = parseSpokenWhen({
      mode: 'FIRST_FREE',
      startAt: '2026-12-04T10:00:00Z',
      tenantId: 'x',
      day: { kind: 'TODAY', year: 2030, extra: true },
      __proto__: { admin: true },
    });
    expect(parsed).toEqual({
      mode: 'FIRST_FREE',
      day: { kind: 'TODAY' },
      time: null,
      partOfDay: 'ANY',
    });
  });

  describe('entradas hostiles', () => {
    const t = (extra: Record<string, unknown>) =>
      parseSpokenWhen({ mode: 'EXACT', time: '10:00', ...extra });

    it.each([null, undefined, 'EXACT', 42, [], [{ mode: 'EXACT' }], true])(
      'no objeto %p → null',
      (raw) => {
        expect(parseSpokenWhen(raw)).toBeNull();
      },
    );

    it.each(['exact', 'DELETE', '', 5, null, 'A'.repeat(500)])(
      'mode inválido %p → null',
      (mode) => {
        expect(parseSpokenWhen({ mode, time: '10:00' })).toBeNull();
      },
    );

    it.each([
      '2026-12-04T10:00Z',
      '25:00',
      '24:00',
      '9:00',
      '10:60',
      '10:00:00',
      1700000000,
      'A'.repeat(500),
      ' 10:00',
    ])('time inválido %p → null en EXACT, ignorado en ON_DAY', (time) => {
      expect(parseSpokenWhen({ mode: 'EXACT', time })).toBeNull();
      expect(
        parseSpokenWhen({ mode: 'ON_DAY', day: { kind: 'TODAY' }, time })?.time,
      ).toBeNull();
    });

    it('EXACT sin time → null', () => {
      expect(
        parseSpokenWhen({ mode: 'EXACT', day: { kind: 'TODAY' } }),
      ).toBeNull();
    });

    it('ON_DAY sin day o con day inservible → null', () => {
      expect(parseSpokenWhen({ mode: 'ON_DAY' })).toBeNull();
      expect(parseSpokenWhen({ mode: 'ON_DAY', day: 'jueves' })).toBeNull();
    });

    it.each([8, 0, -1, 4.5, '4', null, NaN, Infinity, 1e9])(
      'weekday inválido %p → null',
      (weekday) => {
        expect(t({ day: { kind: 'WEEKDAY', weekday } })).toBeNull();
      },
    );
    it('WEEKDAY sin weekday → null; 1 y 7 valen', () => {
      expect(t({ day: { kind: 'WEEKDAY' } })).toBeNull();
      expect(t({ day: { kind: 'WEEKDAY', weekday: 1 } })).not.toBeNull();
      expect(t({ day: { kind: 'WEEKDAY', weekday: 7 } })).not.toBeNull();
    });

    it.each([
      '2026-12-04',
      '2026-12-04T10:00:00Z',
      '31-02',
      '30-02',
      '00-05',
      '05-13',
      '5-12',
      '05/12',
      '05-12-2026',
      '1700000000',
      'A'.repeat(500),
      20261204,
      null,
    ])('date inválida %p → null', (date) => {
      expect(t({ day: { kind: 'DATE', date } })).toBeNull();
    });
    it('DATE sin date → null', () => {
      expect(t({ day: { kind: 'DATE' } })).toBeNull();
    });

    it.each([
      '2026-12-04',
      'FRIDAY',
      'today',
      '',
      7,
      'A'.repeat(500),
      { x: 1 },
    ])('day.kind inválido %p → null', (kind) => {
      expect(t({ day: { kind } })).toBeNull();
    });

    it('un día en ISO suelto no se interpreta como fecha', () => {
      expect(t({ day: '2026-12-04' })).toBeNull();
      expect(t({ day: '2026-12-04T10:00Z' })).toBeNull();
      expect(t({ day: 1764842400000 })).toBeNull();
    });

    it('partOfDay desconocido → ANY', () => {
      expect(t({ partOfDay: 'NOCHE' })?.partOfDay).toBe('ANY');
      expect(t({ partOfDay: 'A'.repeat(500) })?.partOfDay).toBe('ANY');
      expect(t({ partOfDay: 'pm' })?.partOfDay).toBe('ANY');
    });

    it('campos extra (ISO, epoch, año) no se propagan', () => {
      const parsed = t({
        iso: '2026-12-04T10:00Z',
        epoch: 1764842400000,
        year: 2030,
        day: { kind: 'DATE', date: '04-12', year: 2030, iso: '2030-01-01' },
        note: 'B'.repeat(500),
      });
      expect(parsed).toEqual({
        mode: 'EXACT',
        day: { kind: 'DATE', date: '04-12' },
        time: '10:00',
        partOfDay: 'ANY',
      });
    });
  });
});
