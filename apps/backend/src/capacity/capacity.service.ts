import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AgendaEventType,
  AgendaMode,
  BreakPolicy,
  Prisma,
  WorkSlotStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  addDaysToDateOnly,
  assertDateOnly,
  eachDateOnly,
  isoWeekday,
  minutesToHhmm,
  todayInZone,
  utcRangeForLocalDate,
  dateOnlyToDb,
  dbToDateOnly,
  utcToZoned,
  zonedToUtc,
} from '../common/time/zoned-time';
import {
  dayOnlyMinutesFor,
  exceedsDay,
  isOverloadedByDayOnly,
  loadPercentOf,
} from './lib/day-load';
import {
  WORK_SLOT_INCLUDE,
  toWorkSlotView,
} from '../work-slots/work-slot-view';
import {
  colorPoolDemand,
  containedIn,
  FitCandidate,
  findFits,
  freeIntervals,
  Interval,
  intersect,
  Lane,
  msToMinutes,
  normalize,
  occupancyProfile,
  outsideParts,
  overbookedMs,
  overbookedRanges,
  OverbookedRange,
  overlaps,
  pauses,
  ProfileStep,
  ResourceSet,
  subtract,
  totalMs,
  walkWorkingTime,
} from './capacity.engine';
import {
  defaultWeeklySchedule,
  parseWeeklySchedule,
  spansToMinutes,
  WeeklySchedule,
} from './weekly-schedule';

/** Cliente de base de datos: el servicio o una transacción en curso. */
export type Db = Prisma.TransactionClient;

/** Estados de slot que ocupan capacidad. */
export const CAPACITY_SLOT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.IN_PROGRESS,
  WorkSlotStatus.DONE,
];

const MINUTE = 60_000;

export type CapacityMechanic = {
  id: string;
  name: string;
  color: string | null;
  productivity: number;
  schedule: WeeklySchedule;
};

export type CapacityBay = { id: string; name: string; type: string };

export type ContextSlot = {
  id: string;
  start: number;
  end: number;
  mechanicId: string | null;
  bayId: string | null;
  requiresBay: boolean;
  label: string;
  status: WorkSlotStatus | null;
  appointmentId: string | null;
  workOrderId: string | null;
};

/** Visita de día sin hora: suma minutos al día, pero no ocupa hueco, carril ni elevador. */
export type ContextDayOnly = {
  id: string;
  /** 'AAAA-MM-DD' (día local del taller). */
  date: string;
  durationMinutes: number;
  mechanicId: string | null;
  requiresBay: boolean;
  label: string;
  appointmentId: string | null;
  workOrderId: string | null;
};

export type CapacityContext = {
  tenantId: string;
  timeZone: string;
  mode: AgendaMode;
  /** Modo efectivo (si no hay mecánicos o elevadores se usa capacidad global). */
  effectiveMode: AgendaMode;
  slotMinutes: number;
  parallelCapacity: number;
  breakPolicy: BreakPolicy;
  shopSchedule: WeeklySchedule;
  mechanics: CapacityMechanic[];
  bays: CapacityBay[];
  events: Array<{
    id: string;
    title: string;
    start: number;
    end: number;
    eventType: AgendaEventType;
    blocksCapacity: boolean;
    userId: string | null;
    bayId: string | null;
  }>;
  /** Solo las visitas con hora; las de solo día van en `dayOnly`, nunca aquí. */
  slots: ContextSlot[];
  dayOnly: ContextDayOnly[];
};

export type DayBooking = {
  id: string;
  kind: 'SLOT' | 'EVENT';
  clock: Interval;
  laneId: string | null;
  /** Parte del trabajo dentro del horario de su recurso (tiempo de trabajo). */
  demand: Interval[];
  /** Parte fuera del horario (antes de empezar o después de terminar la jornada). */
  outside: Interval[];
};

export type DayModel = {
  date: string;
  isClosed: boolean;
  dayInterval: Interval;
  /** Tramos del horario del taller (sin descontar cierres). */
  shopSpans: Interval[];
  /** Horario del taller menos cierres. */
  shopWorking: Interval[];
  closures: Interval[];
  lanes: Lane[];
  primary: ResourceSet;
  profile: ProfileStep[];
  bays: ResourceSet | null;
  baysProfile: ProfileStep[] | null;
  bookings: DayBooking[];
  bookedMinutes: number;
  /** Minutos de las visitas de ese día sin hora (no ocupan hueco). */
  dayOnlyMinutes: number;
  dayOnlySlots: ContextDayOnly[];
  overbookedMinutes: number;
  outsideHoursMinutes: number;
  overbookedRanges: OverbookedRange[];
};

export type SuggestOptions = {
  durationMinutes: number;
  /** Primer día a buscar (por defecto hoy). */
  fromDate?: string;
  /** No proponer antes de este instante (por defecto ahora). */
  notBefore?: Date;
  mechanicId?: string | null;
  bayId?: string | null;
  requiresBay?: boolean;
  preference?: 'AM' | 'PM' | 'ANY';
  limit?: number;
  horizonDays?: number;
  /** Slots a ignorar (p. ej. el que se está moviendo). */
  excludeSlotIds?: string[];
  /** Reservas aún no guardadas que también ocupan. */
  extraBookings?: Array<{
    start: Date;
    end: Date;
    mechanicId: string | null;
    bayId: string | null;
    requiresBay: boolean;
  }>;
  /** Para leer dentro de una transacción (ve lo ya escrito en ella). */
  db?: Db;
};

export type PlacementConflictCode =
  | 'SHOP_CLOSED'
  | 'SPANS_DAYS'
  | 'OUTSIDE_HOURS'
  | 'CROSSES_BREAK'
  | 'MECHANIC_ABSENT'
  | 'MECHANIC_BUSY'
  | 'BAY_BUSY'
  | 'CAPACITY_FULL'
  | 'NO_BAY_FREE'
  | 'DAY_OVERLOADED';

export type PlacementConflict = {
  code: PlacementConflictCode;
  message: string;
  /** Solo informativo (cruza el descanso): no requiere confirmación. */
  info?: boolean;
  range?: { start: Date; end: Date };
  slotIds?: string[];
};

export type PlacementCheckItem = {
  key: string;
  slotId?: string | null;
  startAt: Date;
  endAt?: Date | null;
  durationMinutes?: number | null;
  mechanicId?: string | null;
  bayId?: string | null;
  requiresBay?: boolean;
  label?: string | null;
};

export type DayPlanQuery = {
  date: string;
  durationMinutes?: number | null;
  requiresBay?: boolean;
  mechanicId?: string | null;
  bayId?: string | null;
  excludeSlotIds?: string[];
};

function userName(user: { displayName: string | null; email: string }) {
  return user.displayName?.trim() || user.email;
}

const PM_FALLBACK_MINUTES = 14 * 60;

/** Evento que quita tiempo a un recurso (ausencia o bloqueo; los cierres van aparte). */
function isAbsenceEvent(
  e: Pick<CapacityContext['events'][number], 'eventType' | 'blocksCapacity'>,
) {
  return (
    e.eventType !== AgendaEventType.CLOSURE &&
    (e.blocksCapacity || e.eventType === AgendaEventType.ABSENCE)
  );
}

/** Tramos en minutos locales de un día → intervalos UTC. */
function localSpansToUtc(
  date: string,
  spans: Array<{ start: number; end: number }>,
  timeZone: string,
) {
  return normalize(
    spans.map((span) => ({
      start: zonedToUtc(date, span.start, timeZone).getTime(),
      end: zonedToUtc(date, span.end, timeZone).getTime(),
    })),
  );
}

@Injectable()
export class CapacityService {
  constructor(private readonly prisma: PrismaService) {}

