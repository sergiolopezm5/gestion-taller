import {
  AgendaEventType,
  AgendaMode,
  BreakPolicy,
  WorkSlotStatus,
} from '@prisma/client';
import { CapacityService } from './capacity.service';

// Lunes 23-nov-2026 en Madrid (UTC+1): 09:00 local = 08:00Z.
const DATE = '2026-11-23';
const local = (hhmm: string, date = DATE) => {
  const [h, m] = hhmm.split(':').map(Number);
  const offset = date >= '2026-03-29' && date < '2026-10-25' ? 2 : 1;
  return new Date(
    `${date}T${String(h - offset).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`,
  );
};
const SPLIT_SHIFT = [
  { start: '09:00', end: '14:00' },
  { start: '16:00', end: '20:00' },
];
const EVERY_DAY = (spans: Array<{ start: string; end: string }>) =>
  Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((d) => [d, spans]),
  );

type SlotRow = {
  id: string;
  label: string;
  start: string;
  end: string;
  status?: WorkSlotStatus;
  mechanicId?: string | null;
  completedAt?: Date | null;
};

function slotRow(row: SlotRow, date = DATE) {
  return {
    id: row.id,
    label: row.label,
    startAt: local(row.start, date),
    endAt: local(row.end, date),
    durationMinutes: 60,
    status: row.status ?? WorkSlotStatus.PLANNED,
    completedAt: row.completedAt ?? null,
    startedAt: null,
    isPinned: true,
    waitingReason: null,
    requiresBay: false,
    notes: null,
    mechanicId: row.mechanicId ?? null,
    bayId: null,
    appointmentId: null,
    workOrderId: null,
    mechanic: null,
    bay: null,
    appointment: null,
    workOrder: null,
  };
}

function makeService(
  options: {
    settings?: Record<string, unknown>;
    users?: unknown[];
    slots?: ReturnType<typeof slotRow>[];
    events?: unknown[];
  } = {},
) {
  const prisma: any = {
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({
        timeZone: 'Europe/Madrid',
        agendaMode: AgendaMode.CAPACITY,
        parallelCapacity: 1,
        slotMinutes: 15,
        breakPolicy: BreakPolicy.MOVE_TO_NEXT_SPAN,
        weeklySchedule: EVERY_DAY(SPLIT_SHIFT),
        ...options.settings,
      }),
    },
    user: { findMany: jest.fn().mockResolvedValue(options.users ?? []) },
    bay: { findMany: jest.fn().mockResolvedValue([]) },
    agendaEvent: {
      findMany: jest.fn().mockResolvedValue(options.events ?? []),
    },
    workSlot: {
      findMany: jest.fn().mockImplementation(({ where }) => {
        const excluded: string[] = where?.id?.notIn ?? [];
        return Promise.resolve(
          (options.slots ?? []).filter((slot) => !excluded.includes(slot.id)),
        );
      }),
    },
  };
  return new CapacityService(prisma);
}

