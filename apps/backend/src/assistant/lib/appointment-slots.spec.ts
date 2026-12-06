import {
  BLOCKING_CODES,
  buildDaySlotId,
  buildSlotId,
  capitalize,
  dayOnlyLabel,
  matchMechanics,
  parseSlotId,
  slotLabel,
  splitConflicts,
} from './appointment-slots';

const MECH = '11111111-1111-4111-8111-111111111111';
const BAY = '33333333-3333-4333-8333-333333333333';

describe('id sintético de hueco', () => {
  it('ida y vuelta, con y sin mecánico o elevador', () => {
    const at = new Date('2026-12-10T09:00:00.000Z');
    expect(parseSlotId(buildSlotId(at, MECH, BAY))).toEqual({
      kind: 'TIMED',
      startAt: at,
      mechanicId: MECH,
      bayId: BAY,
    });
    expect(parseSlotId(buildSlotId(at, null, null))).toEqual({
      kind: 'TIMED',
      startAt: at,
      mechanicId: null,
      bayId: null,
    });
    expect(buildSlotId(at, null, null)).toBe('2026-12-10T09:00:00.000Z||');
  });

  it.each([
    ['no es texto', 42],
    ['vacío', ''],
    ['sin barras', '2026-12-10T09:00:00.000Z'],
    ['demasiadas partes', '2026-12-10T09:00:00.000Z|||'],
    ['fecha sin zona', '2026-12-10T09:00:00|' + MECH + '|'],
    ['fecha con desfase', '2026-12-10T09:00:00+01:00|' + MECH + '|'],
    ['fecha imposible', '2026-13-45T09:00:00.000Z||'],
    ['mecánico no UUID', '2026-12-10T09:00:00.000Z|juan|'],
    ['elevador no UUID', '2026-12-10T09:00:00.000Z||1; drop table'],
    ['demasiado largo', 'x'.repeat(200)],
  ])('rechaza: %s', (_name, value) => {
    expect(parseSlotId(value)).toBeNull();
  });
});

describe('id sintético de día sin hora (D-215)', () => {
  it('ida y vuelta, con y sin mecánico, sin elevador', () => {
    expect(buildDaySlotId('2026-12-11', MECH)).toBe(`2026-12-11|${MECH}|`);
    expect(parseSlotId(buildDaySlotId('2026-12-11', MECH))).toEqual({
      kind: 'DAY',
      scheduledDate: '2026-12-11',
      mechanicId: MECH,
    });
    expect(parseSlotId(buildDaySlotId('2026-12-11', null))).toEqual({
      kind: 'DAY',
      scheduledDate: '2026-12-11',
      mechanicId: null,
    });
  });

  it.each([
    ['con elevador', `2026-12-11|${MECH}|${BAY}`],
    ['día imposible', '2026-02-30||'],
    ['mes imposible', '2026-13-01||'],
    ['mecánico no UUID', '2026-12-11|juan|'],
    ['sin barras', '2026-12-11'],
    ['día con hora pegada', '2026-12-11T09:00|' + MECH + '|'],
  ])('rechaza: %s', (_name, value) => {
    expect(parseSlotId(value)).toBeNull();
  });
});

describe('splitConflicts', () => {
  it('bloquean fuera de horario, taller cerrado y varios días; el resto avisa; el descanso se ignora', () => {
    expect([...BLOCKING_CODES].sort()).toEqual([
      'OUTSIDE_HOURS',
      'SHOP_CLOSED',
      'SPANS_DAYS',
    ]);
    const { blocking, warnings } = splitConflicts([
      { code: 'OUTSIDE_HOURS', message: 'a' },
      { code: 'MECHANIC_BUSY', message: 'b' },
      { code: 'CAPACITY_FULL', message: 'c' },
      { code: 'CROSSES_BREAK', message: 'd', info: true },
    ]);
    expect(blocking.map((c) => c.code)).toEqual(['OUTSIDE_HOURS']);
    expect(warnings.map((c) => c.code)).toEqual([
      'MECHANIC_BUSY',
      'CAPACITY_FULL',
    ]);
  });
});

describe('matchMechanics', () => {
  const list = [
    { id: '1', name: 'Juan Pérez' },
    { id: '2', name: 'Juana Gómez' },
    { id: '3', name: 'Luis Gómez' },
    { id: '4', name: 'taller@example.com' },
  ];
  it('por nombre de pila, apellido o parte, sin tildes ni mayúsculas', () => {
    expect(matchMechanics('luis', list).map((m) => m.id)).toEqual(['3']);
    expect(matchMechanics('PEREZ', list).map((m) => m.id)).toEqual(['1']);
    expect(matchMechanics('Juan', list).map((m) => m.id)).toEqual(['1', '2']);
    expect(matchMechanics('juan perez', list).map((m) => m.id)).toEqual(['1']);
    expect(matchMechanics('taller', list).map((m) => m.id)).toEqual(['4']);
  });
  it('sin pista útil o sin coincidencia, ninguno', () => {
    expect(matchMechanics(null, list)).toEqual([]);
    expect(matchMechanics('  ', list)).toEqual([]);
    expect(matchMechanics('x', list)).toEqual([]);
    expect(matchMechanics('Pedro', list)).toEqual([]);
  });
});

describe('etiquetas', () => {
  it('slotLabel usa la zona del taller', () => {
    const label = slotLabel(
      new Date('2026-12-10T09:00:00Z'),
      new Date('2026-12-10T09:30:00Z'),
      'Europe/Madrid',
      'Juan',
      'Elevador 1',
    );
    expect(label).toBe(
      'jueves 10 de diciembre, 10:00–10:30 · Juan · Elevador 1',
    );
  });
  it('dayOnlyLabel nombra el día y «sin hora», nunca una hora', () => {
    expect(dayOnlyLabel('2026-12-11', 'Europe/Madrid', 'Juan')).toBe(
      'viernes 11 de diciembre · sin hora · Juan',
    );
    expect(dayOnlyLabel('2026-12-11', 'Europe/Madrid', null)).toBe(
      'viernes 11 de diciembre · sin hora',
    );
  });
  it('capitalize', () => {
    expect(capitalize('el jueves')).toBe('El jueves');
    expect(capitalize('')).toBe('');
  });
});