  async loadContext(
    tenantId: string,
    from: Date,
    to: Date,
    options: { excludeSlotIds?: string[]; db?: Db; now?: Date } = {},
  ): Promise<CapacityContext> {
    const db = options.db ?? this.prisma;
    const now = options.now ?? new Date();
    const [settings, users, bays, events, slots] = await Promise.all([
      db.tenantSettings.findUnique({ where: { tenantId } }),
      db.user.findMany({
        where: { tenantId, isSchedulable: true },
        select: {
          id: true,
          displayName: true,
          email: true,
          calendarColor: true,
          productivityPercent: true,
          weeklySchedule: true,
        },
        orderBy: [{ displayName: 'asc' }, { email: 'asc' }],
      }),
      db.bay.findMany({
        where: TenantPrisma.where(tenantId, { isActive: true }),
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, type: true },
      }),
      db.agendaEvent.findMany({
        where: TenantPrisma.where(tenantId, {
          startAt: { lt: to },
          endAt: { gt: from },
          appointment: null,
          OR: [
            { blocksCapacity: true },
            {
              eventType: {
                in: [AgendaEventType.CLOSURE, AgendaEventType.ABSENCE],
              },
            },
          ],
        }),
        select: {
          id: true,
          title: true,
          startAt: true,
          endAt: true,
          eventType: true,
          blocksCapacity: true,
          userId: true,
          bayId: true,
        },
      }),
      db.workSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          status: { in: CAPACITY_SLOT_STATUSES },
          startAt: { lt: to },
          // Un trabajo en curso que va con retraso sigue ocupando hasta ahora.
          OR: [
            { endAt: { gt: from } },
            {
              status: WorkSlotStatus.IN_PROGRESS,
              endAt: { gt: new Date(from.getTime() - 12 * 3600_000) },
            },
          ],
          ...(options.excludeSlotIds?.length
            ? { id: { notIn: options.excludeSlotIds } }
            : {}),
        }),
        select: {
          id: true,
          startAt: true,
          endAt: true,
          mechanicId: true,
          bayId: true,
          requiresBay: true,
          status: true,
          completedAt: true,
          label: true,
          appointmentId: true,
          workOrderId: true,
        },
      }),
    ]);

    const timeZone = settings?.timeZone ?? 'Europe/Madrid';
    const dayOnly = await this.loadDayOnly(
      db,
      tenantId,
      timeZone,
      from,
      to,
      options.excludeSlotIds,
    );

    const shopSchedule = parseWeeklySchedule(
      settings?.weeklySchedule,
      defaultWeeklySchedule(
        settings?.workdayStartTime ?? '08:00',
        settings?.workdayEndTime ?? '18:00',
      ),
    );
    const mode = settings?.agendaMode ?? AgendaMode.CAPACITY;
    const mechanics: CapacityMechanic[] = users.map((user) => ({
      id: user.id,
      name: userName(user),
      color: user.calendarColor,
      productivity:
        Math.min(100, Math.max(10, user.productivityPercent ?? 100)) / 100,
      schedule: parseWeeklySchedule(user.weeklySchedule, shopSchedule),
    }));

    let effectiveMode = mode;
    if (
      (mode === AgendaMode.MECHANICS || mode === AgendaMode.MIXED) &&
      mechanics.length === 0
    ) {
      effectiveMode = AgendaMode.CAPACITY;
    }
    if (mode === AgendaMode.BAYS && bays.length === 0)
      effectiveMode = AgendaMode.CAPACITY;
    if (
      mode === AgendaMode.MIXED &&
      bays.length === 0 &&
      mechanics.length > 0
    ) {
      effectiveMode = AgendaMode.MECHANICS;
    }

    const nowMs = now.getTime();
    return {
      tenantId,
      timeZone,
      mode,
      effectiveMode,
      slotMinutes: Math.max(5, settings?.slotMinutes ?? 15),
      parallelCapacity: Math.max(1, settings?.parallelCapacity ?? 2),
      breakPolicy: settings?.breakPolicy ?? BreakPolicy.MOVE_TO_NEXT_SPAN,
      shopSchedule,
      mechanics,
      bays,
      events: events.map((event) => ({
        id: event.id,
        title: event.title,
        start: event.startAt.getTime(),
        end: event.endAt.getTime(),
        eventType: event.eventType,
        blocksCapacity: event.blocksCapacity,
        userId: event.userId,
        bayId: event.bayId,
      })),
      slots: slots
        .filter((slot) => slot.startAt && slot.endAt)
        .map((slot) => {
          const start = slot.startAt!.getTime();
          let end = slot.endAt!.getTime();
          if (
            slot.status === WorkSlotStatus.IN_PROGRESS &&
            end < nowMs &&
            nowMs - end < 12 * 3600_000
          ) {
            end = nowMs; // va con retraso: ocupa hasta ahora
          }
          if (slot.status === WorkSlotStatus.DONE && slot.completedAt) {
            end = Math.max(
              start + 5 * MINUTE,
              Math.min(end, slot.completedAt.getTime()),
            ); // terminó antes: libera el resto
          }
          return {
            id: slot.id,
            start,
            end,
            mechanicId: slot.mechanicId,
            bayId: slot.bayId,
            requiresBay: slot.requiresBay,
            label: slot.label,
            status: slot.status,
            appointmentId: slot.appointmentId,
            workOrderId: slot.workOrderId,
          };
        }),
      dayOnly,
    };
  }

  /** Visitas de día sin hora cuyo día cae en [from, to) (días locales del taller). */
  private async loadDayOnly(
    db: Db | PrismaService,
    tenantId: string,
    timeZone: string,
    from: Date,
    to: Date,
    excludeSlotIds?: string[],
  ): Promise<ContextDayOnly[]> {
    if (!(to.getTime() > from.getTime())) return [];
    const firstDate = utcToZoned(from, timeZone).date;
    const lastDate = utcToZoned(new Date(to.getTime() - 1), timeZone).date;
    const rows = await db.workSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        status: WorkSlotStatus.PLANNED,
        startAt: null,
        scheduledDate: {
          gte: dateOnlyToDb(firstDate),
          lte: dateOnlyToDb(lastDate),
        },
        ...(excludeSlotIds?.length ? { id: { notIn: excludeSlotIds } } : {}),
      }),
      select: {
        id: true,
        scheduledDate: true,
        durationMinutes: true,
        mechanicId: true,
        requiresBay: true,
        label: true,
        appointmentId: true,
        workOrderId: true,
      },
    });
    return rows
      .filter((row) => row.scheduledDate)
      .map((row) => ({
        id: row.id,
        date: dbToDateOnly(row.scheduledDate!),
        durationMinutes: row.durationMinutes,
        mechanicId: row.mechanicId,
        requiresBay: row.requiresBay,
        label: row.label,
        appointmentId: row.appointmentId,
        workOrderId: row.workOrderId,
      }));
  }

  private usesMechanics(ctx: CapacityContext) {
    return (
      ctx.effectiveMode === AgendaMode.MECHANICS ||
      ctx.effectiveMode === AgendaMode.MIXED
    );
  }

  /** Construye los recursos, la demanda y el perfil de ocupación de un día local. */
  buildDay(ctx: CapacityContext, date: string): DayModel {
    const range = utcRangeForLocalDate(date, ctx.timeZone);
    const dayInterval = {
      start: range.start.getTime(),
      end: range.end.getTime(),
    };
    const weekday = String(isoWeekday(date));
    const toUtc = (spans: { start: number; end: number }[]) =>
      normalize(
        spans.map((span) => ({
          start: zonedToUtc(date, span.start, ctx.timeZone).getTime(),
          end: zonedToUtc(date, span.end, ctx.timeZone).getTime(),
        })),
      );

    const dayEvents = ctx.events.filter(
      (e) => e.start < dayInterval.end && e.end > dayInterval.start,
    );
    const closures = normalize(
      dayEvents
        .filter((e) => e.eventType === AgendaEventType.CLOSURE)
        .map((e) => ({ start: e.start, end: e.end })),
    );
    const shopSpans = toUtc(spansToMinutes(ctx.shopSchedule[weekday] ?? []));
    const shopWorking = subtract(shopSpans, closures);

    const isAbsence = isAbsenceEvent;
    const bayLanes = (): Lane[] =>
      ctx.bays.map((bay) => ({
        id: bay.id,
        kind: 'BAY' as const,
        name: bay.name,
        productivity: 1,
        working: subtract(
          shopWorking,
          dayEvents
            .filter((e) => isAbsence(e) && e.bayId === bay.id)
            .map((e) => ({ start: e.start, end: e.end })),
        ),
      }));

    const daySlots = ctx.slots.filter(
      (s) => s.start < dayInterval.end && s.end > dayInterval.start,
    );
    // Eventos del taller (sin mecánico ni elevador) que bloquean: ocupan un recurso cualquiera.
    const shopEvents = dayEvents.filter(
      (e) => isAbsence(e) && !e.userId && !e.bayId,
    );

    let lanes: Lane[];
    let pooled = false;
    let laneKeyOf: (slot: ContextSlot) => string | null;
    switch (ctx.effectiveMode) {
      case AgendaMode.MECHANICS:
      case AgendaMode.MIXED:
        lanes = this.buildMechanicLanes(ctx, date, shopWorking, dayEvents);
        laneKeyOf = (s) => s.mechanicId;
        break;
      case AgendaMode.BAYS:
        lanes = bayLanes();
        laneKeyOf = (s) => s.bayId;
        break;
      default:
        lanes = Array.from({ length: ctx.parallelCapacity }, (_, index) => ({
          id: `pool:${index + 1}`,
          kind: 'POOL' as const,
          name: `Puesto ${index + 1}`,
          productivity: 1,
          working: shopWorking,
        }));
        pooled = true;
        laneKeyOf = () => null;
    }

    const laneById = new Map(lanes.map((lane) => [lane.id, lane]));
    const primary: ResourceSet = {
      lanes,
      pooled,
      explicit: new Map(lanes.map((lane) => [lane.id, [] as Interval[]])),
      floating: [],
    };
    const bookings: DayBooking[] = [];
    for (const slot of daySlots) {
      const clock = intersect(
        [{ start: slot.start, end: slot.end }],
        [dayInterval],
      )[0];
      if (!clock) continue;
      const key = laneKeyOf(slot);
      const lane = key ? laneById.get(key) : undefined;
      const base = lane ? lane.working : shopWorking;
      const demand = intersect([clock], base);
      if (lane) primary.explicit.get(lane.id)!.push(...demand);
      else primary.floating.push(...demand);
      bookings.push({
        id: slot.id,
        kind: 'SLOT',
        clock,
        laneId: lane?.id ?? null,
        demand,
        outside: outsideParts(clock, base),
      });
    }
    for (const event of shopEvents) {
      const clock = { start: event.start, end: event.end };
      const demand = intersect([clock], shopWorking);
      primary.floating.push(...demand);
      bookings.push({
        id: `event:${event.id}`,
        kind: 'EVENT',
        clock,
        laneId: null,
        demand,
        outside: [],
      });
    }

    let bays: ResourceSet | null = null;
    if (ctx.effectiveMode === AgendaMode.MIXED) {
      const lanesOfBays = bayLanes();
      const bayById = new Map(lanesOfBays.map((lane) => [lane.id, lane]));
      bays = {
        lanes: lanesOfBays,
        pooled: false,
        explicit: new Map(
          lanesOfBays.map((lane) => [lane.id, [] as Interval[]]),
        ),
        floating: [],
      };
      for (const slot of daySlots) {
        if (!slot.bayId && !slot.requiresBay) continue;
        const clock = { start: slot.start, end: slot.end };
        const bay = slot.bayId ? bayById.get(slot.bayId) : undefined;
        const demand = intersect([clock], bay ? bay.working : shopWorking);
        if (bay) bays.explicit.get(bay.id)!.push(...demand);
        else bays.floating.push(...demand);
      }
    }

    const profile = occupancyProfile(primary, dayInterval);
    const baysProfile = bays ? occupancyProfile(bays, dayInterval) : null;
    const slotBookings = bookings.filter((b) => b.kind === 'SLOT');
    const dayOnlySlots = (ctx.dayOnly ?? []).filter(
      (item) => item.date === date,
    );

    return {
      date,
      isClosed:
        lanes.length === 0
          ? shopWorking.length === 0
          : lanes.every((lane) => lane.working.length === 0),
      dayInterval,
      shopSpans,
      shopWorking,
      closures,
      lanes,
      primary,
      profile,
      bays,
      baysProfile,
      bookings,
      bookedMinutes: msToMinutes(
        slotBookings.reduce((sum, b) => sum + totalMs(b.demand), 0),
      ),
      dayOnlyMinutes: dayOnlyMinutesFor(dayOnlySlots, date),
      dayOnlySlots,
      overbookedMinutes: msToMinutes(overbookedMs(profile)),
      outsideHoursMinutes: msToMinutes(
        slotBookings.reduce((sum, b) => sum + totalMs(b.outside), 0),
      ),
      overbookedRanges: overbookedRanges(profile),
    };
  }

  /** Horario de cada mecánico ese día: su horario ∩ el del taller, menos sus ausencias. */
  private buildMechanicLanes(
    ctx: CapacityContext,
    date: string,
    shopWorking: Interval[],
    dayEvents: CapacityContext['events'],
  ): Lane[] {
    const weekday = String(isoWeekday(date));
    return ctx.mechanics.map((m) => {
      const absences = dayEvents
        .filter((e) => isAbsenceEvent(e) && e.userId === m.id)
        .map((e) => ({ start: e.start, end: e.end }));
      return {
        id: m.id,
        kind: 'MECHANIC' as const,
        name: m.name,
        color: m.color,
        productivity: m.productivity,
        working: subtract(
          intersect(
            localSpansToUtc(
              date,
              spansToMinutes(m.schedule[weekday] ?? []),
              ctx.timeZone,
            ),
            shopWorking,
          ),
          absences,
        ),
      };
    });
  }

  /**
   * Filas por mecánico de un día aunque la agenda no planifique por mecánicos
   * (modo capacidad): su horario y lo que tienen asignado.
   */
  mechanicLaneSummaries(ctx: CapacityContext, day: DayModel) {
    const dayEvents = ctx.events.filter(
      (e) => e.start < day.dayInterval.end && e.end > day.dayInterval.start,
    );
    return this.buildMechanicLanes(
      ctx,
      day.date,
      day.shopWorking,
      dayEvents,
    ).map((lane) => {
      const busy = normalize(
        ctx.slots
          .filter(
            (s) =>
              s.mechanicId === lane.id &&
              s.start < day.dayInterval.end &&
              s.end > day.dayInterval.start,
          )
          .map((s) => ({ start: s.start, end: s.end })),
      );
      return {
        id: lane.id,
        availableMinutes: msToMinutes(
          totalMs(lane.working) * lane.productivity,
        ),
        bookedMinutes: msToMinutes(totalMs(intersect(busy, lane.working))),
        working: lane.working.map((i) => ({
          start: new Date(i.start),
          end: new Date(i.end),
        })),
      };
    });
  }

  /**
   * Primer día abierto a partir de `fromDate` (incluido), según el horario del
   * taller, sus cierres y, si se planifica por mecánicos, quién trabaja.
   */
  async nextOpenDate(
    tenantId: string,
    fromDate: string,
    horizonDays = 14,
  ): Promise<string> {
    assertDateOnly(fromDate, 'fromDate');
    const timeZone = await this.getTimeZone(tenantId);
    const to = addDaysToDateOnly(fromDate, horizonDays);
    const ctx = await this.loadContext(
      tenantId,
      utcRangeForLocalDate(fromDate, timeZone).start,
      utcRangeForLocalDate(to, timeZone).end,
    );
    for (const date of eachDateOnly(fromDate, to, horizonDays + 1)) {
      if (!this.buildDay(ctx, date).isClosed) return date;
    }
    return fromDate;
  }

  async getDays(tenantId: string, from: string, to: string) {
    assertDateOnly(from, 'from');
    assertDateOnly(to, 'to');
    if (from > to)
      throw new BadRequestException(
        'La fecha inicial debe ser anterior a la final',
      );
    const dates = eachDateOnly(from, to, 62);
    const settingsTz = await this.getTimeZone(tenantId);
    const start = utcRangeForLocalDate(from, settingsTz).start;
    const end = utcRangeForLocalDate(to, settingsTz).end;
    const ctx = await this.loadContext(tenantId, start, end);

    return {
      mode: ctx.mode,
      effectiveMode: ctx.effectiveMode,
      timeZone: ctx.timeZone,
      slotMinutes: ctx.slotMinutes,
      breakPolicy: ctx.breakPolicy,
      days: dates.map((date) => this.summarizeDay(this.buildDay(ctx, date))),
    };
  }

  summarizeDay(day: DayModel) {
    const poolBusy = day.primary.pooled
      ? colorPoolDemand(day.lanes, day.primary.floating)
      : null;
    const lanes = day.lanes.map((lane) => {
      const workingMs = totalMs(lane.working);
      const busy = normalize(
        (poolBusy
          ? poolBusy.get(lane.id)
          : day.primary.explicit.get(lane.id)) ?? [],
      );
      return {
        id: lane.id,
        kind: lane.kind,
        name: lane.name,
        color: lane.color ?? null,
        availableMinutes: msToMinutes(workingMs * lane.productivity),
        bookedMinutes: msToMinutes(totalMs(intersect(busy, lane.working))),
        working: lane.working.map((i) => ({
          start: new Date(i.start),
          end: new Date(i.end),
        })),
      };
    });
    const availableMinutes = lanes.reduce(
      (sum, lane) => sum + lane.availableMinutes,
      0,
    );
    const totalMinutes = day.bookedMinutes + day.dayOnlyMinutes;
    return {
      date: day.date,
      isClosed: day.isClosed,
      availableMinutes,
      bookedMinutes: day.bookedMinutes,
      /** Minutos de visitas de ese día sin hora (no ocupan hueco ni carril). */
      dayOnlyMinutes: day.dayOnlyMinutes,
      /** Con hora + sin hora: sobre este total se calculan la carga y la sobrecarga. */
      totalMinutes,
      /** Alias histórico de `overbookedMinutes`. */
      overflowMinutes: day.overbookedMinutes,
      overbookedMinutes: day.overbookedMinutes,
      outsideHoursMinutes: day.outsideHoursMinutes,
      overbooked:
        day.overbookedMinutes > 0 ||
        isOverloadedByDayOnly({
          bookedMinutes: day.bookedMinutes,
          dayOnlyMinutes: day.dayOnlyMinutes,
          availableMinutes,
        }),
      loadPercent: loadPercentOf(totalMinutes, availableMinutes),
      lanes,
    };
  }

  /** Horario aplicable a un trabajo: el del mecánico (si se planifica por mecánicos) o el del taller. */
  workingFor(
    ctx: CapacityContext,
    day: DayModel,
    mechanicId?: string | null,
    bayId?: string | null,
  ): Interval[] {
    if (mechanicId && this.usesMechanics(ctx)) {
      const lane = day.lanes.find((l) => l.id === mechanicId);
      if (lane) return lane.working;
    }
    if (bayId && ctx.effectiveMode === AgendaMode.BAYS) {
      const lane = day.lanes.find((l) => l.id === bayId);
      if (lane) return lane.working;
    }
    return day.shopWorking;
  }

  /** Huecos de un día para un trabajo concreto (recurso y elevador según el modo). */
  findFitsForDay(
    ctx: CapacityContext,
    day: DayModel,
    job: {
      durationMinutes: number;
      mechanicId?: string | null;
      bayId?: string | null;
      requiresBay?: boolean;
    },
    opts: {
      earliest: number;
      limit: number;
      distinct: 'none' | 'start' | 'gap';
      window?: Interval | null;
    },
  ): FitCandidate[] {
    const laneIds =
      job.mechanicId && this.usesMechanics(ctx)
        ? [job.mechanicId]
        : job.bayId && ctx.effectiveMode === AgendaMode.BAYS
          ? [job.bayId]
          : null;
    const useBays =
      ctx.effectiveMode === AgendaMode.MIXED &&
      (job.requiresBay || job.bayId) &&
      day.bays;
    const bays =
      useBays && day.bays
        ? job.bayId
          ? {
              ...day.bays,
              lanes: day.bays.lanes.filter((bay) => bay.id === job.bayId),
            }
          : day.bays
        : null;
    return findFits({
      durationMs: Math.round(job.durationMinutes) * MINUTE,
      earliest: opts.earliest,
      stepMs: ctx.slotMinutes * MINUTE,
      limit: opts.limit,
      breakPolicy: ctx.breakPolicy,
      primary: day.primary,
      primaryProfile: day.profile,
      laneIds,
      bays,
      baysProfile: day.baysProfile ?? undefined,
      preferredLaneId: job.mechanicId,
      window: opts.window ?? null,
      distinct: opts.distinct,
    });
  }

  /** Mecánico y elevador que resultan de una propuesta. */
  resourcesOfFit(
    ctx: CapacityContext,
    fit: FitCandidate,
    job: { mechanicId?: string | null; bayId?: string | null },
  ) {
    const mechanicId = this.usesMechanics(ctx)
      ? fit.laneId
      : (job.mechanicId ?? null);
    const bayId =
      fit.bayId ??
      (ctx.effectiveMode === AgendaMode.BAYS
        ? fit.laneId
        : (job.bayId ?? null));
    return { mechanicId, bayId };
  }

  private amPmWindow(
    ctx: CapacityContext,
    day: DayModel,
    preference: 'AM' | 'PM' | 'ANY' | undefined,
  ): Interval | null {
    if (!preference || preference === 'ANY') return null;
    const split =
      day.shopSpans.length >= 2
        ? { amEnd: day.shopSpans[0].end, pmStart: day.shopSpans[1].start }
        : {
            amEnd: zonedToUtc(
              day.date,
              PM_FALLBACK_MINUTES,
              ctx.timeZone,
            ).getTime(),
            pmStart: zonedToUtc(
              day.date,
              PM_FALLBACK_MINUTES,
              ctx.timeZone,
            ).getTime(),
          };
    return preference === 'AM'
      ? { start: day.dayInterval.start, end: split.amEnd }
      : { start: split.pmStart, end: day.dayInterval.end };
  }

  async suggest(tenantId: string, options: SuggestOptions) {
    const durationMinutes = Math.round(options.durationMinutes);
    if (!Number.isFinite(durationMinutes) || durationMinutes < 5) {
      throw new BadRequestException('La duración mínima es de 5 minutos');
    }
    const timeZone = await this.getTimeZone(tenantId, options.db);
    const now = options.notBefore ?? new Date();
    const fromDate = options.fromDate
      ? assertDateOnly(options.fromDate)
      : todayInZone(timeZone, now);
    const horizon = Math.min(Math.max(options.horizonDays ?? 21, 1), 62);
    const limit = Math.min(Math.max(options.limit ?? 6, 1), 30);
    const lastDate = addDaysToDateOnly(fromDate, horizon - 1);

    const ctx = await this.loadContext(
      tenantId,
      utcRangeForLocalDate(fromDate, timeZone).start,
      utcRangeForLocalDate(lastDate, timeZone).end,
      { excludeSlotIds: options.excludeSlotIds, db: options.db },
    );
    for (const [index, extra] of (options.extraBookings ?? []).entries()) {
      ctx.slots.push({
        id: `pending:${index}`,
        start: extra.start.getTime(),
        end: extra.end.getTime(),
        mechanicId: extra.mechanicId,
        bayId: extra.bayId,
        requiresBay: extra.requiresBay,
        label: 'Pendiente',
        status: null,
        appointmentId: null,
        workOrderId: null,
      });
    }
    const mechanicById = new Map(ctx.mechanics.map((m) => [m.id, m]));
    const bayById = new Map(ctx.bays.map((b) => [b.id, b]));
    const job = {
      durationMinutes,
      mechanicId: options.mechanicId ?? null,
      bayId: options.bayId ?? null,
      requiresBay: options.requiresBay ?? false,
    };

    const suggestions: Array<{
      date: string;
      startAt: Date;
      endAt: Date;
      mechanicId: string | null;
      mechanicName: string | null;
      bayId: string | null;
      bayName: string | null;
      laneId: string;
      crossesBreak: boolean;
      gapStart: Date | null;
      gapEnd: Date | null;
      gapMinutes: number | null;
    }> = [];

    let maxDailyMs = 0;
    let cursor = fromDate;
    while (suggestions.length < limit && cursor <= lastDate) {
      const day = this.buildDay(ctx, cursor);
      if (!day.isClosed && !this.dayOnlyFillsDay(day, durationMinutes)) {
        const candidateLanes =
          job.mechanicId && this.usesMechanics(ctx)
            ? day.lanes.filter((l) => l.id === job.mechanicId)
            : day.lanes;
        maxDailyMs = Math.max(
          maxDailyMs,
          ...candidateLanes.map((lane) => totalMs(lane.working)),
        );
        const fits = this.findFitsForDay(ctx, day, job, {
          earliest: now.getTime(),
          limit: limit - suggestions.length,
          distinct: 'gap',
          window: this.amPmWindow(ctx, day, options.preference),
        });
        for (const fit of fits) {
          const { mechanicId, bayId } = this.resourcesOfFit(ctx, fit, job);
          suggestions.push({
            date: cursor,
            startAt: new Date(fit.start),
            endAt: new Date(fit.end),
            mechanicId,
            mechanicName: mechanicId
              ? (mechanicById.get(mechanicId)?.name ?? null)
              : null,
            bayId,
            bayName: bayId ? (bayById.get(bayId)?.name ?? null) : null,
            laneId: fit.laneId,
            crossesBreak: fit.crossesBreak,
            gapStart: fit.gapStart != null ? new Date(fit.gapStart) : null,
            gapEnd: fit.gapEnd != null ? new Date(fit.gapEnd) : null,
            gapMinutes:
              fit.gapStart != null && fit.gapEnd != null
                ? msToMinutes(fit.gapEnd - fit.gapStart)
                : null,
          });
        }
      }
      cursor = addDaysToDateOnly(cursor, 1);
    }

    const tooLong =
      suggestions.length === 0 &&
      maxDailyMs > 0 &&
      durationMinutes * MINUTE > maxDailyMs;
    return {
      mode: ctx.effectiveMode,
      durationMinutes,
      breakPolicy: ctx.breakPolicy,
      suggestions,
      reason: tooLong ? ('TOO_LONG_FOR_A_DAY' as const) : null,
      maxDailyMinutes: msToMinutes(maxDailyMs),
    };
  }

  /** Con visitas sin hora ese día, no cabe el trabajo si reservado + sin hora + duración supera lo disponible. */
  private dayOnlyFillsDay(day: DayModel, durationMinutes: number) {
    if (day.dayOnlyMinutes <= 0) return false;
    const availableMinutes = day.lanes.reduce(
      (sum, lane) =>
        sum + msToMinutes(totalMs(lane.working) * lane.productivity),
      0,
    );
    return exceedsDay({
      bookedMinutes: day.bookedMinutes,
      dayOnlyMinutes: day.dayOnlyMinutes,
      extraMinutes: durationMinutes,
      availableMinutes,
    });
  }

  /**
   * Fin de un trabajo que empieza en `startAt` y dura `durationMinutes` de
   * trabajo efectivo (salta descansos del mecánico o del taller). Si no cabe en
   * el día o empieza fuera de horario, devuelve el fin "de reloj".
   */
  async computeEnd(
    tenantId: string,
    startAt: Date,
    durationMinutes: number,
    mechanicId?: string | null,
    db?: Db,
  ): Promise<Date> {
    const timeZone = await this.getTimeZone(tenantId, db);
    const { date } = utcToZoned(startAt, timeZone);
    const range = utcRangeForLocalDate(date, timeZone);
    const ctx = await this.loadContext(tenantId, range.start, range.end, {
      db,
    });
    return new Date(
      this.endInContext(ctx, startAt.getTime(), durationMinutes, mechanicId),
    );
  }

  /**
   * Primer instante de trabajo a partir de `at` ese mismo día (si cae en un
   * descanso, el final del descanso). Si ya no se trabaja ese día, `at`.
   */
  async workingStartFrom(
    tenantId: string,
    at: Date,
    mechanicId?: string | null,
    db?: Db,
  ): Promise<Date> {
    const timeZone = await this.getTimeZone(tenantId, db);
    const { date } = utcToZoned(at, timeZone);
    const range = utcRangeForLocalDate(date, timeZone);
    const ctx = await this.loadContext(tenantId, range.start, range.end, {
      db,
    });
    const day = this.buildDay(ctx, date);
    const next = this.workingFor(ctx, day, mechanicId)
      .filter((interval) => interval.end > at.getTime())
      .sort((a, b) => a.start - b.start)[0];
    return new Date(next ? Math.max(next.start, at.getTime()) : at.getTime());
  }

  private endInContext(
    ctx: CapacityContext,
    start: number,
    durationMinutes: number,
    mechanicId?: string | null,
    bayId?: string | null,
  ): number {
    const { date } = utcToZoned(new Date(start), ctx.timeZone);
    const day = this.buildDay(ctx, date);
    const working = this.workingFor(ctx, day, mechanicId, bayId);
    const segments = walkWorkingTime(working, start, durationMinutes * MINUTE);
    return segments
      ? segments[segments.length - 1].end
      : start + durationMinutes * MINUTE;
  }

  /** Minutos de trabajo (sin descansos) entre dos instantes. Si no hay horario, minutos de reloj. */
  async workingMinutesBetween(
    tenantId: string,
    startAt: Date,
    endAt: Date,
    mechanicId?: string | null,
    db?: Db,
  ): Promise<number> {
    const clockMinutes = Math.max(
      0,
      Math.round((endAt.getTime() - startAt.getTime()) / MINUTE),
    );
    if (clockMinutes === 0) return 0;
    const timeZone = await this.getTimeZone(tenantId, db);
    const fromDate = utcToZoned(startAt, timeZone).date;
    const toDate = utcToZoned(new Date(endAt.getTime() - 1), timeZone).date;
    const ctx = await this.loadContext(
      tenantId,
      utcRangeForLocalDate(fromDate, timeZone).start,
      utcRangeForLocalDate(toDate, timeZone).end,
      { db },
    );
    let ms = 0;
    for (const date of eachDateOnly(fromDate, toDate, 62)) {
      const day = this.buildDay(ctx, date);
      ms += totalMs(
        intersect(
          [{ start: startAt.getTime(), end: endAt.getTime() }],
          this.workingFor(ctx, day, mechanicId),
        ),
      );
    }
    return ms > 0 ? msToMinutes(ms) : clockMinutes;
  }

  /**
   * Agenda de un día con sus huecos libres: horario y descansos, trabajos ya
   * reservados, huecos (y dónde cabe un trabajo de la duración pedida) y carga.
   */
  async getDayPlan(tenantId: string, query: DayPlanQuery, db?: Db) {
    const date = assertDateOnly(query.date);
    const timeZone = await this.getTimeZone(tenantId, db);
    const now = new Date();
    const range = utcRangeForLocalDate(date, timeZone);
    const excludeSlotIds = query.excludeSlotIds ?? [];
    const ctx = await this.loadContext(tenantId, range.start, range.end, {
      excludeSlotIds,
      db,
    });
    const day = this.buildDay(ctx, date);
    const summary = this.summarizeDay(day);
    const client = db ?? this.prisma;
    const isToday = date === todayInZone(timeZone, now);
    const isPast = range.end.getTime() <= now.getTime();

    const [slotRows, dayOnlyRows, absenceRows] = await Promise.all([
      client.workSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          status: { in: CAPACITY_SLOT_STATUSES },
          startAt: { lt: range.end },
          endAt: { gt: range.start },
        }),
        include: WORK_SLOT_INCLUDE,
        orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
      }),
      // Visitas de ese día sin hora: no ocupan hueco, solo suman minutos al día.
      client.workSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          status: WorkSlotStatus.PLANNED,
          startAt: null,
          scheduledDate: dateOnlyToDb(date),
          ...(excludeSlotIds.length ? { id: { notIn: excludeSlotIds } } : {}),
        }),
        include: WORK_SLOT_INCLUDE,
        orderBy: [{ createdAt: 'asc' }],
      }),
      client.agendaEvent.findMany({
        where: TenantPrisma.where(tenantId, {
          startAt: { lt: range.end },
          endAt: { gt: range.start },
          appointment: null,
          OR: [
            { blocksCapacity: true },
            {
              eventType: {
                in: [AgendaEventType.ABSENCE, AgendaEventType.CLOSURE],
              },
            },
          ],
        }),
        select: {
          id: true,
          title: true,
          startAt: true,
          endAt: true,
          eventType: true,
          userId: true,
          bayId: true,
        },
      }),
    ]);

    const items = slotRows.map(toWorkSlotView).map((slot) => {
      const clock = {
        start: slot.startAt!.getTime(),
        end: slot.endAt!.getTime(),
      };
      const working = this.workingFor(
        ctx,
        day,
        slot.mechanic?.id,
        slot.bay?.id,
      );
      const covered = intersect([clock], working);
      const outside = outsideParts(clock, working);
      const conflicts: PlacementConflictCode[] = [];
      if (outside.length > 0 && !day.isClosed) conflicts.push('OUTSIDE_HOURS');
      if (
        day.overbookedRanges.some((r) =>
          covered.some((c) => c.start < r.end && r.start < c.end),
        )
      ) {
        conflicts.push('CAPACITY_FULL');
      }
      return {
        slotId: slot.id,
        label: slot.label,
        status: slot.status,
        isPinned: slot.isPinned,
        start: slot.startAt!,
        end: slot.endAt!,
        segments: (covered.length ? covered : [clock]).map((i) => ({
          start: new Date(i.start),
          end: new Date(i.end),
        })),
        durationMinutes: slot.durationMinutes,
        isExcluded: excludeSlotIds.includes(slot.id),
        requiresBay: slot.requiresBay,
        appointment: slot.appointment
          ? {
              id: slot.appointment.id,
              title: slot.appointment.title,
              status: slot.appointment.status,
            }
          : null,
        workOrder: slot.workOrder
          ? {
              id: slot.workOrder.id,
              internalNumber: slot.workOrder.internalNumber,
            }
          : null,
        vehicle: slot.vehicle,
        customerName: slot.customer.name,
        mechanic: slot.mechanic
          ? { id: slot.mechanic.id, name: slot.mechanic.name }
          : null,
        bay: slot.bay ? { id: slot.bay.id, name: slot.bay.name } : null,
        conflicts,
      };
    });

    // Huecos: tiempo con algún recurso libre (el mecánico pedido, si se planifica por mecánicos).
    const laneFilter =
      query.mechanicId && this.usesMechanics(ctx) ? query.mechanicId : null;
    let free = freeIntervals(day.profile, laneFilter);
    if (
      ctx.effectiveMode === AgendaMode.MIXED &&
      query.requiresBay &&
      day.bays &&
      day.baysProfile
    ) {
      const anyBayFree = normalize(
        day.bays.lanes.flatMap((bay) =>
          freeIntervals(day.baysProfile!, bay.id),
        ),
      );
      free = intersect(free, anyBayFree);
    }
    if (isToday) {
      const step = ctx.slotMinutes * MINUTE;
      const from = Math.ceil(now.getTime() / step) * step;
      free = intersect(free, [{ start: from, end: day.dayInterval.end }]);
    } else if (isPast) {
      free = [];
    }
    const durationMinutes =
      query.durationMinutes && query.durationMinutes >= 5
        ? Math.round(query.durationMinutes)
        : null;
    const job = {
      durationMinutes: durationMinutes ?? 0,
      mechanicId: query.mechanicId ?? null,
      bayId: query.bayId ?? null,
      requiresBay: query.requiresBay ?? false,
    };
    const mechanicById = new Map(ctx.mechanics.map((m) => [m.id, m]));
    const bayById = new Map(ctx.bays.map((b) => [b.id, b]));
    const gaps = free.map((gap) => {
      const steps = day.profile.filter(
        (s) => s.start < gap.end && gap.start < s.end,
      );
      const freeCounts = steps.map((s) => Math.max(0, s.free));
      const freeResources = day.primary.pooled
        ? []
        : day.lanes
            .filter((lane) =>
              containedIn(gap, freeIntervals(day.profile, lane.id)),
            )
            .map((lane) => ({ id: lane.id, name: lane.name }));
      let fit: {
        start: Date;
        end: Date;
        mechanicId: string | null;
        mechanicName: string | null;
        bayId: string | null;
        bayName: string | null;
        crossesBreak: boolean;
      } | null = null;
      if (durationMinutes) {
        const candidate = this.findFitsForDay(ctx, day, job, {
          earliest: Math.max(now.getTime(), gap.start),
          limit: 1,
          distinct: 'start',
          window: gap,
        })[0];
        if (candidate) {
          const resources = this.resourcesOfFit(ctx, candidate, job);
          fit = {
            start: new Date(candidate.start),
            end: new Date(candidate.end),
            mechanicId: resources.mechanicId,
            mechanicName: resources.mechanicId
              ? (mechanicById.get(resources.mechanicId)?.name ?? null)
              : null,
            bayId: resources.bayId,
            bayName: resources.bayId
              ? (bayById.get(resources.bayId)?.name ?? null)
              : null,
            crossesBreak: candidate.crossesBreak,
          };
        }
      }
      return {
        start: new Date(gap.start),
        end: new Date(gap.end),
        minutes: msToMinutes(gap.end - gap.start),
        freeLanes: {
          min: freeCounts.length ? Math.min(...freeCounts) : 0,
          max: freeCounts.length ? Math.max(...freeCounts) : 0,
        },
        totalLanes: day.lanes.length,
        freeResources,
        fit,
      };
    });

    const breaks: Interval[] = [];
    for (let i = 1; i < day.shopSpans.length; i++) {
      breaks.push({
        start: day.shopSpans[i - 1].end,
        end: day.shopSpans[i].start,
      });
    }
    const longestLaneMs = Math.max(
      0,
      ...day.lanes.map((lane) => totalMs(lane.working)),
    );
    const toRange = (i: Interval) => ({
      start: new Date(i.start),
      end: new Date(i.end),
    });

    return {
      date,
      timeZone,
      mode: ctx.mode,
      effectiveMode: ctx.effectiveMode,
      slotMinutes: ctx.slotMinutes,
      breakPolicy: ctx.breakPolicy,
      isClosed: day.isClosed,
      isToday,
      isPast,
      shop: {
        spans: day.shopSpans.map(toRange),
        working: day.shopWorking.map(toRange),
        breaks: breaks.map(toRange),
      },
      closures: absenceRows
        .filter((e) => e.eventType === AgendaEventType.CLOSURE)
        .map((e) => ({
          id: e.id,
          title: e.title,
          start: e.startAt,
          end: e.endAt,
        })),
      absences: absenceRows
        .filter((e) => e.eventType !== AgendaEventType.CLOSURE)
        .map((e) => ({
          id: e.id,
          title: e.title,
          start: e.startAt,
          end: e.endAt,
          mechanicId: e.userId,
          bayId: e.bayId,
        })),
      resources: summary.lanes.map((lane) => ({
        id: lane.id,
        kind: lane.kind,
        name: lane.name,
        color: lane.color,
        working: lane.working,
        free: day.primary.pooled
          ? []
          : freeIntervals(day.profile, lane.id).map(toRange),
        availableMinutes: lane.availableMinutes,
        bookedMinutes: lane.bookedMinutes,
      })),
      items,
      /** Visitas de este día sin hora (no ocupan hueco ni carril). */
      dayOnlyItems: dayOnlyRows
        .filter((row) => row.scheduledDate)
        .map(toWorkSlotView),
      gaps,
      load: {
        availableMinutes: summary.availableMinutes,
        bookedMinutes: summary.bookedMinutes,
        dayOnlyMinutes: summary.dayOnlyMinutes,
        totalMinutes: summary.totalMinutes,
        freeMinutes: Math.max(
          0,
          summary.availableMinutes - summary.totalMinutes,
        ),
        overbookedMinutes: summary.overbookedMinutes,
        outsideHoursMinutes: summary.outsideHoursMinutes,
        loadPercent: summary.loadPercent,
      },
      overbooked: summary.overbooked,
      overbookedRanges: day.overbookedRanges.map((r) => ({
        ...toRange(r),
        demand: r.demand,
        capacity: r.capacity,
      })),
      request: {
        durationMinutes,
        requiresBay: job.requiresBay,
        mechanicId: job.mechanicId,
        reason:
          durationMinutes &&
          !day.isClosed &&
          longestLaneMs > 0 &&
          durationMinutes * MINUTE > longestLaneMs
            ? ('LONGER_THAN_DAY' as const)
            : null,
        maxDailyMinutes: msToMinutes(longestLaneMs),
      },
    };
  }

  /**
   * Comprueba colocaciones (hechas a mano o aún sin guardar) contra la agenda y
   * entre sí. No bloquea: devuelve avisos para que el usuario decida.
   */
  async checkPlacements(
    tenantId: string,
    items: PlacementCheckItem[],
    options: { excludeSlotIds?: string[]; db?: Db } = {},
  ) {
    if (items.length === 0) return { items: [] };
    const timeZone = await this.getTimeZone(tenantId, options.db);
    const guessEnd = (item: PlacementCheckItem) =>
      item.endAt?.getTime() ??
      item.startAt.getTime() +
        Math.max(5, item.durationMinutes ?? 60) * 3 * MINUTE;
    const firstDate = utcToZoned(
      new Date(Math.min(...items.map((i) => i.startAt.getTime()))),
      timeZone,
    ).date;
    const lastDate = addDaysToDateOnly(
      utcToZoned(new Date(Math.max(...items.map(guessEnd))), timeZone).date,
      1,
    );
    const exclude = [
      ...(options.excludeSlotIds ?? []),
      ...items
        .map((item) => item.slotId)
        .filter((id): id is string => Boolean(id)),
    ];
    const ctx = await this.loadContext(
      tenantId,
      utcRangeForLocalDate(firstDate, timeZone).start,
      utcRangeForLocalDate(lastDate, timeZone).end,
      { excludeSlotIds: exclude, db: options.db },
    );
    const hhmm = (ms: number) =>
      minutesToHhmm(utcToZoned(new Date(ms), timeZone).minutes);
    const span = (i: Interval) => `${hhmm(i.start)}–${hhmm(i.end)}`;
    const mechanicName = new Map(ctx.mechanics.map((m) => [m.id, m.name]));
    const bayName = new Map(ctx.bays.map((b) => [b.id, b.name]));

    const resolved = items.map((item) => {
      const start = item.startAt.getTime();
      const end =
        item.endAt?.getTime() ??
        this.endInContext(
          ctx,
          start,
          Math.max(5, item.durationMinutes ?? 60),
          item.mechanicId,
          item.bayId,
        );
      const slot: ContextSlot = {
        id: item.slotId ?? `pending:${item.key}`,
        start,
        end,
        mechanicId: item.mechanicId ?? null,
        bayId: item.bayId ?? null,
        requiresBay: item.requiresBay ?? false,
        label: item.label?.trim() || 'Esta visita',
        status: null,
        appointmentId: null,
        workOrderId: null,
      };
      return { item, slot };
    });

    const results = resolved.map(({ item, slot }, index) => {
      const others = resolved.filter((_, j) => j !== index).map((r) => r.slot);
      const baseCtx: CapacityContext = {
        ...ctx,
        slots: [...ctx.slots, ...others],
      };
      const withCtx: CapacityContext = {
        ...baseCtx,
        slots: [...baseCtx.slots, slot],
      };
      const date = utcToZoned(new Date(slot.start), timeZone).date;
      const day = this.buildDay(baseCtx, date);
      const dayWith = this.buildDay(withCtx, date);
      const clock = { start: slot.start, end: slot.end };
      const working = this.workingFor(
        baseCtx,
        day,
        slot.mechanicId,
        slot.bayId,
      );
      const conflicts: PlacementConflict[] = [];
      const range = (i: Interval) => ({
        start: new Date(i.start),
        end: new Date(i.end),
      });

      if (day.shopWorking.length === 0) {
        conflicts.push({
          code: 'SHOP_CLOSED',
          message: 'El taller está cerrado ese día.',
        });
      } else {
        const outside = outsideParts(clock, working);
        if (outside.length > 0) {
          conflicts.push({
            code: 'OUTSIDE_HOURS',
            message: `Fuera del horario de trabajo (${outside.map(span).join(', ')}).`,
            range: range(outside[0]),
          });
        }
        const pause = pauses(clock, working);
        if (pause.length > 0) {
          conflicts.push({
            code: 'CROSSES_BREAK',
            info: true,
            message: `Continúa después del descanso (${pause.map(span).join(', ')}).`,
            range: range(pause[0]),
          });
        }
      }
      if (utcToZoned(new Date(slot.end - 1), timeZone).date !== date) {
        conflicts.push({
          code: 'SPANS_DAYS',
          message: 'Termina al día siguiente: divídelo en varias visitas.',
        });
      }
      if (slot.mechanicId) {
        const absence = baseCtx.events.find(
          (e) =>
            e.userId === slot.mechanicId &&
            e.eventType !== AgendaEventType.CLOSURE &&
            (e.blocksCapacity || e.eventType === AgendaEventType.ABSENCE) &&
            overlaps(clock, [{ start: e.start, end: e.end }]),
        );
        if (absence) {
          conflicts.push({
            code: 'MECHANIC_ABSENT',
            message: `${mechanicName.get(slot.mechanicId) ?? 'El mecánico'} no está: ${absence.title}.`,
            range: range({ start: absence.start, end: absence.end }),
          });
        }
        const busy = baseCtx.slots.filter(
          (s) =>
            s.mechanicId === slot.mechanicId &&
            overlaps(clock, [{ start: s.start, end: s.end }]),
        );
        if (busy.length > 0) {
          conflicts.push({
            code: 'MECHANIC_BUSY',
            message: `${mechanicName.get(slot.mechanicId) ?? 'El mecánico'} ya tiene ${busy
              .map((s) => `«${s.label}» (${span(s)})`)
              .join(', ')}.`,
            slotIds: busy.map((s) => s.id),
          });
        }
      }
      if (slot.bayId) {
        const busy = baseCtx.slots.filter(
          (s) =>
            s.bayId === slot.bayId &&
            overlaps(clock, [{ start: s.start, end: s.end }]),
        );
        if (busy.length > 0) {
          conflicts.push({
            code: 'BAY_BUSY',
            message: `${bayName.get(slot.bayId) ?? 'El elevador'} está ocupado con ${busy
              .map((s) => `«${s.label}» (${span(s)})`)
              .join(', ')}.`,
            slotIds: busy.map((s) => s.id),
          });
        }
      }
      const demand = intersect([clock], working);
      // Tramos contiguos se muestran juntos ("de 10:00 a 12:00", no "10:00–10:30, 10:30–12:00").
      const full = normalize(
        dayWith.overbookedRanges
          .filter((r) => demand.some((d) => d.start < r.end && r.start < d.end))
          .map((r) => ({ start: r.start, end: r.end })),
      );
      const alreadyBusy = conflicts.some(
        (c) => c.code === 'MECHANIC_BUSY' || c.code === 'BAY_BUSY',
      );
      if (full.length > 0 && !alreadyBusy) {
        const overlapping = baseCtx.slots.filter((s) =>
          overlaps(clock, [{ start: s.start, end: s.end }]),
        );
        conflicts.push({
          code: 'CAPACITY_FULL',
          message: overlapping.length
            ? `Se solapa con ${overlapping.map((s) => `«${s.label}» (${span(s)})`).join(', ')} y no queda ${
                day.primary.pooled ? 'ningún puesto libre' : 'nadie libre'
              } de ${full.map(span).join(', ')}.`
            : `No queda capacidad libre de ${full.map(span).join(', ')}.`,
          range: range(full[0]),
          slotIds: overlapping.map((s) => s.id),
        });
      }
      if (
        ctx.effectiveMode === AgendaMode.MIXED &&
        slot.requiresBay &&
        !slot.bayId &&
        dayWith.baysProfile &&
        overbookedRanges(dayWith.baysProfile).some((r) =>
          demand.some((d) => d.start < r.end && r.start < d.end),
        )
      ) {
        conflicts.push({
          code: 'NO_BAY_FREE',
          message: 'No queda ningún elevador libre a esa hora.',
        });
      }

      return {
        key: item.key,
        startAt: new Date(slot.start),
        endAt: new Date(slot.end),
        conflicts,
      };
    });

    return { items: results };
  }

  /**
   * Avisos de visitas de día sin hora (no bloquea): taller cerrado, día
   * sobrecargado y mecánico ausente. Nunca hay avisos de solape.
   * Las visitas ya guardadas se cuentan una sola vez (se excluyen del contexto
   * y se vuelven a sumar aquí).
   */
  async checkDayOnly(
    tenantId: string,
    items: Array<{
      key: string;
      slotId?: string | null;
      date: string;
      durationMinutes: number;
      mechanicId?: string | null;
      label?: string | null;
    }>,
    options: { db?: Db } = {},
  ) {
    if (items.length === 0) return { items: [] };
    const timeZone = await this.getTimeZone(tenantId, options.db);
    const dates = items.map((item) => item.date).sort();
    const exclude = items
      .map((item) => item.slotId)
      .filter((id): id is string => Boolean(id));
    const ctx = await this.loadContext(
      tenantId,
      utcRangeForLocalDate(dates[0], timeZone).start,
      utcRangeForLocalDate(dates[dates.length - 1], timeZone).end,
      { excludeSlotIds: exclude, db: options.db },
    );
    const mechanicName = new Map(ctx.mechanics.map((m) => [m.id, m.name]));
    const results = items.map((item) => {
      const day = this.buildDay(ctx, item.date);
      const conflicts: PlacementConflict[] = [];
      if (day.shopWorking.length === 0) {
        conflicts.push({
          code: 'SHOP_CLOSED',
          message: 'El taller está cerrado ese día.',
        });
      } else {
        const availableMinutes = day.lanes.reduce(
          (sum, lane) =>
            sum + msToMinutes(totalMs(lane.working) * lane.productivity),
          0,
        );
        const sameDay = items.filter((other) => other.date === item.date);
        const dayOnlyMinutes =
          day.dayOnlyMinutes +
          sameDay.reduce((sum, other) => sum + other.durationMinutes, 0);
        if (
          exceedsDay({
            bookedMinutes: day.bookedMinutes,
            dayOnlyMinutes,
            availableMinutes,
          })
        ) {
          conflicts.push({
            code: 'DAY_OVERLOADED',
            message: `Ese día ya está completo: hay ${Math.round((day.bookedMinutes + dayOnlyMinutes) / 6) / 10} h de trabajo y se pueden hacer ${Math.round(availableMinutes / 6) / 10} h.`,
          });
        }
        if (item.mechanicId) {
          const lane = this.buildMechanicLanes(
            ctx,
            item.date,
            day.shopWorking,
            ctx.events.filter(
              (e) =>
                e.start < day.dayInterval.end && e.end > day.dayInterval.start,
            ),
          ).find((candidate) => candidate.id === item.mechanicId);
          if (lane && lane.working.length === 0) {
            const absence = ctx.events.find(
              (e) =>
                e.userId === item.mechanicId &&
                isAbsenceEvent(e) &&
                e.start < day.dayInterval.end &&
                e.end > day.dayInterval.start,
            );
            conflicts.push({
              code: 'MECHANIC_ABSENT',
              message: absence
                ? `${mechanicName.get(item.mechanicId) ?? 'El mecánico'} no está: ${absence.title}.`
                : `${mechanicName.get(item.mechanicId) ?? 'El mecánico'} no trabaja ese día.`,
            });
          }
        }
      }
      return { key: item.key, conflicts };
    });
    return { items: results };
  }

  /**
   * Tramos de trabajo de cada visita que cruza un descanso (para dibujarla
   * como bloques separados sin tapar la comida). Solo devuelve las partidas.
   */
  async segmentsFor(
    tenantId: string,
    items: Array<{
      id: string;
      startAt: Date | null;
      endAt: Date | null;
      mechanicId: string | null;
      bayId: string | null;
    }>,
    from: string,
    to: string,
  ) {
    const out = new Map<string, Array<{ start: Date; end: Date }>>();
    const dated = items.filter((item) => item.startAt && item.endAt);
    if (dated.length === 0) return out;
    const timeZone = await this.getTimeZone(tenantId);
    const ctx = await this.loadContext(
      tenantId,
      utcRangeForLocalDate(from, timeZone).start,
      utcRangeForLocalDate(to, timeZone).end,
    );
    const days = new Map<string, DayModel>();
    for (const item of dated) {
      const date = utcToZoned(item.startAt!, timeZone).date;
      if (!days.has(date)) days.set(date, this.buildDay(ctx, date));
      const working = this.workingFor(
        ctx,
        days.get(date)!,
        item.mechanicId,
        item.bayId,
      );
      const covered = intersect(
        [{ start: item.startAt!.getTime(), end: item.endAt!.getTime() }],
        working,
      );
      if (covered.length > 1) {
        out.set(
          item.id,
          covered.map((i) => ({
            start: new Date(i.start),
            end: new Date(i.end),
          })),
        );
      }
    }
    return out;
  }

  async getResources(tenantId: string) {
    const ctx = await this.loadContext(tenantId, new Date(0), new Date(0));
    return {
      mode: ctx.mode,
      effectiveMode: ctx.effectiveMode,
      timeZone: ctx.timeZone,
      slotMinutes: ctx.slotMinutes,
      parallelCapacity: ctx.parallelCapacity,
      breakPolicy: ctx.breakPolicy,
      shopSchedule: ctx.shopSchedule,
      mechanics: ctx.mechanics.map(
        ({ id, name, color, productivity, schedule }) => ({
          id,
          name,
          color,
          productivityPercent: Math.round(productivity * 100),
          schedule,
        }),
      ),
      bays: ctx.bays,
    };
  }

  async getTimeZone(tenantId: string, db?: Db) {
    const settings = await (db ?? this.prisma).tenantSettings.findUnique({
      where: { tenantId },
      select: { timeZone: true },
    });
    return settings?.timeZone ?? 'Europe/Madrid';
  }
}

export type CapacityDaySummary = ReturnType<CapacityService['summarizeDay']>;
