import {
  dayOnlyMinutesFor,
  exceedsDay,
  isOverloadedByDayOnly,
  loadPercentOf,
} from './day-load';

describe('day-load', () => {
  it('suma solo los minutos sin hora del día pedido', () => {
    const entries = [
      { date: '2026-12-07', durationMinutes: 60 },
      { date: '2026-12-07', durationMinutes: 30 },
      { date: '2026-12-08', durationMinutes: 120 },
    ];
    expect(dayOnlyMinutesFor(entries, '2026-12-07')).toBe(90);
    expect(dayOnlyMinutesFor(entries, '2026-12-09')).toBe(0);
  });

  it('calcula el porcentaje sobre el total', () => {
    expect(loadPercentOf(240, 480)).toBe(50);
    expect(loadPercentOf(0, 0)).toBe(0);
    expect(loadPercentOf(30, 0)).toBe(100);
  });

  it('detecta cuándo un trabajo nuevo no cabe', () => {
    const base = {
      bookedMinutes: 300,
      dayOnlyMinutes: 120,
      availableMinutes: 480,
    };
    expect(exceedsDay({ ...base, extraMinutes: 60 })).toBe(false);
    expect(exceedsDay({ ...base, extraMinutes: 61 })).toBe(true);
  });

  it('solo marca sobrecarga por sin hora si hay minutos sin hora', () => {
    expect(
      isOverloadedByDayOnly({
        bookedMinutes: 500,
        dayOnlyMinutes: 0,
        availableMinutes: 480,
      }),
    ).toBe(false);
    expect(
      isOverloadedByDayOnly({
        bookedMinutes: 400,
        dayOnlyMinutes: 100,
        availableMinutes: 480,
      }),
    ).toBe(true);
    expect(
      isOverloadedByDayOnly({
        bookedMinutes: 300,
        dayOnlyMinutes: 100,
        availableMinutes: 480,
      }),
    ).toBe(false);
  });
});
