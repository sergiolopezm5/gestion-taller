import {
  colorPoolDemand,
  findFits,
  freeIntervals,
  Interval,
  Lane,
  occupancyProfile,
  outsideParts,
  overbookedRanges,
  pauses,
  placeJob,
  ResourceSet,
  subtract,
  totalMs,
  walkWorkingTime,
} from './capacity.engine';

const H = 3_600_000;
const M = 60_000;
// Día ficticio: 0 = medianoche. Jornada 9-14 y 16-20 (descanso de 2 h).
const at = (h: number, m = 0) => h * H + m * M;
const shift: Interval[] = [
  { start: at(9), end: at(14) },
  { start: at(16), end: at(20) },
];
const lane = (
  id: string,
  working = shift,
  kind: Lane['kind'] = 'MECHANIC',
): Lane => ({
  id,
  kind,
  name: id,
  working,
  productivity: 1,
});
const pool = (n: number, floating: Interval[] = []): ResourceSet => {
  const lanes = Array.from({ length: n }, (_, i) =>
    lane(`pool:${i + 1}`, shift, 'POOL'),
  );
  return {
    lanes,
    pooled: true,
    explicit: new Map(lanes.map((l) => [l.id, []])),
    floating,
  };
};
const mechanics = (
  ids: string[],
  explicit: Record<string, Interval[]> = {},
  floating: Interval[] = [],
): ResourceSet => {
  const lanes = ids.map((id) => lane(id));
  return {
    lanes,
    pooled: false,
    explicit: new Map(lanes.map((l) => [l.id, explicit[l.id] ?? []])),
    floating,
  };
};
const fits = (
  primary: ResourceSet,
  durationMs: number,
  extra: Partial<Parameters<typeof findFits>[0]> = {},
) =>
  findFits({
    durationMs,
    earliest: at(0),
    stepMs: 15 * M,
    limit: 10,
    breakPolicy: 'MOVE_TO_NEXT_SPAN',
    primary,
    distinct: 'gap',
    ...extra,
  });

