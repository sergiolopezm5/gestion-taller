import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, WorkOrderStatus } from '@prisma/client';
import { CapacityService } from '../capacity/capacity.service';
import {
  dbToDateOnly,
  isoWeekday,
  minutesToHhmm,
  todayInZone,
  utcToZoned,
} from '../common/time/zoned-time';
import { EstimationsService } from '../estimations/estimations.service';
import { requiresLiftByRule } from '../estimations/lib/job-text';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  ActorContext,
  AppointmentResolverPort,
  ExistingAppointmentInput,
  AssistantResolverService,
  CreateAppointmentInput,
  ResolutionOutcome,
  assertPatchFields,
} from './assistant-resolver.service';
import { OwnerOverrides, resolveOwner } from './assistant-owner.resolver';
import {
  AppointmentRef,
  AppointmentTargetLocator,
} from './assistant-appointment-target.resolver';
import {
  VISIT_STARTED_REASON,
  VisitSlot,
  activeVisits,
  isDayOnlyVisit,
  isStarted,
  mainVisit,
  visitView,
} from './lib/appointment-visits';
import {
  AppointmentActionType,
  SettableStatus,
  asSettableStatus,
  isAppointmentAction,
  readTarget,
} from './lib/appointment-target';
import {
  ParsedSlotId,
  buildDaySlotId,
  buildSlotId,
  capitalize,
  dayOnlyLabel,
  isValidDateOnly,
  matchMechanics,
  parseSlotId,
  longDayLabel,
  slotDayLabel,
  slotLabel,
  slotTimeLabel,
  splitConflicts,
} from './lib/appointment-slots';
import {
  AssistantActionV1,
  AssistantDoubt,
  AssistantDoubtOption,
  AssistantResolvedPatch,
} from './lib/assistant.types';
import {
  DEFAULT_JOB_MINUTES,
  DEFAULT_JOB_WARNING,
} from './lib/assistant-limits';
import {
  FIRST_FREE_DAYS,
  PartOfDay,
  SpokenWhen,
  parseSpokenWhen,
  resolveSpokenWhen,
} from './lib/spoken-date';

export type AppointmentJobSource =
  | 'DICTATED'
  | 'HISTORY'
  | 'AI'
  | 'TEMPLATE'
  | 'DEFAULT';

/** Presupuesto de la estimación con IA dentro del asistente: tiene el respaldo de 60 min. */
const ESTIMATE_AI_BUDGET_MS = 12_000;
export type SlotSource = 'EXACT' | 'SUGGESTED' | 'CUSTOM';

/** Trabajo de la cita en `resolved.jobs`. */
export interface AppointmentResolvedJob {
  name: string;
  minutes: number | null;
  source: AppointmentJobSource | null;
  estimateId?: string;
  confidence?: 'high' | 'medium' | 'low';
  requiresBay: boolean;
}

/** Hueco elegido en `resolved.slot`. */
export interface AppointmentSlot {
  id: string;
  /** null en un hueco de día sin hora (`scheduledDate` lo sustituye). */
  startAt: string | null;
  endAt: string | null;
  /** `AAAA-MM-DD`: solo en un hueco de día sin hora. */
  scheduledDate?: string;
  mechanicId: string | null;
  bayId: string | null;
  label: string;
  /** Solo el día («jueves 10 de diciembre»); para el dato «día» de la frase (T-0027a). */
  dayLabel?: string;
  /** Solo la hora («10:00–10:30»); ausente en un hueco de día sin hora. */
  timeLabel?: string;
}

/** Pista `when` resuelta que se guarda para «Volver a hablar» (mismo valor = misma pista). */
export interface ResolvedWhenKey {
  mode: string;
  date: string | null;
  time: string | null;
  partOfDay: PartOfDay;
}

interface SlotOverride {
  /** `ID`: id sintético; `START`: «Otra hora»; `DAY`: «Sin hora» con `AAAA-MM-DD`. */
  kind: 'ID' | 'START' | 'DAY';
  value: string;
  source: SlotSource;
  /** Conservado de la resolución anterior: si ya no vale se recalcula en vez de dar 400. */
  kept: boolean;
}

interface AppointmentOverrides extends OwnerOverrides {
  jobs?: { name: string; estimatedMinutes: number }[];
  /** Notas corregidas a mano (vacío las borra). */
  notes?: string;
  /** Trabajos ya resueltos (no se vuelve a estimar lo que ya tiene minutos). */
  prevJobs?: AppointmentResolvedJob[];
  /** `undefined` = por la pista dictada; `null` = sin mecánico. */
  mechanicId?: string | null;
  slot?: SlotOverride;
  refreshSlots?: boolean;
}

interface ResolveOpts {
  contextWorkOrderId?: string | null;
  overrides?: AppointmentOverrides;
  now?: Date;
}

/** Lo que se carga de la cita para resolver las acciones sobre citas existentes. */
const DETAIL_SELECT = {
  id: true,
  status: true,
  startAt: true,
  vehicleId: true,
  jobs: {
    select: { id: true, name: true },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  },
  slots: {
    select: {
      id: true,
      label: true,
      startAt: true,
      endAt: true,
      scheduledDate: true,
      durationMinutes: true,
      mechanicId: true,
      bayId: true,
      requiresBay: true,
      status: true,
    },
    orderBy: { startAt: 'asc' },
  },
} satisfies Prisma.AppointmentSelect;

interface AppointmentDetail {
  id: string;
  status: string;
  startAt: Date;
  vehicleId: string | null;
  jobs: { id: string; name: string }[];
  slots: VisitSlot[];
}

/** Correcciones del `PATCH` ya traducidas para las acciones sobre citas existentes. */
interface ExistingOverrides {
  refreshSlots?: boolean;
  slot?: SlotOverride;
  /** `SET_APPOINTMENT_STATUS`: el estado corregido a mano. */
  status?: SettableStatus;
  /** `undefined` = por la pista; `null` = sin mecánico (mover). */
  mechanicId?: string | null;
  jobs?: { name: string; estimatedMinutes: number }[];
  prevJobs?: AppointmentResolvedJob[];
}

interface ExistingCtx {
  tenantId: string;
  res: Resources;
  now: Date;
  input: ExistingAppointmentInput;
  ov: ExistingOverrides;
  detail: AppointmentDetail;
  appointment: AppointmentRef;
  resolved: Record<string, unknown>;
  doubts: AssistantDoubt[];
  warnings: string[];
}

const MAX_REACTIVATE_VISITS = 10;
const MAX_MINUTES_PER_SLOT = 24 * 60;
const MIN_SLOT_MINUTES = 5;
const SLOT_OPTIONS = 3;
const NOTES_MAX = 300;
const CLOSED_ORDER = 'La orden está cerrada: no se le pueden añadir citas';
const INVALID_SLOT = 'El hueco indicado no es válido';

type Resources = Awaited<ReturnType<CapacityService['getResources']>>;

interface SlotChoice {
  option: AssistantDoubtOption;
  slot: AppointmentSlot;
}

interface SlotPlan {
  slot: AppointmentSlot | null;
  source: SlotSource | null;
  warnings: string[];
  doubts: AssistantDoubt[];
  accepted: string[];
  when: ResolvedWhenKey | null;
  /** Propuestas de la capacidad (para la duda `CHOICE` de un hueco conservado). */
  options: SlotChoice[];
}

interface PlaceParams {
  tenantId: string;
  res: Resources;
  now: Date;
  durationMinutes: number;
  requiresBay: boolean;
  mechanicId: string | null;
  label: string;
  when: SpokenWhen | null;
  /** Visita que se mueve: su hueco actual no cuenta como ocupado (T-0024). */
  excludeSlotIds?: string[];
  /** Elevador que conserva una hora dictada o «Otra hora» (mover); null/ausente = ninguno. */
  bayId?: string | null;
  /** D-211: un día dictado sin hora ni parte del día se propone como cita de día sin hora. */
  dayOnly?: boolean;
}

/** `ON_DAY` + `ANY` con un día concreto (no «la semana que viene»): D-211. */
const isWholeDay = (when: SpokenWhen): boolean =>
  when.mode === 'ON_DAY' &&
  when.partOfDay === 'ANY' &&
  !!when.day &&
  when.day.kind !== 'NEXT_WEEK';