describe('CapacityService', () => {
  it('limits a mechanic to the shop hours (his schedule ∩ the shop schedule)', async () => {
    const service = makeService({
      settings: { agendaMode: AgendaMode.MECHANICS },
      users: [
        {
          id: 'ana',
          displayName: 'Ana',
          email: 'ana@x',
          calendarColor: null,
          productivityPercent: 100,
          weeklySchedule: EVERY_DAY([{ start: '08:00', end: '20:00' }]),
        },
      ],
    });
    const { days } = await service.getDays('t1', DATE, DATE);
    expect(days[0].lanes[0].working).toEqual([
      { start: local('09:00'), end: local('14:00') },
      { start: local('16:00'), end: local('20:00') },
    ]);
  });

  it.each(['2026-03-29', '2026-10-25'])(
    'keeps a 5 h day on the DST change (%s)',
    async (date) => {
      const service = makeService({
        settings: {
          weeklySchedule: EVERY_DAY([{ start: '09:00', end: '14:00' }]),
        },
      });
      const { days } = await service.getDays('t1', date, date);
      expect(days[0].availableMinutes).toBe(300);
    },
  );

  it('counts booked time as working time (a job across lunch does not book the break)', async () => {
    const service = makeService({
      slots: [
        slotRow({ id: 's1', label: 'Embrague', start: '13:00', end: '17:00' }),
      ],
    });
    const { days } = await service.getDays('t1', DATE, DATE);
    expect(days[0].bookedMinutes).toBe(120);
    expect(days[0].overbooked).toBe(false);
  });

  it('extends a running job that is late until now', async () => {
    const now = local('11:00');
    const service = makeService({
      slots: [
        slotRow({
          id: 's1',
          label: 'Frenos',
          start: '09:00',
          end: '10:00',
          status: WorkSlotStatus.IN_PROGRESS,
        }),
      ],
    });
    const ctx = await service.loadContext(
      't1',
      local('00:00'),
      local('23:59'),
      { now },
    );
    expect(ctx.slots[0].end).toBe(now.getTime());
  });

  it('reports the real overlaps of a 1-place shop (data of 13-nov)', async () => {
    const service = makeService({
      slots: [
        slotRow({
          id: 'a',
          label: 'Mantenimiento A Mercedes',
          start: '09:00',
          end: '10:15',
        }),
        slotRow({
          id: 'b',
          label: 'Cambio embrague',
          start: '10:15',
          end: '13:45',
        }),
      ],
    });
    const result = await service.checkPlacements('t1', [
      {
        key: 'diag',
        startAt: local('10:00'),
        durationMinutes: 30,
        label: 'Diagnosis',
      },
    ]);
    const conflicts = result.items[0].conflicts;
    expect(conflicts.map((c) => c.code)).toEqual(['CAPACITY_FULL']);
    expect(conflicts[0].message).toContain('Mantenimiento A Mercedes');
    expect(conflicts[0].message).toContain('Cambio embrague');
  });

  it('warns about time outside the working day and informs when a job crosses the break', async () => {
    const service = makeService();
    const result = await service.checkPlacements('t1', [
      { key: 'late', startAt: local('19:30'), durationMinutes: 60 },
      { key: 'lunch', startAt: local('13:00'), durationMinutes: 120 },
    ]);
    const byKey = Object.fromEntries(
      result.items.map((item) => [item.key, item]),
    );
    expect(byKey.late.conflicts.map((c) => c.code)).toContain('OUTSIDE_HOURS');
    expect(byKey.lunch.endAt).toEqual(local('17:00'));
    expect(byKey.lunch.conflicts).toEqual([
      expect.objectContaining({ code: 'CROSSES_BREAK', info: true }),
    ]);
  });

  it('measures working minutes between two times (13:00–17:00 = 2 h)', async () => {
    const service = makeService();
    await expect(
      service.workingMinutesBetween('t1', local('13:00'), local('17:00')),
    ).resolves.toBe(120);
  });

  describe('getDayPlan', () => {
    // getDayPlan lee el reloj (hoy/pasado). Sin fijarlo, DATE caducó el
    // 23-nov-2026 y dejó de ofrecer huecos (T-0041): «hoy» es el viernes antes.
    beforeEach(() =>
      jest.useFakeTimers({
        now: local('08:00', '2026-11-20'),
        doNotFake: ['nextTick', 'setImmediate'],
      }),
    );
    afterEach(() => jest.useRealTimers());

    const booked = [
      slotRow({
        id: 'a',
        label: 'Mantenimiento',
        start: '09:00',
        end: '10:15',
      }),
    ];

    it('lists the free gaps and where a 4 h job fits without crossing the break', async () => {
      const service = makeService({ slots: booked });
      const plan = await service.getDayPlan('t1', {
        date: DATE,
        durationMinutes: 240,
      });
      expect(plan.gaps.map((g) => [g.start, g.end])).toEqual([
        [local('10:15'), local('14:00')],
        [local('16:00'), local('20:00')],
      ]);
      expect(plan.gaps[0].fit).toBeNull();
      expect(plan.gaps[1].fit).toMatchObject({
        start: local('16:00'),
        end: local('20:00'),
        crossesBreak: false,
      });
      expect(plan.shop.breaks).toEqual([
        { start: local('14:00'), end: local('16:00') },
      ]);
      expect(plan.items).toHaveLength(1);
    });

    it('with SPLIT_ACROSS_BREAK the job starts before lunch and continues after it', async () => {
      const service = makeService({
        slots: booked,
        settings: { breakPolicy: BreakPolicy.SPLIT_ACROSS_BREAK },
      });
      const plan = await service.getDayPlan('t1', {
        date: DATE,
        durationMinutes: 240,
      });
      expect(plan.gaps[0].fit).toMatchObject({
        start: local('10:15'),
        end: local('16:15'),
        crossesBreak: true,
      });
    });

    it('marks the visit being edited and frees its time', async () => {
      const service = makeService({ slots: booked });
      const plan = await service.getDayPlan('t1', {
        date: DATE,
        durationMinutes: 60,
        excludeSlotIds: ['a'],
      });
      expect(plan.items[0]).toMatchObject({ slotId: 'a', isExcluded: true });
      expect(plan.gaps[0].start).toEqual(local('09:00'));
    });

    it('flags an overbooked day', async () => {
      const service = makeService({
        slots: [
          slotRow({ id: 'a', label: 'A', start: '09:00', end: '11:00' }),
          slotRow({ id: 'b', label: 'B', start: '10:00', end: '12:00' }),
        ],
      });
      const plan = await service.getDayPlan('t1', { date: DATE });
      expect(plan.overbooked).toBe(true);
      expect(plan.overbookedRanges).toEqual([
        expect.objectContaining({
          start: local('10:00'),
          end: local('11:00'),
          demand: 2,
          capacity: 1,
        }),
      ]);
      expect(
        plan.items.every((item) => item.conflicts.includes('CAPACITY_FULL')),
      ).toBe(true);
    });
  });
  describe('nextOpenDate', () => {
    const WEEKDAYS = Object.fromEntries(
      ['1', '2', '3', '4', '5', '6', '7'].map((d) => [
        d,
        Number(d) <= 5 ? SPLIT_SHIFT : [],
      ]),
    );

    it('is the same day when the shop opens', async () => {
      const service = makeService({ settings: { weeklySchedule: WEEKDAYS } });
      await expect(service.nextOpenDate('t1', DATE)).resolves.toBe(DATE);
    });

    it('skips the weekend (Saturday → Monday)', async () => {
      const service = makeService({ settings: { weeklySchedule: WEEKDAYS } });
      await expect(service.nextOpenDate('t1', '2026-11-21')).resolves.toBe(
        '2026-11-23',
      );
    });

    it('skips a closure (holiday on Monday → Tuesday)', async () => {
      const service = makeService({
        settings: { weeklySchedule: WEEKDAYS },
        events: [
          {
            id: 'holiday',
            title: 'Festivo',
            // Todo el lunes 23 en Madrid.
            startAt: new Date('2026-11-22T23:00:00Z'),
            endAt: new Date('2026-11-23T23:00:00Z'),
            eventType: AgendaEventType.CLOSURE,
            blocksCapacity: true,
            userId: null,
            bayId: null,
          },
        ],
      });
      await expect(service.nextOpenDate('t1', '2026-11-22')).resolves.toBe(
        '2026-11-24',
      );
    });
  });

  it('gives each mechanic his hours and booked time even in capacity mode', async () => {
    const service = makeService({
      users: [
        {
          id: 'ana',
          displayName: 'Ana',
          email: 'ana@x',
          calendarColor: null,
          productivityPercent: 100,
          weeklySchedule: EVERY_DAY([{ start: '09:00', end: '14:00' }]),
        },
      ],
      slots: [
        slotRow({
          id: 's1',
          label: 'Frenos',
          start: '10:00',
          end: '12:00',
          mechanicId: 'ana',
        }),
      ],
    });
    const ctx = await service.loadContext(
      't1',
      new Date('2026-11-22T23:00:00Z'),
      new Date('2026-11-23T23:00:00Z'),
    );
    expect(ctx.effectiveMode).toBe(AgendaMode.CAPACITY);
    const [ana] = service.mechanicLaneSummaries(
      ctx,
      service.buildDay(ctx, DATE),
    );
    expect(ana).toMatchObject({
      id: 'ana',
      availableMinutes: 300,
      bookedMinutes: 120,
      working: [{ start: local('09:00'), end: local('14:00') }],
    });
  });
});

describe('CapacityService.workingStartFrom', () => {
  it('moves a start that falls in the lunch break to when work resumes', async () => {
    const service = makeService();
    expect(await service.workingStartFrom('t1', local('14:00'))).toEqual(
      local('16:00'),
    );
    expect(await service.workingStartFrom('t1', local('10:30'))).toEqual(
      local('10:30'),
    );
  });
});