describe('capacity engine', () => {
  it('subtracts absences from the working day', () => {
    const result = subtract(shift, [{ start: at(10), end: at(11) }]);
    expect(totalMs(result)).toBe(8 * H);
    expect(result).toHaveLength(3);
  });

  it('walks working time across the lunch break but never into the next day', () => {
    expect(walkWorkingTime(shift, at(13), 2 * H)).toEqual([
      { start: at(13), end: at(14) },
      { start: at(16), end: at(17) },
    ]);
    expect(walkWorkingTime(shift, at(19), 2 * H)).toBeNull();
  });

  describe('placeJob (política del descanso)', () => {
    it('MOVE_TO_NEXT_SPAN: a 2 h job does not start at 13:00', () => {
      expect(placeJob(shift, at(13), 2 * H, 'MOVE_TO_NEXT_SPAN')).toBeNull();
      expect(placeJob(shift, at(12), 2 * H, 'MOVE_TO_NEXT_SPAN')).toEqual([
        { start: at(12), end: at(14) },
      ]);
    });

    it('MOVE_TO_NEXT_SPAN: jobs longer than any span may continue after the break', () => {
      expect(placeJob(shift, at(9), 6 * H, 'MOVE_TO_NEXT_SPAN')).toEqual([
        { start: at(9), end: at(14) },
        { start: at(16), end: at(17) },
      ]);
    });

    it('SPLIT_ACROSS_BREAK: starts before the break and finishes after it', () => {
      expect(placeJob(shift, at(13), 2 * H, 'SPLIT_ACROSS_BREAK')).toEqual([
        { start: at(13), end: at(14) },
        { start: at(16), end: at(17) },
      ]);
    });

    it('never fits a job longer than the whole day', () => {
      expect(placeJob(shift, at(9), 10 * H, 'SPLIT_ACROSS_BREAK')).toBeNull();
    });
  });

  describe('occupancy profile', () => {
    it('never drops overlapping bookings (regression: they used to look free)', () => {
      // Un puesto con A 9-11 y B 10-12: no queda nada libre hasta las 12 y 10-11 está sobrecargado.
      const set = pool(1, [
        { start: at(9), end: at(11) },
        { start: at(10), end: at(12) },
      ]);
      const profile = occupancyProfile(set);
      expect(freeIntervals(profile)).toEqual([
        { start: at(12), end: at(14) },
        { start: at(16), end: at(20) },
      ]);
      expect(overbookedRanges(profile)).toEqual([
        { start: at(10), end: at(11), demand: 2, capacity: 1 },
      ]);
      expect(fits(set, H)[0]).toMatchObject({ start: at(12), end: at(13) });
    });

    it('counts parallel places in pool mode', () => {
      const set = pool(2, [
        { start: at(9), end: at(11) },
        { start: at(9), end: at(10) },
        { start: at(9, 30), end: at(10, 30) },
      ]);
      const profile = occupancyProfile(set);
      expect(overbookedRanges(profile)).toEqual([
        { start: at(9, 30), end: at(10), demand: 3, capacity: 2 },
      ]);
      expect(freeIntervals(profile)[0]).toEqual({
        start: at(10, 30),
        end: at(14),
      });
    });

    it('unassigned bookings take one mechanic out of the free pool', () => {
      // Ana ocupada 9-11 y un trabajo sin mecánico 9-10: Juan no está libre 9-10.
      const set = mechanics(
        ['ana', 'juan'],
        { ana: [{ start: at(9), end: at(11) }] },
        [{ start: at(9), end: at(10) }],
      );
      const result = fits(set, H, {
        laneIds: ['juan'],
        distinct: 'start',
        limit: 1,
      });
      expect(result[0]).toMatchObject({ start: at(10), laneId: 'juan' });
    });

    it('flags a mechanic with two jobs at the same time', () => {
      const set = mechanics(['ana'], {
        ana: [
          { start: at(9), end: at(10) },
          { start: at(9, 30), end: at(10, 30) },
        ],
      });
      expect(overbookedRanges(occupancyProfile(set))).toEqual([
        { start: at(9, 30), end: at(10), demand: 2, capacity: 1 },
      ]);
    });
  });

  describe('findFits', () => {
    it('MOVE_TO_NEXT_SPAN: moves a 2 h job to the next span when the morning gap is short', () => {
      const set = pool(1, [{ start: at(9), end: at(13) }]);
      expect(fits(set, 2 * H)[0]).toMatchObject({
        start: at(16),
        end: at(18),
        crossesBreak: false,
      });
    });

    it('SPLIT_ACROSS_BREAK: uses the hour before lunch and continues after it', () => {
      const set = pool(1, [{ start: at(9), end: at(13) }]);
      expect(
        fits(set, 2 * H, { breakPolicy: 'SPLIT_ACROSS_BREAK' })[0],
      ).toMatchObject({
        start: at(13),
        end: at(17),
        crossesBreak: true,
        segments: [
          { start: at(13), end: at(14) },
          { start: at(16), end: at(17) },
        ],
      });
    });

    it('returns one proposal per free gap, not every 15 minutes', () => {
      const set = pool(1, [{ start: at(11), end: at(12) }]);
      const result = fits(set, H);
      expect(result.map((f) => f.start)).toEqual([at(9), at(12), at(16)]);
      expect(result[0]).toMatchObject({ gapStart: at(9), gapEnd: at(11) });
    });

    it('checks the bay on every segment of the job', () => {
      const bays: ResourceSet = {
        lanes: [lane('elevador-1', [{ start: at(9), end: at(14) }], 'BAY')],
        pooled: false,
        explicit: new Map([['elevador-1', []]]),
        floating: [],
      };
      // El elevador no trabaja por la tarde: un trabajo de 6 h (cruza el descanso) no puede usarlo.
      const result = fits(mechanics(['ana']), 6 * H, {
        bays,
        distinct: 'start',
        limit: 1,
      });
      expect(result).toHaveLength(0);
      const short = fits(mechanics(['ana']), H, {
        bays,
        distinct: 'start',
        limit: 1,
      });
      expect(short[0]).toMatchObject({ start: at(9), bayId: 'elevador-1' });
    });

    it('prefers the requested mechanic among equal starts', () => {
      const result = fits(mechanics(['ana', 'juan']), H, {
        preferredLaneId: 'juan',
        distinct: 'start',
        limit: 1,
      });
      expect(result[0]).toMatchObject({ start: at(9), laneId: 'juan' });
    });
  });

  it('distinguishes a break (pause) from time outside the working day', () => {
    const clock = { start: at(13), end: at(17) };
    expect(pauses(clock, shift)).toEqual([{ start: at(14), end: at(16) }]);
    expect(outsideParts(clock, shift)).toEqual([]);
    expect(outsideParts({ start: at(19), end: at(21) }, shift)).toEqual([
      { start: at(20), end: at(21) },
    ]);
  });

  it('colours pool demand for display without losing overflow', () => {
    const lanes = [lane('pool:1', shift, 'POOL')];
    const busy = colorPoolDemand(lanes, [
      { start: at(9), end: at(10) },
      { start: at(9, 30), end: at(11) },
    ]);
    expect(busy.get('pool:1')).toHaveLength(2);
  });
});