const PAST_DATE = 'La fecha de la cita ya ha pasado';

const asJob = (value: unknown): AppointmentResolvedJob | null => {
  if (!value || typeof value !== 'object') return null;
  const j = value as Record<string, unknown>;
  if (typeof j.name !== 'string') return null;
  return {
    name: j.name,
    minutes: typeof j.minutes === 'number' ? j.minutes : null,
    source: (j.source as AppointmentJobSource) ?? null,
    ...(typeof j.estimateId === 'string' ? { estimateId: j.estimateId } : {}),
    ...(j.confidence === 'high' ||
    j.confidence === 'medium' ||
    j.confidence === 'low'
      ? { confidence: j.confidence }
      : {}),
    requiresBay: j.requiresBay === true,
  };
};

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const text = (v: unknown) => (typeof v === 'string' ? v : undefined);

/**
 * Resolución de `CREATE_APPOINTMENT` (T-0023). Vehículo y contacto como crear OT
 * (`resolveOwner`), minutos con el estimador de la agenda manual, mecánico por nombre contra los
 * mecánicos planificables del taller, y hueco con la capacidad real: la hora dictada se
 * comprueba con `checkPlacements` y el resto se pide a `suggest`. Todo id que llega del cliente
 * se verifica contra el tenant. Fuera de horario o día cerrado bloquean (decisión del 2-dic-2026).
 */
@Injectable()
export class AssistantAppointmentResolver implements AppointmentResolverPort {
  private readonly logger = new Logger(AssistantAppointmentResolver.name);
  private readonly locator: AppointmentTargetLocator;

  constructor(
    private readonly prisma: PrismaService,
    private readonly capacity: CapacityService,
    private readonly estimations: EstimationsService,
    resolver: AssistantResolverService,
  ) {
    this.locator = new AppointmentTargetLocator(prisma);
    resolver.useAppointments(this);
  }

  /** Acciones sobre una cita existente (T-0024): primero se localiza la cita. */
  resolveExisting(
    tenantId: string,
    _actor: ActorContext,
    type: AppointmentActionType,
    input: ExistingAppointmentInput,
    opts: { contextWorkOrderId?: string | null } = {},
  ): Promise<ResolutionOutcome> {
    return this.runExisting(tenantId, type, input, opts);
  }

  private async runExisting(
    tenantId: string,
    type: AppointmentActionType,
    input: ExistingAppointmentInput,
    opts: {
      contextWorkOrderId?: string | null;
      chosen?: { id: string; kept: boolean };
      overrides?: ExistingOverrides;
      now?: Date;
    },
  ): Promise<ResolutionOutcome> {
    const now = opts.now ?? new Date();
    const ov = opts.overrides ?? {};
    const newStatus =
      type === 'SET_APPOINTMENT_STATUS'
        ? (ov.status ?? asSettableStatus(input.status))
        : null;
    if (type === 'SET_APPOINTMENT_STATUS' && !newStatus)
      return this.blocked('Ese estado no se puede poner por voz');

    const res = await this.capacity.getResources(tenantId);
    const located = await this.locator.locate(tenantId, {
      type,
      newStatus,
      plateHint: input.plateHint,
      digitsHint: input.digitsHint,
      target: readTarget(input.target),
      contextWorkOrderId: opts.contextWorkOrderId,
      chosen: opts.chosen,
      timeZone: res.timeZone,
      now,
    });
    if (located.blockedReason) return this.blocked(located.blockedReason);

    // Esqueleto común de `resolved` para las cuatro acciones (contrato de T-0024).
    const appointment = located.appointment;
    const resolved: Record<string, unknown> = {
      appointmentId: appointment?.id ?? null,
      appointment,
      candidates: located.candidates,
      ...(opts.chosen && appointment?.id === opts.chosen.id
        ? { appointmentEdited: true }
        : {}),
    };
    const doubts: AssistantDoubt[] = [...located.doubts];
    const warnings: string[] = [...located.warnings];

    if (appointment) {
      // Visitas y trabajos actuales, siempre del tenant (la fila de la duda puede ser antigua).
      const detail = (await this.prisma.appointment.findFirst({
        where: TenantPrisma.where(tenantId, { id: appointment.id }),
        select: DETAIL_SELECT,
      })) as unknown as AppointmentDetail | null;
      if (!detail) return this.blocked('La cita ya no existe');
      const ctx: ExistingCtx = {
        tenantId,
        res,
        now,
        input,
        ov,
        detail,
        resolved,
        doubts,
        warnings,
        appointment,
      };
      let stop: ResolutionOutcome | null = null;
      switch (type) {
        case 'SET_APPOINTMENT_STATUS':
          stop = await this.resolveStatus(ctx, newStatus!);
          break;
        case 'RESCHEDULE_APPOINTMENT':
          stop = await this.resolveReschedule(ctx);
          break;
        case 'ASSIGN_APPOINTMENT_MECHANIC':
          stop = await this.resolveAssign(ctx);
          break;
        case 'ADD_APPOINTMENT_JOBS':
          stop = await this.resolveAddJobs(ctx);
          break;
      }
      if (stop) return stop;
    }

    const waiting = doubts.some((d) => d.kind !== 'CHOICE');
    return {
      status: waiting ? 'NEEDS_INPUT' : 'READY',
      blockedReason: null,
      resolved,
      doubts,
      warnings,
    };
  }

  // ------------------------------------------------------------ SET_APPOINTMENT_STATUS

  /**
   * Anular o marcar «no se presentó» no tiene más que resolver. Al reactivar, sus visitas
   * vuelven a la agenda: si ya pasó la hora o ahora chocan es un **aviso**, no un bloqueo
   * (igual que la agenda manual), y se sugiere moverla.
   */
  private async resolveStatus(
    c: ExistingCtx,
    newStatus: SettableStatus,
  ): Promise<ResolutionOutcome | null> {
    c.resolved.newStatus = newStatus;
    if (c.ov.status) c.resolved.statusEdited = true;
    c.resolved.previousStatus = c.appointment.status;
    if (newStatus !== 'SCHEDULED') return null;

    const cancelled = c.detail.slots.filter((s) => s.status === 'CANCELLED');
    const visits = cancelled
      .filter((s) => s.startAt)
      .slice(0, MAX_REACTIVATE_VISITS);
    const dayVisits = cancelled
      .filter(isDayOnlyVisit)
      .slice(0, MAX_REACTIVATE_VISITS);
    if (visits.length === 0 && dayVisits.length === 0) return null;
    const messages = new Set<string>();
    if (visits.length > 0) {
      const { items } = await this.capacity.checkPlacements(
        c.tenantId,
        visits.map((s) => ({
          key: s.id,
          slotId: s.id,
          startAt: s.startAt!,
          durationMinutes: s.durationMinutes,
          mechanicId: s.mechanicId,
          bayId: s.bayId,
          requiresBay: s.requiresBay,
          label: s.label,
        })),
      );
      for (const item of items)
        for (const conflict of item.conflicts)
          if (!conflict.info) messages.add(conflict.message);
      if (visits.some((s) => s.startAt!.getTime() <= c.now.getTime()))
        messages.add('La hora de la cita ya ha pasado');
    }
    if (dayVisits.length > 0) {
      const { items } = await this.capacity.checkDayOnly(
        c.tenantId,
        dayVisits.map((s) => ({
          key: s.id,
          slotId: s.id,
          date: dbToDateOnly(s.scheduledDate!),
          durationMinutes: Math.max(MIN_SLOT_MINUTES, s.durationMinutes),
          mechanicId: s.mechanicId,
          label: s.label,
        })),
      );
      for (const item of items)
        for (const conflict of item.conflicts)
          if (!conflict.info) messages.add(conflict.message);
      const today = todayInZone(c.res.timeZone, c.now);
      if (dayVisits.some((s) => dbToDateOnly(s.scheduledDate!) < today))
        messages.add(PAST_DATE);
    }
    if (messages.size > 0) {
      c.warnings.push(...messages);
      c.warnings.push(
        'Se reactiva igualmente: puedes moverla a otra hora después',
      );
    }
    return null;
  }

