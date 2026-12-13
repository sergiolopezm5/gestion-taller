import {
  addDaysToDateOnly,
  isoWeekday,
  utcRangeForLocalDate,
  utcToZoned,
  zonedToUtc,
} from './zoned-time';

describe('zoned-time', () => {
  it('converts local Madrid times to UTC in winter and summer', () => {
    expect(
      zonedToUtc('2026-01-15', 8 * 60, 'Europe/Madrid').toISOString(),
    ).toBe('2026-01-15T07:00:00.000Z');
    expect(
      zonedToUtc('2026-07-15', 8 * 60, 'Europe/Madrid').toISOString(),
    ).toBe('2026-07-15T06:00:00.000Z');
  });

  it('handles the DST change day', () => {
    // 29-mar-2026: a las 02:00 se pasa a las 03:00 en Madrid.
    const range = utcRangeForLocalDate('2026-03-29', 'Europe/Madrid');
    expect((range.end.getTime() - range.start.getTime()) / 3_600_000).toBe(23);
    expect(
      zonedToUtc('2026-03-29', 10 * 60, 'Europe/Madrid').toISOString(),
    ).toBe('2026-03-29T08:00:00.000Z');
  });

  it('round-trips instants to local date and minutes', () => {
    const local = utcToZoned(
      new Date('2026-11-12T16:30:00.000Z'),
      'Europe/Madrid',
    );
    expect(local).toEqual({ date: '2026-11-12', minutes: 17 * 60 + 30 });
  });

  it('computes weekdays and date offsets', () => {
    expect(isoWeekday('2026-11-12')).toBe(4); // jueves
    expect(isoWeekday('2026-11-15')).toBe(7); // domingo
    expect(addDaysToDateOnly('2026-12-31', 1)).toBe('2027-01-01');
  });
});
