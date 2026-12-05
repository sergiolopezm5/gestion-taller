import {
  appointmentLabel,
  asSettableStatus,
  matchesTargetTime,
  parseSpokenTarget,
  targetDateRange,
} from './appointment-target';

const NOW = new Date('2026-12-03T09:00:00Z'); // jueves 10:00 en Madrid
const TZ = 'Europe/Madrid';

describe('parseSpokenTarget', () => {
  it('sin target o vacío → null válido', () => {
    expect(parseSpokenTarget(undefined)).toEqual({ ok: true, target: null });
    expect(parseSpokenTarget(null)).toEqual({ ok: true, target: null });
    expect(parseSpokenTarget({ day: null, time: null })).toEqual({
      ok: true,
      target: null,
    });
  });

  it('día y hora con la misma forma que when', () => {
    expect(
      parseSpokenTarget({
        day: { kind: 'WEEKDAY', weekday: 1 },
        time: '09:00',
      }),
    ).toEqual({
      ok: true,
      target: { day: { kind: 'WEEKDAY', weekday: 1 }, time: '09:00' },
    });
    expect(parseSpokenTarget({ day: { kind: 'TOMORROW' } })).toEqual({
      ok: true,
      target: { day: { kind: 'TOMORROW' }, time: null },
    });
  });

  it.each([
    ['no objeto', 'mañana'],
    ['array', []],
    ['hora ISO', { time: '2026-12-04T09:00:00Z' }],
    ['hora imposible', { time: '25:00' }],
    ['día desconocido', { day: { kind: 'YESTERDAY' } }],
    ['día ISO', { day: '2026-12-04' }],
    ['WEEKDAY sin weekday', { day: { kind: 'WEEKDAY' } }],
    ['DATE inexistente', { day: { kind: 'DATE', date: '31-02' } }],
  ])('rota (%s) → inválida', (_name, raw) => {
    expect(parseSpokenTarget(raw)).toEqual({ ok: false });
  });

  it('descarta campos desconocidos (ids)', () => {
    const out = parseSpokenTarget({
      day: { kind: 'TODAY' },
      appointmentId: 'x',
    });
    expect(out).toEqual({
      ok: true,
      target: { day: { kind: 'TODAY' }, time: null },
    });
  });
});

describe('targetDateRange / matchesTargetTime / estados', () => {
  it('mañana = [4, 5) y NEXT_WEEK = lunes a domingo', () => {
    expect(
      targetDateRange({ day: { kind: 'TOMORROW' }, time: null }, NOW, TZ),
    ).toEqual({ from: '2026-12-04', to: '2026-12-05' });
    expect(
      targetDateRange({ day: { kind: 'NEXT_WEEK' }, time: null }, NOW, TZ),
    ).toEqual({ from: '2026-12-07', to: '2026-12-14' });
    expect(targetDateRange({ day: null, time: '09:00' }, NOW, TZ)).toBeNull();
    expect(targetDateRange(null, NOW, TZ)).toBeNull();
  });

  it('la hora se compara en la zona del taller; «a las 4» admite las 16:00', () => {
    const nineLocal = new Date('2026-12-04T08:00:00Z');
    expect(matchesTargetTime('09:00', nineLocal, TZ)).toBe(true);
    expect(matchesTargetTime('10:00', nineLocal, TZ)).toBe(false);
    expect(matchesTargetTime(null, nineLocal, TZ)).toBe(true);
    const fourPm = new Date('2026-12-04T15:00:00Z');
    expect(matchesTargetTime('04:00', fourPm, TZ)).toBe(true);
    expect(matchesTargetTime('16:00', fourPm, TZ)).toBe(true);
    expect(matchesTargetTime('15:00', fourPm, TZ)).toBe(false);
  });

  it('solo CANCELLED, NO_SHOW y SCHEDULED', () => {
    expect(asSettableStatus('CANCELLED')).toBe('CANCELLED');
    expect(asSettableStatus('NO_SHOW')).toBe('NO_SHOW');
    expect(asSettableStatus('SCHEDULED')).toBe('SCHEDULED');
    for (const bad of [
      'COMPLETED',
      'CONFIRMED',
      'DELETE',
      'cancelled',
      null,
      4,
    ])
      expect(asSettableStatus(bad)).toBeNull();
  });
});

describe('appointmentLabel', () => {
  const base = {
    timeZone: TZ,
    plate: '1234BCD',
    title: 'Cambio de aceite',
    status: 'SCHEDULED',
  };

  it('con hora: día y hora locales', () => {
    expect(
      appointmentLabel({
        ...base,
        startAt: new Date('2026-12-10T09:00:00Z'),
      }),
    ).toBe('Jueves 10 de diciembre, 10:00 · 1234 BCD · Cambio de aceite');
  });

  it('sin hora: «sin hora», nunca 00:00', () => {
    const label = appointmentLabel({
      ...base,
      // las 00:00 locales del 11-dic: así guarda la cita sin hora su `startAt`
      startAt: new Date('2026-12-10T23:00:00Z'),
      scheduledDate: '2026-12-11',
    });
    expect(label).toBe(
      'Viernes 11 de diciembre · sin hora · 1234 BCD · Cambio de aceite',
    );
    expect(label).not.toContain('00:00');
  });

  it('anulada o no presentada lo dice al final', () => {
    expect(
      appointmentLabel({
        ...base,
        status: 'CANCELLED',
        startAt: new Date('2026-12-10T23:00:00Z'),
        scheduledDate: '2026-12-11',
      }),
    ).toMatch(/sin hora · 1234 BCD · Cambio de aceite \(anulada\)$/);
  });
});