  // ------------------------------------------------------------ RESCHEDULE_APPOINTMENT

  private mainVisitOrBlock(
    c: ExistingCtx,
  ): { main: VisitSlot; count: number } | ResolutionOutcome {
    const visits = activeVisits(c.detail.slots, c.res.timeZone);
    const main = visits[0];
    if (!main) return this.blocked('La cita no tiene ninguna visita');
    if (isStarted(main)) return this.blocked(VISIT_STARTED_REASON);
    c.resolved.visit = visitView(main);
    c.resolved.visitCount = visits.length;
    if (visits.length > 1)
      c.warnings.push(
        `La cita tiene ${visits.length} visitas: solo se cambia la principal`,
      );
    return { main, count: visits.length };
  }

  /**
   * Mueve la visita principal con la misma colocación que crear (`placeSlot`), sin contar su
   * propio hueco como ocupado (`excludeSlotIds`). Mecánico: el de la pista, el corregido o el
   * que ya tenía; elevador: el que ya tenía.
   */
  private async resolveReschedule(
    c: ExistingCtx,
  ): Promise<ResolutionOutcome | null> {
    const found = this.mainVisitOrBlock(c);
    if ('status' in found) return found;
    const { main } = found;
    const { res, ov, input, doubts, warnings, resolved } = c;

    let mechanic: { id: string; name: string } | null = null;
    let ambiguous = false;
    if (ov.mechanicId !== undefined) {
      resolved.mechanicEdited = true;
      if (ov.mechanicId !== null) {
        mechanic = res.mechanics.find((m) => m.id === ov.mechanicId) ?? null;
        if (!mechanic)
          throw new BadRequestException('El mecánico indicado no existe');
      }
    } else if (input.mechanicHint) {
      const matches = matchMechanics(input.mechanicHint, res.mechanics);
      if (matches.length === 1) mechanic = matches[0];
      else if (matches.length > 1) {
        ambiguous = true;
        doubts.push({
          field: 'mechanicId',
          kind: 'MULTIPLE',
          options: matches.map((m) => ({ id: m.id, label: m.name })),
        });
      } else
        warnings.push(
          `No encuentro a ningún mecánico llamado «${input.mechanicHint}»: se mantiene el actual`,
        );
    }
    resolved.mechanicId = mechanic?.id ?? null;
    resolved.mechanicLabel = mechanic?.name ?? null;
    const current =
      main.mechanicId && res.mechanics.some((m) => m.id === main.mechanicId)
        ? main.mechanicId
        : null;
    const placeMechanic = mechanic
      ? mechanic.id
      : ov.mechanicId === null
        ? null
        : current;

    resolved.durationMinutes = main.durationMinutes;
    let plan = this.emptyPlan();
    if (!ambiguous || ov.slot) {
      const spoken =
        parseSpokenWhen(input.when) ??
        (ov.refreshSlots
          ? ({
              mode: 'FIRST_FREE',
              day: null,
              time: null,
              partOfDay: 'ANY',
            } as SpokenWhen)
          : null);
      plan = await this.placeSlot(
        {
          tenantId: c.tenantId,
          res,
          now: c.now,
          durationMinutes: Math.max(MIN_SLOT_MINUTES, main.durationMinutes),
          requiresBay: main.requiresBay,
          mechanicId: placeMechanic,
          label: main.label.slice(0, 120),
          when: this.rescheduleWhen(c, main, spoken),
          excludeSlotIds: [main.id],
          bayId: main.bayId,
          dayOnly: isDayOnlyVisit(main),
        },
        ov.slot,
      );
      warnings.push(...plan.warnings);
      doubts.push(...plan.doubts);
    }
    resolved.slot = plan.slot;
    resolved.slotSource = plan.source;
    resolved.when = plan.when;
    resolved.acceptedConflicts = plan.accepted;
    if (
      plan.slot &&
      main.startAt &&
      plan.slot.startAt === main.startAt.toISOString() &&
      (plan.slot.mechanicId ?? null) === (main.mechanicId ?? null)
    )
      warnings.push('La cita ya está a esa hora');
    else if (
      plan.slot?.scheduledDate &&
      main.scheduledDate &&
      !main.startAt &&
      plan.slot.scheduledDate === dbToDateOnly(main.scheduledDate) &&
      (plan.slot.mechanicId ?? null) === (main.mechanicId ?? null)
    )
      warnings.push('La cita ya está ese día sin hora');
    return null;
  }

  /**
   * Lo dictado al mover, adaptado a la visita (D-212, D-213):
   * - Visita con hora y solo un día («pásala al viernes»): mantiene su hora local ese día, así que
   *   se comprueba como `EXACT` (`AM` para que 1-11 no caiga en la duda mañana/tarde).
   * - Visita sin hora y solo una hora («pásala a las 10»): es a esa hora de su día, salvo que
   *   ese día ya haya pasado (entonces, como hoy).
   * La visita sin hora con solo un día se queda sin hora ese día (D-211, `dayOnly`).
   */
  private rescheduleWhen(
    c: ExistingCtx,
    main: VisitSlot,
    spoken: SpokenWhen | null,
  ): SpokenWhen | null {
    if (!spoken) return null;
    const tz = c.res.timeZone;
    if (main.startAt && isWholeDay(spoken))
      return {
        mode: 'EXACT',
        day: spoken.day,
        time: minutesToHhmm(utcToZoned(main.startAt, tz).minutes),
        partOfDay: 'AM',
      };
    if (isDayOnlyVisit(main) && spoken.mode === 'EXACT' && !spoken.day) {
      const date = dbToDateOnly(main.scheduledDate!);
      if (date < todayInZone(tz, c.now)) return spoken;
      const [, month, day] = date.split('-');
      const own: SpokenWhen = {
        ...spoken,
        day: { kind: 'DATE', date: `${day}-${month}` },
      };
      // «DD-MM» sin año es la próxima vez que llega: debe ser justo el día de la visita.
      const probe = resolveSpokenWhen(
        { mode: 'ON_DAY', day: own.day, time: null, partOfDay: 'ANY' },
        { now: c.now, timeZone: tz },
      );
      if (probe.kind === 'RANGE' && probe.fromDate === date) return own;
    }
    return spoken;
  }

  // ------------------------------------------------------------ ASSIGN_APPOINTMENT_MECHANIC

  /**
   * Asigna mecánico a la visita principal. Solo valen los mecánicos planificables del taller
   * (los de la agenda); si está ocupado o ausente a esa hora es un aviso.
   */
  private async resolveAssign(
    c: ExistingCtx,
  ): Promise<ResolutionOutcome | null> {
    const found = this.mainVisitOrBlock(c);
    if ('status' in found) return found;
    const { main } = found;
    const { res, ov, input, doubts, warnings, resolved } = c;
    if (res.mechanics.length === 0)
      return this.blocked('El taller no tiene mecánicos planificables');

    let mechanic: { id: string; name: string } | null = null;
    if (ov.mechanicId !== undefined) {
      if (ov.mechanicId === null)
        throw new BadRequestException('Elige un mecánico');
      mechanic = res.mechanics.find((m) => m.id === ov.mechanicId) ?? null;
      if (!mechanic)
        throw new BadRequestException(
          'El mecánico indicado no es planificable en este taller',
        );
      resolved.mechanicEdited = true;
    } else {
      const matches = matchMechanics(input.mechanicHint, res.mechanics);
      if (matches.length === 1) mechanic = matches[0];
      else if (matches.length > 1)
        doubts.push({
          field: 'mechanicId',
          kind: 'MULTIPLE',
          options: matches.map((m) => ({ id: m.id, label: m.name })),
        });
      else
        doubts.push({
          field: 'mechanicId',
          kind: 'MULTIPLE',
          options: res.mechanics.map((m) => ({ id: m.id, label: m.name })),
          message: `No encuentro a ningún mecánico llamado «${input.mechanicHint ?? ''}». Elige uno`,
        });
    }
    resolved.mechanicId = mechanic?.id ?? null;
    resolved.mechanicLabel = mechanic?.name ?? null;
    resolved.acceptedConflicts = [];
    if (!mechanic) return null;

    if (main.mechanicId === mechanic.id)
      warnings.push(`La cita ya la tiene asignada ${mechanic.name}`);
    if (main.startAt) {
      const placement = await this.check(
        {
          tenantId: c.tenantId,
          res,
          now: c.now,
          durationMinutes: Math.max(MIN_SLOT_MINUTES, main.durationMinutes),
          requiresBay: main.requiresBay,
          mechanicId: mechanic.id,
          label: main.label.slice(0, 120),
          when: null,
          excludeSlotIds: [main.id],
        },
        main.startAt,
        mechanic.id,
        main.bayId,
      );
      // La hora no cambia: todo lo que dice la capacidad son avisos (ocupado, ausente…).
      const all = [...placement.blocking, ...placement.warnings];
      warnings.push(...all.map((x) => x.message));
      resolved.acceptedConflicts = all.map((x) => x.code);
    } else if (isDayOnlyVisit(main)) {
      // Visita sin hora: no hay hueco que comprobar, solo el día (cerrado, completo, ausencia).
      const date = dbToDateOnly(main.scheduledDate!);
      const { items } = await this.capacity.checkDayOnly(c.tenantId, [
        {
          key: 'cita',
          slotId: main.id,
          date,
          durationMinutes: Math.max(MIN_SLOT_MINUTES, main.durationMinutes),
          mechanicId: mechanic.id,
          label: main.label.slice(0, 120),
        },
      ]);
      const all = (items[0]?.conflicts ?? []).filter((x) => !x.info);
      warnings.push(...all.map((x) => x.message));
      resolved.acceptedConflicts = all.map((x) => x.code);
      if (date < todayInZone(res.timeZone, c.now)) warnings.push(PAST_DATE);
    }
    return null;
  }

