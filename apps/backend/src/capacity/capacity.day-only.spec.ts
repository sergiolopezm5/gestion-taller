import {
  AgendaEventType,
  AgendaMode,
  BreakPolicy,
  WorkSlotStatus,
} from '@prisma/client';
import { CapacityService } from './capacity.service';

const SPLIT_SHIFT = [
  { start: '09:00', end: '14:00' },
  { start: '16:00', end: '20:00' },
]; // 9 h = 540 min
const EVERY_DAY = (spans: Array<{ start: string; end: string }>) =>
  Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((d) => [d, spans]),
  );

type DayOnlyRow = {
  id: string;
  date: string;
  minutes: number;
  mechanicId?: string | null;
};

function makeService(
  options: {
    dayOnly?: DayOnlyRow[];
    weeklySchedule?: unknown;
    users?: unknown[];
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
        weeklySchedule: options.weeklySchedule ?? EVERY_DAY(SPLIT_SHIFT),
      }),
    },
    user: { findMany: jest.fn().mockResolvedValue(options.users ?? []) },
    bay: { findMany: jest.fn().mockResolvedValue([]) },
    agendaEvent: {
      findMany: jest.fn().mockResolvedValue(options.events ?? []),
    },
    workSlot: {
      findMany: jest.fn().mockImplementation(({ where }) => {
        // Solo la consulta de visitas de solo día lleva scheduledDate en el filtro.
        if (!where?.scheduledDate) return Promise.resolve([]);
        const excluded: string[] = where.id?.notIn ?? [];
        return Promise.resolve(
          (options.dayOnly ?? [])
            .filter((row) => !excluded.includes(row.id))
            .filter((row) => {
              const { gte, lte } = where.scheduledDate;
              const at = new Date(`${row.date}T00:00:00.000Z`).getTime();
              return at >= gte.getTime() && at <= lte.getTime();
            })
            .map((row) => ({
              id: row.id,
              scheduledDate: new Date(`${row.date}T00:00:00.000Z`),
              durationMinutes: row.minutes,
              mechanicId: row.mechanicId ?? null,
              requiresBay: false,
              label: row.id,
              appointmentId: null,
              workOrderId: null,
              status: WorkSlotStatus.PLANNED,
            })),
        );
      }),
    },
  };
  return new CapacityService(prisma);
}

const MONDAY = '2026-12-07';

describe('CapacityService · visitas de solo día', () => {
  it('suma los minutos sin hora al total del día y la carga se calcula sobre el total', async () => {
    const service = makeService({
      dayOnly: [
        { id: 'a', date: MONDAY, minutes: 120 },
        { id: 'b', date: MONDAY, minutes: 60 },
      ],
    });
    const { days } = await service.getDays('t1', MONDAY, MONDAY);
    expect(days[0]).toMatchObject({
      availableMinutes: 540,
      bookedMinutes: 0,
      dayOnlyMinutes: 180,
      totalMinutes: 180,
      loadPercent: 33,
      overbooked: false,
    });
  });

  it('un día con más minutos sin hora que disponibles está sobrecargado', async () => {
    const service = makeService({
      dayOnly: [{ id: 'a', date: MONDAY, minutes: 600 }],
    });
    const { days } = await service.getDays('t1', MONDAY, MONDAY);
    expect(days[0]).toMatchObject({
      dayOnlyMinutes: 600,
      overbooked: true,
      loadPercent: 111,
    });
  });

  it('no las cuenta en otro día ni las pone en el contexto de huecos', async () => {
    const service = makeService({
      dayOnly: [{ id: 'a', date: '2026-12-08', minutes: 120 }],
    });
    const ctx = await service.loadContext(
      't1',
      new Date('2026-12-06T23:00:00Z'),
      new Date('2026-12-07T23:00:00Z'),
    );
    expect(ctx.dayOnly).toEqual([]);
    expect(ctx.slots).toEqual([]);
    const { days } = await service.getDays('t1', MONDAY, MONDAY);
    expect(days[0].dayOnlyMinutes).toBe(0);
  });

  it('suggest salta el día si reservado + sin hora + duración supera lo disponible', async () => {
    const service = makeService({
      dayOnly: [{ id: 'a', date: MONDAY, minutes: 500 }],
    });
    const result = await service.suggest('t1', {
      durationMinutes: 60,
      fromDate: MONDAY,
      notBefore: new Date('2026-12-07T05:00:00Z'),
      limit: 1,
    });
    expect(result.suggestions[0].date).toBe('2026-12-08');
  });

  it('suggest usa el día si el trabajo cabe junto a lo sin hora', async () => {
    const service = makeService({
      dayOnly: [{ id: 'a', date: MONDAY, minutes: 400 }],
    });
    const result = await service.suggest('t1', {
      durationMinutes: 60,
      fromDate: MONDAY,
      notBefore: new Date('2026-12-07T05:00:00Z'),
      limit: 1,
    });
    expect(result.suggestions[0].date).toBe(MONDAY);
  });

  describe('checkDayOnly', () => {
    it('avisa de taller cerrado', async () => {
      const service = makeService({
        weeklySchedule: { ...EVERY_DAY(SPLIT_SHIFT), '7': [] },
      });
      const { items } = await service.checkDayOnly('t1', [
        { key: 'x', date: '2026-12-06', durationMinutes: 60 },
      ]);
      expect(items[0].conflicts.map((c) => c.code)).toEqual(['SHOP_CLOSED']);
    });

    it('avisa de día sobrecargado y nunca de solape', async () => {
      const service = makeService({
        dayOnly: [{ id: 'a', date: MONDAY, minutes: 500 }],
      });
      const { items } = await service.checkDayOnly('t1', [
        { key: 'x', date: MONDAY, durationMinutes: 60 },
      ]);
      const codes = items[0].conflicts.map((c) => c.code);
      expect(codes).toContain('DAY_OVERLOADED');
      expect(codes).not.toContain('MECHANIC_BUSY');
      expect(codes).not.toContain('CAPACITY_FULL');
    });

    it('no cuenta dos veces la visita ya guardada', async () => {
      const service = makeService({
        dayOnly: [{ id: 'a', date: MONDAY, minutes: 500 }],
      });
      const { items } = await service.checkDayOnly('t1', [
        { key: 'a', slotId: 'a', date: MONDAY, durationMinutes: 500 },
      ]);
      expect(items[0].conflicts).toEqual([]);
    });

    it('avisa si el mecánico está ausente ese día', async () => {
      const service = makeService({
        users: [
          {
            id: 'ana',
            displayName: 'Ana',
            email: 'ana@x',
            calendarColor: null,
            productivityPercent: 100,
            weeklySchedule: EVERY_DAY(SPLIT_SHIFT),
          },
        ],
        events: [
          {
            id: 'e1',
            title: 'Vacaciones',
            startAt: new Date('2026-12-06T23:00:00Z'),
            endAt: new Date('2026-12-07T23:00:00Z'),
            eventType: AgendaEventType.ABSENCE,
            blocksCapacity: true,
            userId: 'ana',
            bayId: null,
          },
        ],
      });
      const { items } = await service.checkDayOnly('t1', [
        { key: 'x', date: MONDAY, durationMinutes: 60, mechanicId: 'ana' },
      ]);
      expect(items[0].conflicts).toEqual([
        expect.objectContaining({
          code: 'MECHANIC_ABSENT',
          message: expect.stringContaining('Vacaciones'),
        }),
      ]);
    });
  });
});