  // ------------------------------------------------------------ ADD_APPOINTMENT_JOBS

  /**
   * Replica la agenda manual: `AppointmentsService.update` solo con `jobs` (los que ya tiene
   * por `id` y los nuevos), sin `slots`: la visita no se alarga. Minutos dictados o estimados.
   */
  private async resolveAddJobs(
    c: ExistingCtx,
  ): Promise<ResolutionOutcome | null> {
    const { ov, input, doubts, warnings, resolved, detail } = c;
    const jobs = await this.resolveJobs(
      c.tenantId,
      { jobs: input.jobs ?? [] },
      { jobs: ov.jobs, prevJobs: ov.prevJobs },
      detail.vehicleId,
      doubts,
      warnings,
    );
    resolved.jobs = jobs;
    if (ov.jobs) resolved.jobsEdited = true;
    resolved.existingJobIds = detail.jobs.map((j) => j.id);
    resolved.durationMinutes = jobs.reduce((s, j) => s + (j.minutes ?? 0), 0);
    const main = mainVisit(detail.slots, c.res.timeZone);
    if (main && jobs.length > 0)
      warnings.push(
        `La visita sigue durando ${main.durationMinutes} min; amplíala en la agenda si hace falta`,
      );
    return null;
  }

  // ------------------------------------------------------------ PATCH

  private correctExisting(
    tenantId: string,
    contextWorkOrderId: string | null,
    action: AssistantActionV1,
    patch: AssistantResolvedPatch,
  ): Promise<ResolutionOutcome> {
    const type = action.type as AppointmentActionType;
    const own: Record<AppointmentActionType, string[]> = {
      RESCHEDULE_APPOINTMENT: [
        'slotId',
        'startAt',
        'scheduledDate',
        'mechanicId',
      ],
      SET_APPOINTMENT_STATUS: ['newStatus'],
      ADD_APPOINTMENT_JOBS: ['jobs'],
      ASSIGN_APPOINTMENT_MECHANIC: ['mechanicId'],
    };
    assertPatchFields(patch, ['appointmentId', 'refreshSlots', ...own[type]]);
    this.assertSlotPatch(patch);
    const prev = action.resolved;
    const prevId = str(prev.appointmentId);
    const chosen = patch.appointmentId
      ? { id: patch.appointmentId, kept: false }
      : prev.appointmentEdited === true && prevId
        ? { id: prevId, kept: true }
        : undefined;
    // Otra cita: lo resuelto para la anterior (hueco, mecánico, minutos) ya no vale.
    const changed =
      !!prevId && !!patch.appointmentId && patch.appointmentId !== prevId;
    const overrides: ExistingOverrides = {
      refreshSlots: patch.refreshSlots === true,
    };

    if (type === 'SET_APPOINTMENT_STATUS') {
      if (patch.newStatus !== undefined) {
        const status = asSettableStatus(patch.newStatus);
        if (!status)
          throw new BadRequestException(
            'Solo se puede anular, marcar «no se presentó» o reactivar',
          );
        overrides.status = status;
      } else if (prev.statusEdited === true)
        overrides.status = asSettableStatus(prev.newStatus) ?? undefined;
    }
    if (type === 'RESCHEDULE_APPOINTMENT') {
      const prevSlot = this.readSlot(prev.slot);
      const prevSource =
        (prev.slotSource as SlotSource | undefined) ?? 'SUGGESTED';
      const mechanicChanged = patch.mechanicId !== undefined;
      if (patch.refreshSlots) overrides.slot = undefined;
      else if (patch.slotId !== undefined)
        overrides.slot = {
          kind: 'ID',
          value: patch.slotId,
          source: 'SUGGESTED',
          kept: false,
        };
      else if (patch.startAt !== undefined)
        overrides.slot = {
          kind: 'START',
          value: patch.startAt,
          source: 'CUSTOM',
          kept: false,
        };
      else if (patch.scheduledDate !== undefined)
        overrides.slot = {
          kind: 'DAY',
          value: patch.scheduledDate,
          source: 'CUSTOM',
          kept: false,
        };
      else if (prevSlot && !changed) {
        if (!mechanicChanged)
          overrides.slot = {
            kind: 'ID',
            value: prevSlot.id,
            source: prevSource,
            kept: true,
          };
        else if (prevSource === 'CUSTOM')
          overrides.slot = this.keptCustom(prevSlot);
      }
      overrides.mechanicId = mechanicChanged
        ? patch.mechanicId
        : prev.mechanicEdited === true && !changed
          ? ((str(prev.mechanicId) ?? null) as string | null)
          : undefined;
    }
    if (type === 'ASSIGN_APPOINTMENT_MECHANIC')
      overrides.mechanicId =
        patch.mechanicId !== undefined
          ? patch.mechanicId
          : prev.mechanicEdited === true && !changed
            ? (str(prev.mechanicId) ?? undefined)
            : undefined;
    if (type === 'ADD_APPOINTMENT_JOBS') {
      const prevJobs = (Array.isArray(prev.jobs) ? prev.jobs : [])
        .map(asJob)
        .filter((j): j is AppointmentResolvedJob => !!j);
      const edited = patch.jobs !== undefined || prev.jobsEdited === true;
      overrides.jobs =
        patch.jobs ??
        (prev.jobsEdited === true
          ? prevJobs.flatMap((j) =>
              j.minutes ? [{ name: j.name, estimatedMinutes: j.minutes }] : [],
            )
          : undefined);
      overrides.prevJobs = edited || changed ? undefined : prevJobs;
    }
    return this.runExisting(
      tenantId,
      type,
      action.input as ExistingAppointmentInput,
      { contextWorkOrderId, chosen, overrides },
    );
  }

  resolve(
    tenantId: string,
    _actor: ActorContext,
    input: CreateAppointmentInput,
    opts: { contextWorkOrderId?: string | null } = {},
  ): Promise<ResolutionOutcome> {
    return this.run(tenantId, input, opts);
  }

  /** Vuelve a resolver tras un PATCH (o al conservar lo elegido en «Volver a hablar»). */
  async correct(
    tenantId: string,
    _actor: ActorContext,
    contextWorkOrderId: string | null,
    action: AssistantActionV1,
    patch: AssistantResolvedPatch,
  ): Promise<ResolutionOutcome> {
    if (isAppointmentAction(action.type))
      return this.correctExisting(tenantId, contextWorkOrderId, action, patch);
    assertPatchFields(patch, [
      'slotId',
      'startAt',
      'scheduledDate',
      'mechanicId',
      'refreshSlots',
      'vehicleId',
      'vehiclePlateText',
      'vehicleBrandText',
      'vehicleModelText',
      'customerContactName',
      'customerContactPhone',
      'jobs',
      'notes',
    ]);
    if (patch.vehicleId !== undefined && patch.vehiclePlateText !== undefined)
      throw new BadRequestException(
        'Indica el vehículo o una matrícula temporal, no las dos cosas',
      );
    if (
      patch.vehicleId !== undefined &&
      (patch.vehicleBrandText?.trim() || patch.vehicleModelText?.trim())
    )
      throw new BadRequestException(
        'Con un vehículo del taller no se pueden indicar marca o modelo temporales',
      );
    this.assertSlotPatch(patch);
    const prev = action.resolved;
    const prevSlot = this.readSlot(prev.slot);
    const prevSource =
      (prev.slotSource as SlotSource | undefined) ?? 'SUGGESTED';

    const vehicleChanged =
      patch.vehiclePlateText !== undefined ||
      (patch.vehicleId !== undefined && patch.vehicleId !== prev.vehicleId);
    const prevJobs = (Array.isArray(prev.jobs) ? prev.jobs : [])
      .map(asJob)
      .filter((j): j is AppointmentResolvedJob => !!j);
    const jobsEdited = patch.jobs !== undefined || prev.jobsEdited === true;
    const jobs =
      patch.jobs ??
      (prev.jobsEdited === true
        ? prevJobs.flatMap((j) =>
            j.minutes ? [{ name: j.name, estimatedMinutes: j.minutes }] : [],
          )
        : undefined);
    const jobsChanged = patch.jobs !== undefined;
    const mechanicChanged = patch.mechanicId !== undefined;

    let slot: SlotOverride | undefined;
    if (patch.refreshSlots) {
      slot = undefined;
    } else if (patch.slotId !== undefined) {
      slot = {
        kind: 'ID',
        value: patch.slotId,
        source: 'SUGGESTED',
        kept: false,
      };
    } else if (patch.startAt !== undefined) {
      slot = {
        kind: 'START',
        value: patch.startAt,
        source: 'CUSTOM',
        kept: false,
      };
    } else if (patch.scheduledDate !== undefined) {
      slot = {
        kind: 'DAY',
        value: patch.scheduledDate,
        source: 'CUSTOM',
        kept: false,
      };
    } else if (prevSlot) {
      if (!jobsChanged && !mechanicChanged)
        slot = {
          kind: 'ID',
          value: prevSlot.id,
          source: prevSource,
          kept: true,
        };
      else if (prevSource === 'CUSTOM') slot = this.keptCustom(prevSlot);
    }

    const overrides: AppointmentOverrides = {
      vehicleId:
        patch.vehiclePlateText !== undefined
          ? undefined
          : (patch.vehicleId ?? str(prev.vehicleId)),
      vehiclePlateText:
        patch.vehicleId !== undefined
          ? undefined
          : (patch.vehiclePlateText ?? str(prev.vehiclePlateText)),
      // Marca y modelo borrados a mano (`vehicleEdited`) no vuelven a salir del dictado.
      vehicleBrandText:
        patch.vehicleId !== undefined
          ? undefined
          : (patch.vehicleBrandText ??
            text(prev.vehicleBrandText) ??
            (prev.vehicleEdited === true ? '' : undefined)),
      vehicleModelText:
        patch.vehicleId !== undefined
          ? undefined
          : (patch.vehicleModelText ??
            text(prev.vehicleModelText) ??
            (prev.vehicleEdited === true ? '' : undefined)),
      customerContactName:
        patch.customerContactName ??
        text(prev.customerContactName) ??
        (prev.contactEdited === true ? '' : undefined),
      customerContactPhone:
        patch.customerContactPhone ??
        text(prev.customerContactPhone) ??
        (prev.contactEdited === true ? '' : undefined),
      jobs,
      notes:
        patch.notes !== undefined
          ? patch.notes
          : prev.notesEdited === true
            ? (text(prev.notes) ?? '')
            : undefined,
      prevJobs: jobsEdited
        ? undefined
        : prevJobs.map((j) =>
            vehicleChanged && j.source !== 'DICTATED'
              ? { ...j, minutes: null }
              : j,
          ),
      mechanicId:
        patch.mechanicId !== undefined
          ? patch.mechanicId
          : prev.mechanicEdited === true
            ? ((str(prev.mechanicId) ?? null) as string | null)
            : undefined,
      slot,
      refreshSlots: patch.refreshSlots === true,
    };
    return this.run(tenantId, action.input as CreateAppointmentInput, {
      contextWorkOrderId,
      overrides,
    });
  }

  // ---------------------------------------------------------------- resolución

  private async run(
    tenantId: string,
    input: CreateAppointmentInput,
    opts: ResolveOpts,
  ): Promise<ResolutionOutcome> {
    const now = opts.now ?? new Date();
    const overrides = opts.overrides ?? {};

    let workOrder: {
      id: string;
      vehicleId: string | null;
      vehiclePlateText: string | null;
      vehicleBrandText: string | null;
      vehicleModelText: string | null;
    } | null = null;
    if (opts.contextWorkOrderId) {
      const wo = await this.prisma.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: opts.contextWorkOrderId }),
        select: {
          id: true,
          status: true,
          invoicedAt: true,
          vehicleId: true,
          vehiclePlateText: true,
          vehicleBrandText: true,
          vehicleModelText: true,
        },
      });
      if (!wo) return this.blocked('La orden de trabajo ya no existe');
      if (
        wo.invoicedAt ||
        wo.status === WorkOrderStatus.CANCELLED ||
        wo.status === WorkOrderStatus.DELIVERED
      )
        return this.blocked(CLOSED_ORDER);
      workOrder = wo;
    }

    // Cita de continuación: sin matrícula dictada ni corregida, el vehículo es el de la OT.
    let ownerInput: CreateAppointmentInput = input;
    const ownerOverrides: OwnerOverrides = {
      vehicleId: overrides.vehicleId,
      vehiclePlateText: overrides.vehiclePlateText,
      vehicleBrandText: overrides.vehicleBrandText,
      vehicleModelText: overrides.vehicleModelText,
      customerContactName: overrides.customerContactName,
      customerContactPhone: overrides.customerContactPhone,
    };
    if (
      workOrder &&
      !ownerOverrides.vehicleId &&
      ownerOverrides.vehiclePlateText === undefined &&
      !input.plateHint &&
      !input.digitsHint
    ) {
      if (workOrder.vehicleId) ownerOverrides.vehicleId = workOrder.vehicleId;
      else if (workOrder.vehiclePlateText) {
        ownerOverrides.vehiclePlateText = workOrder.vehiclePlateText;
        // La cita de seguimiento hereda también marca y modelo del temporal de la OT.
        if (
          !input.vehicle &&
          (workOrder.vehicleBrandText || workOrder.vehicleModelText)
        )
          ownerInput = {
            ...input,
            vehicle: {
              brand: workOrder.vehicleBrandText,
              model: workOrder.vehicleModelText,
            },
          };
      }
    }
    const owner = await resolveOwner(
      this.prisma,
      tenantId,
      ownerInput,
      ownerOverrides,
      'cita',
    );
    const resolved: Record<string, unknown> = { ...owner.resolved };
    const doubts: AssistantDoubt[] = [...owner.doubts];
    const warnings: string[] = [...owner.warnings];
    if (workOrder) resolved.workOrderId = workOrder.id;
    if (
      !workOrder &&
      !owner.vehicle &&
      !resolved.customerContactName &&
      !resolved.customerContactPhone
    )
      warnings.push(
        'Falta un nombre o un teléfono de contacto: no se podrá avisar al cliente',
      );

    const res = await this.capacity.getResources(tenantId);

    // Mecánico: el corregido a mano, o el de la pista contra los mecánicos del taller.
    let mechanic: { id: string; name: string } | null = null;
    let mechanicAmbiguous = false;
    if (overrides.mechanicId !== undefined) {
      resolved.mechanicEdited = true;
      if (overrides.mechanicId !== null) {
        mechanic =
          res.mechanics.find((m) => m.id === overrides.mechanicId) ?? null;
        if (!mechanic)
          throw new BadRequestException('El mecánico indicado no existe');
      }
    } else if (input.mechanicHint) {
      const matches = matchMechanics(input.mechanicHint, res.mechanics);
      if (matches.length === 1) mechanic = matches[0];
      else if (matches.length > 1) {
        mechanicAmbiguous = true;
        doubts.push({
          field: 'mechanicId',
          kind: 'MULTIPLE',
          options: matches.map((m) => ({ id: m.id, label: m.name })),
        });
      } else
        warnings.push(
          `No encuentro a ningún mecánico llamado «${input.mechanicHint}»: la cita queda sin mecánico`,
        );
    }
    resolved.mechanicId = mechanic?.id ?? null;
    resolved.mechanicLabel = mechanic?.name ?? null;

    // Trabajos y minutos.
    const jobs = await this.resolveJobs(
      tenantId,
      input,
      overrides,
      owner.vehicle?.id ?? null,
      doubts,
      warnings,
    );
    resolved.jobs = jobs;
    if (overrides.jobs) resolved.jobsEdited = true;
    const note =
      overrides.notes !== undefined ? overrides.notes : (input.note ?? '');
    if (note.trim()) resolved.notes = note.trim().slice(0, NOTES_MAX);
    if (overrides.notes !== undefined) resolved.notesEdited = true;
    const known = jobs.length > 0 && jobs.every((j) => j.minutes !== null);
    const total = known ? jobs.reduce((s, j) => s + (j.minutes ?? 0), 0) : 0;
    resolved.durationMinutes = total;

    let plan: SlotPlan = this.emptyPlan();
    if (known && total > MAX_MINUTES_PER_SLOT) {
      doubts.push({
        field: 'slot',
        kind: 'MISSING',
        message:
          'Los trabajos suman más de 24 horas: no caben en una sola visita',
      });
    } else if (known && (!mechanicAmbiguous || overrides.slot)) {
      plan = await this.placeSlot(
        {
          tenantId,
          res,
          now,
          durationMinutes: Math.max(MIN_SLOT_MINUTES, total),
          requiresBay: jobs.some((j) => j.requiresBay),
          mechanicId: mechanic?.id ?? null,
          label: this.jobsLabel(jobs),
          dayOnly: true,
          when:
            parseSpokenWhen(input.when) ??
            (overrides.refreshSlots
              ? { mode: 'FIRST_FREE', day: null, time: null, partOfDay: 'ANY' }
              : null),
        },
        overrides.slot,
      );
      warnings.push(...plan.warnings);
      doubts.push(...plan.doubts);
    }
    resolved.slot = plan.slot;
    resolved.slotSource = plan.source;
    resolved.when = plan.when;
    resolved.acceptedConflicts = plan.accepted;

    if (
      known &&
      (!mechanicAmbiguous || !!overrides.slot) &&
      !plan.slot &&
      !doubts.some((d) => d.field === 'slot')
    )
      doubts.push({
        field: 'slot',
        kind: 'MISSING',
        message: 'Indica cuándo quieres la cita',
      });

    const waiting = doubts.some((d) => d.kind !== 'CHOICE');
    return {
      status: waiting ? 'NEEDS_INPUT' : 'READY',
      blockedReason: null,
      resolved,
      doubts,
      warnings,
    };
  }

  private blocked(reason: string): ResolutionOutcome {
    return {
      status: 'BLOCKED',
      blockedReason: reason,
      resolved: {},
      doubts: [],
      warnings: [],
    };
  }

  private emptyPlan(): SlotPlan {
    return {
      slot: null,
      source: null,
      warnings: [],
      doubts: [],
      accepted: [],
      when: null,
      options: [],
    };
  }

  private jobsLabel(jobs: AppointmentResolvedJob[]): string {
    const label =
      jobs.length === 1
        ? jobs[0].name
        : `${jobs.length} trabajos: ${jobs
            .slice(0, 2)
            .map((j) => j.name)
            .join(', ')}${jobs.length > 2 ? '…' : ''}`;
    return label.slice(0, 120);
  }

  /** Hueco ya resuelto (con hora, o de día sin hora con `scheduledDate`). */
  private readSlot(value: unknown): AppointmentSlot | null {
    if (!value || typeof value !== 'object') return null;
    const s = value as Record<string, unknown>;
    return typeof s.id === 'string' &&
      (typeof s.startAt === 'string' || typeof s.scheduledDate === 'string')
      ? (s as unknown as AppointmentSlot)
      : null;
  }

  /** `slotId`, `startAt` y `scheduledDate` son tres formas de elegir cuándo: solo una. */
  private assertSlotPatch(patch: AssistantResolvedPatch) {
    if (patch.slotId !== undefined && patch.startAt !== undefined)
      throw new BadRequestException(
        'Elige un hueco o indica otra hora, no las dos cosas',
      );
    if (
      patch.scheduledDate !== undefined &&
      (patch.slotId !== undefined || patch.startAt !== undefined)
    )
      throw new BadRequestException(
        'Elige un hueco, indica otra hora o deja la cita sin hora, no varias cosas',
      );
  }

  /** Un hueco «Otra hora» o «Sin hora» conservado al corregir otra cosa. */
  private keptCustom(prev: AppointmentSlot): SlotOverride {
    return prev.startAt
      ? { kind: 'START', value: prev.startAt, source: 'CUSTOM', kept: true }
      : {
          kind: 'DAY',
          value: prev.scheduledDate ?? '',
          source: 'CUSTOM',
          kept: true,
        };
  }

  // ---------------------------------------------------------------- trabajos

  /**
   * Minutos por trabajo: los dictados o corregidos mandan; lo ya resuelto se conserva; el resto
   * se pide al estimador de la agenda manual (histórico, IA con marca/modelo/año del vehículo
   * del taller —nunca la matrícula—, plantilla). Si no da nada o falla, se propone
   * `DEFAULT_JOB_MINUTES` (editable) con un aviso: la cita no se bloquea por la IA.
   * La duda `MISSING` queda para nombres demasiado cortos y para «sin trabajos».
   */
  private async resolveJobs(
    tenantId: string,
    input: CreateAppointmentInput,
    overrides: AppointmentOverrides,
    vehicleId: string | null,
    doubts: AssistantDoubt[],
    warnings: string[],
  ): Promise<AppointmentResolvedJob[]> {
    const dictated = overrides.jobs
      ? overrides.jobs.map((j) => ({
          name: j.name,
          minutes: j.estimatedMinutes,
        }))
      : (input.jobs ?? []).map((j) => ({
          name: j.name,
          minutes: j.minutes ?? null,
        }));
    const prev = overrides.prevJobs;
    const reuse =
      !overrides.jobs &&
      !!prev &&
      prev.length === dictated.length &&
      prev.every((p, i) => p.name === dictated[i].name);

    const jobs: AppointmentResolvedJob[] = dictated.map((j, i) => {
      if (j.minutes !== null)
        return {
          name: j.name,
          minutes: j.minutes,
          source: 'DICTATED',
          requiresBay: requiresLiftByRule(j.name),
        };
      if (reuse && prev![i].minutes !== null) return prev![i];
      return {
        name: j.name,
        minutes: null,
        source: null,
        requiresBay: requiresLiftByRule(j.name),
      };
    });

    const pending = jobs
      .map((job, index) => ({ job, index }))
      .filter(({ job }) => job.minutes === null && job.name.length >= 2);
    if (pending.length > 0) {
      try {
        const estimate = await this.estimations.estimate(
          tenantId,
          {
            ...(vehicleId ? { vehicleId } : { vehicle: {} }),
            jobs: pending.map(({ job, index }) => ({
              key: `j${index}`,
              name: job.name,
            })),
          },
          { aiBudgetMs: ESTIMATE_AI_BUDGET_MS },
        );
        for (const out of estimate.jobs) {
          const target = jobs[Number(out.key.slice(1))];
          if (!target || !out.suggestion) continue;
          target.minutes = out.suggestion.minutes;
          target.source = out.suggestion.source as AppointmentJobSource;
          target.estimateId = out.suggestion.estimateId;
          target.confidence = out.suggestion.confidence;
          target.requiresBay = out.suggestion.requiresBay;
        }
      } catch {
        // Un fallo del estimador no rompe el borrador: esos trabajos usan el tiempo por defecto.
        this.logger.warn(`Estimación de la cita no disponible (${tenantId})`);
      }
      for (const { job } of pending) {
        if (job.minutes !== null) continue;
        job.minutes = DEFAULT_JOB_MINUTES;
        job.source = 'DEFAULT';
      }
    }
    if (
      jobs.some((job) => job.source === 'DEFAULT') &&
      !warnings.includes(DEFAULT_JOB_WARNING)
    )
      warnings.push(DEFAULT_JOB_WARNING);
    jobs.forEach((job, index) => {
      if (job.minutes === null)
        doubts.push({
          field: `jobs[${index}].estimatedMinutes`,
          kind: 'MISSING',
        });
    });
    if (jobs.length === 0) doubts.push({ field: 'jobs', kind: 'MISSING' });
    return jobs;
  }

  // ---------------------------------------------------------------- huecos

  /** Comprueba un hueco con la capacidad: fin calculado, bloqueos y avisos. */
  private async check(
    p: PlaceParams,
    startAt: Date,
    mechanicId: string | null,
    bayId: string | null,
  ) {
    const exclude = p.excludeSlotIds?.length
      ? [{ excludeSlotIds: p.excludeSlotIds }]
      : [];
    const { items } = await this.capacity.checkPlacements(
      p.tenantId,
      [
        {
          key: 'cita',
          startAt,
          durationMinutes: p.durationMinutes,
          mechanicId,
          bayId,
          requiresBay: p.requiresBay,
          label: p.label,
        },
      ],
      ...exclude,
    );
    const item = items[0];
    return {
      endAt: item.endAt,
      ...splitConflicts(item.conflicts),
      all: item.conflicts,
    };
  }

  private toSlot(
    p: PlaceParams,
    startAt: Date,
    endAt: Date,
    mechanicId: string | null,
    bayId: string | null,
  ): AppointmentSlot {
    const mechanicName = mechanicId
      ? (p.res.mechanics.find((m) => m.id === mechanicId)?.name ?? null)
      : null;
    const bayName = bayId
      ? (p.res.bays.find((b) => b.id === bayId)?.name ?? null)
      : null;
    return {
      id: buildSlotId(startAt, mechanicId, bayId),
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
      mechanicId,
      bayId,
      label: slotLabel(startAt, endAt, p.res.timeZone, mechanicName, bayName),
      dayLabel: slotDayLabel(startAt, p.res.timeZone),
      timeLabel: slotTimeLabel(startAt, endAt, p.res.timeZone),
    };
  }

  /**
   * `parseSlotId` + ids que existen en el taller (mecánico planificable y, con hora, elevador
   * activo). Un id de otro taller no pasa: da `null` y el cliente recibe 400.
   */
  private verifiedSlotId(p: PlaceParams, id: string): ParsedSlotId | null {
    const parsed = parseSlotId(id);
    if (!parsed) return null;
    if (
      parsed.mechanicId &&
      !p.res.mechanics.some((m) => m.id === parsed.mechanicId)
    )
      return null;
    if (
      parsed.kind === 'TIMED' &&
      parsed.bayId &&
      !p.res.bays.some((b) => b.id === parsed.bayId)
    )
      return null;
    return parsed;
  }

  /** Hueco de día sin hora: sin hora ni elevador, con el día y el mecánico opcional. */
  private toDaySlot(
    p: PlaceParams,
    date: string,
    mechanicId: string | null,
  ): AppointmentSlot {
    const mechanicName = mechanicId
      ? (p.res.mechanics.find((m) => m.id === mechanicId)?.name ?? null)
      : null;
    return {
      id: buildDaySlotId(date, mechanicId),
      startAt: null,
      endAt: null,
      scheduledDate: date,
      mechanicId,
      bayId: null,
      label: dayOnlyLabel(date, p.res.timeZone, mechanicName),
      dayLabel: longDayLabel(date, p.res.timeZone),
    };
  }

  /** Avisos de un día sin hora (`checkDayOnly`): taller cerrado bloquea; el resto avisa. */
  private async checkDay(
    p: PlaceParams,
    date: string,
    mechanicId: string | null,
  ) {
    const { items } = await this.capacity.checkDayOnly(p.tenantId, [
      {
        key: 'cita',
        slotId: p.excludeSlotIds?.[0] ?? null,
        date,
        durationMinutes: p.durationMinutes,
        mechanicId,
        label: p.label,
      },
    ]);
    return splitConflicts(items[0]?.conflicts ?? []);
  }

  private async placeSlot(
    p: PlaceParams,
    override: SlotOverride | undefined,
  ): Promise<SlotPlan> {
    if (override) {
      const chosen = await this.placeChosen(p, override);
      if (chosen) return chosen;
    }
    return this.placeFromWhen(p);
  }

  /**
   * Hueco elegido por el cliente («Otra hora», uno de los propuestos) o conservado. El cliente
   * recibe 400 si no vale; un hueco conservado que ya no vale se descarta (devuelve null).
   */
  private async placeChosen(
    p: PlaceParams,
    override: SlotOverride,
  ): Promise<SlotPlan | null> {
    const fail = (message: string): null => {
      if (override.kept) return null;
      throw new BadRequestException(message);
    };
    let startAt: Date | null = null;
    let day: string | null = null;
    let mechanicId: string | null;
    let bayId: string | null = null;
    if (override.kind === 'ID') {
      const parsed = this.verifiedSlotId(p, override.value);
      if (!parsed) return fail(INVALID_SLOT);
      mechanicId = parsed.mechanicId;
      if (parsed.kind === 'DAY') day = parsed.scheduledDate;
      else ({ startAt, bayId } = parsed);
    } else if (override.kind === 'DAY') {
      if (!isValidDateOnly(override.value))
        return fail('La fecha indicada no es válida');
      day = override.value;
      mechanicId = p.mechanicId;
    } else {
      startAt = new Date(override.value);
      if (Number.isNaN(startAt.getTime()))
        return fail('La fecha y hora indicadas no son válidas');
      mechanicId = p.mechanicId;
      bayId = p.bayId ?? null;
    }

    let slot: AppointmentSlot;
    let blocking: { message: string }[];
    let warnings: { code: string; message: string }[];
    if (day) {
      if (day < todayInZone(p.res.timeZone, p.now))
        return fail('Ese día ya ha pasado');
      ({ blocking, warnings } = await this.checkDay(p, day, mechanicId));
      slot = this.toDaySlot(p, day, mechanicId);
    } else {
      if (startAt!.getTime() <= p.now.getTime())
        return fail('Esa hora ya ha pasado');
      const placement = await this.check(p, startAt!, mechanicId, bayId);
      ({ blocking, warnings } = placement);
      slot = this.toSlot(
        p,
        startAt!,
        placement.endAt ?? startAt!,
        mechanicId,
        bayId,
      );
    }
    if (blocking.length > 0) return fail(blocking[0].message);

    const plan = this.emptyPlan();
    plan.slot = slot;
    plan.source = override.source;
    plan.warnings = warnings.map((c) => c.message);
    plan.accepted = warnings.map((c) => c.code);
    // Para un hueco de la lista se vuelven a ofrecer las alternativas, con el elegido marcado.
    if (override.source === 'SUGGESTED') {
      const flow = await this.placeFromWhen(p);
      const options = flow.options.map((o) => o.option);
      if (!options.some((o) => o.id === slot.id))
        options.unshift({ id: slot.id, label: slot.label });
      plan.when = flow.when;
      plan.doubts = [
        {
          field: 'slot',
          kind: 'CHOICE',
          options,
          defaultOptionId: slot.id,
        },
      ];
    } else {
      plan.when = (await this.whenKey(p)) ?? null;
    }
    return plan;
  }

  private hoursOf(res: Resources) {
    return (date: string) => res.shopSchedule[String(isoWeekday(date))] ?? null;
  }

  private async whenKey(p: PlaceParams): Promise<ResolvedWhenKey | null> {
    if (!p.when) return null;
    const rw = resolveSpokenWhen(p.when, {
      now: p.now,
      timeZone: p.res.timeZone,
      hours: this.hoursOf(p.res),
    });
    return this.keyOf(p.when, rw);
  }

  private keyOf(
    when: SpokenWhen,
    rw: ReturnType<typeof resolveSpokenWhen>,
  ): ResolvedWhenKey {
    if (rw.kind === 'EXACT')
      return {
        mode: when.mode,
        date: rw.date,
        time: rw.time,
        partOfDay: when.partOfDay,
      };
    if (rw.kind === 'RANGE')
      return {
        mode: when.mode,
        date: rw.fromDate,
        time: null,
        partOfDay: rw.preference,
      };
    return {
      mode: when.mode,
      date: null,
      time: when.time,
      partOfDay: when.partOfDay,
    };
  }

  /** Propone hasta 3 huecos libres de la capacidad. */
  private async propose(
    p: PlaceParams,
    fromDate: string,
    horizonDays: number,
    preference: PartOfDay,
  ) {
    return this.capacity.suggest(p.tenantId, {
      durationMinutes: p.durationMinutes,
      fromDate,
      horizonDays,
      preference,
      mechanicId: p.mechanicId,
      requiresBay: p.requiresBay,
      limit: SLOT_OPTIONS,
      notBefore: p.now,
      ...(p.excludeSlotIds?.length ? { excludeSlotIds: p.excludeSlotIds } : {}),
    });
  }

  private choicesOf(
    p: PlaceParams,
    suggestions: Awaited<ReturnType<CapacityService['suggest']>>['suggestions'],
  ): SlotChoice[] {
    return suggestions.map((s) => {
      const slot = this.toSlot(p, s.startAt, s.endAt, s.mechanicId, s.bayId);
      return { option: { id: slot.id, label: slot.label }, slot };
    });
  }

  /** Hueco a partir de lo dictado (`when`). */
  private async placeFromWhen(p: PlaceParams): Promise<SlotPlan> {
    const plan = this.emptyPlan();
    const missing = (message: string): SlotPlan => {
      plan.doubts.push({ field: 'slot', kind: 'MISSING', message });
      return plan;
    };
    if (!p.when) return missing('Indica cuándo quieres la cita');

    const rw = resolveSpokenWhen(p.when, {
      now: p.now,
      timeZone: p.res.timeZone,
      hours: this.hoursOf(p.res),
    });
    plan.when = this.keyOf(p.when, rw);

    if (rw.kind === 'DOUBT') {
      if (rw.reason !== 'AMBIGUOUS_HOUR' || !rw.candidates)
        return missing(rw.message);
      // «A las 4»: las dos horas posibles, solo las que caben, sin elegir ninguna.
      const options: AssistantDoubtOption[] = [];
      for (const candidate of rw.candidates) {
        const placement = await this.check(
          p,
          candidate,
          p.mechanicId,
          p.bayId ?? null,
        );
        if (placement.blocking.length > 0) continue;
        const slot = this.toSlot(
          p,
          candidate,
          placement.endAt ?? candidate,
          p.mechanicId,
          p.bayId ?? null,
        );
        options.push({ id: slot.id, label: slot.label });
      }
      if (options.length === 0) return missing(rw.message);
      plan.doubts.push({
        field: 'slot',
        kind: 'MULTIPLE',
        options,
        message: rw.message,
      });
      return plan;
    }

    if (rw.kind === 'EXACT') {
      const placement = await this.check(
        p,
        rw.startAt,
        p.mechanicId,
        p.bayId ?? null,
      );
      if (placement.blocking.length > 0) {
        plan.warnings.push(...placement.blocking.map((c) => c.message));
        const flow = await this.propose(p, rw.date, FIRST_FREE_DAYS, 'ANY');
        const choices = this.choicesOf(p, flow.suggestions);
        plan.doubts.push({
          field: 'slot',
          kind: choices.length ? 'MULTIPLE' : 'MISSING',
          ...(choices.length ? { options: choices.map((c) => c.option) } : {}),
          message: choices.length
            ? 'Esa hora no es posible. Elige otro hueco o indica otra hora'
            : 'Esa hora no es posible y no hay huecos libres en las próximas semanas',
        });
        plan.options = choices;
        return plan;
      }
      plan.slot = this.toSlot(
        p,
        rw.startAt,
        placement.endAt ?? rw.startAt,
        p.mechanicId,
        p.bayId ?? null,
      );
      plan.source = 'EXACT';
      plan.warnings = placement.warnings.map((c) => c.message);
      plan.accepted = placement.warnings.map((c) => c.code);
      if (rw.adjustedForClockChange)
        plan.warnings.push(
          'Esa hora no existe por el cambio de hora: se ha adelantado una hora',
        );
      return plan;
    }

    // D-211: solo un día concreto («el viernes») = cita de día sin hora.
    if (p.dayOnly && isWholeDay(p.when))
      return this.placeDayOnly(p, plan, rw.fromDate);

    // RANGE: primer hueco, día o semana.
    let result = await this.propose(p, rw.fromDate, rw.days, rw.preference);
    let fallback = false;
    if (result.suggestions.length === 0 && rw.days < FIRST_FREE_DAYS) {
      fallback = true;
      result = await this.propose(
        p,
        rw.fromDate,
        FIRST_FREE_DAYS,
        rw.preference,
      );
    }
    if (result.suggestions.length === 0 && rw.preference !== 'ANY') {
      result = await this.propose(p, rw.fromDate, FIRST_FREE_DAYS, 'ANY');
    }
    const choices = this.choicesOf(p, result.suggestions);
    if (choices.length === 0)
      return missing(
        result.reason === 'TOO_LONG_FOR_A_DAY'
          ? 'Los trabajos son más largos que cualquier jornada: no caben en un solo día'
          : 'No hay huecos libres en las próximas semanas',
      );
    if (fallback && rw.fromDayLabel)
      plan.warnings.push(`${capitalize(rw.fromDayLabel)} no cabe`);
    plan.options = choices;
    plan.slot = choices[0].slot;
    plan.source = 'SUGGESTED';
    plan.doubts.push({
      field: 'slot',
      kind: 'CHOICE',
      options: choices.map((c) => c.option),
      defaultOptionId: choices[0].option.id,
    });
    return plan;
  }

  /**
   * Solo se dijo un día: propone la cita de día sin hora (por defecto) y hasta 3 huecos de ese
   * día. Taller cerrado bloquea (se ofrecen huecos desde ese día, como una hora imposible);
   * día completo o mecánico ausente son avisos que se aceptan al confirmar.
   */
  private async placeDayOnly(
    p: PlaceParams,
    plan: SlotPlan,
    date: string,
  ): Promise<SlotPlan> {
    const { blocking, warnings } = await this.checkDay(p, date, p.mechanicId);
    if (blocking.length > 0) {
      plan.warnings.push(...blocking.map((c) => c.message));
      const flow = await this.propose(p, date, FIRST_FREE_DAYS, 'ANY');
      const choices = this.choicesOf(p, flow.suggestions);
      plan.doubts.push({
        field: 'slot',
        kind: choices.length ? 'MULTIPLE' : 'MISSING',
        ...(choices.length ? { options: choices.map((c) => c.option) } : {}),
        message: choices.length
          ? 'Ese día no es posible. Elige otro hueco o indica otro día'
          : 'Ese día no es posible y no hay huecos libres en las próximas semanas',
      });
      plan.options = choices;
      return plan;
    }
    const day = this.toDaySlot(p, date, p.mechanicId);
    const choices = this.choicesOf(
      p,
      (await this.propose(p, date, 1, 'ANY')).suggestions,
    );
    plan.options = [
      { option: { id: day.id, label: day.label }, slot: day },
      ...choices,
    ];
    plan.slot = day;
    plan.source = 'SUGGESTED';
    plan.warnings = warnings.map((c) => c.message);
    plan.accepted = warnings.map((c) => c.code);
    plan.doubts.push({
      field: 'slot',
      kind: 'CHOICE',
      options: plan.options.map((o) => o.option),
      defaultOptionId: day.id,
    });
    return plan;
  }
}
