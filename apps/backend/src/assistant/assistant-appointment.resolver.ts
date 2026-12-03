import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { WorkOrderStatus } from '@prisma/client';
import { CapacityService } from '../capacity/capacity.service';
import { isoWeekday } from '../common/time/zoned-time';
import { EstimationsService } from '../estimations/estimations.service';
import { requiresLiftByRule } from '../estimations/lib/job-text';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  ActorContext,
  AppointmentResolverPort,
  AssistantResolverService,
  CreateAppointmentInput,
  ResolutionOutcome,
  assertPatchFields,
} from './assistant-resolver.service';
import { OwnerOverrides, resolveOwner } from './assistant-owner.resolver';
import {
  ParsedSlotId,
  buildSlotId,
  capitalize,
  matchMechanics,
  parseSlotId,
  slotLabel,
  splitConflicts,
} from './lib/appointment-slots';
import {
  AssistantActionV1,
  AssistantDoubt,
  AssistantDoubtOption,
  AssistantResolvedPatch,
} from './lib/assistant.types';
import {
  FIRST_FREE_DAYS,
  PartOfDay,
  SpokenWhen,
  parseSpokenWhen,
  resolveSpokenWhen,
} from './lib/spoken-date';

export type AppointmentJobSource = 'DICTATED' | 'HISTORY' | 'AI' | 'TEMPLATE';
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
  startAt: string;
  endAt: string;
  mechanicId: string | null;
  bayId: string | null;
  label: string;
}

/** Pista `when` resuelta que se guarda para «Volver a hablar» (mismo valor = misma pista). */
export interface ResolvedWhenKey {
  mode: string;
  date: string | null;
  time: string | null;
  partOfDay: PartOfDay;
}

interface SlotOverride {
  kind: 'ID' | 'START';
  value: string;
  source: SlotSource;
  /** Conservado de la resolución anterior: si ya no vale se recalcula en vez de dar 400. */
  kept: boolean;
}

interface AppointmentOverrides extends OwnerOverrides {
  jobs?: { name: string; estimatedMinutes: number }[];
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
}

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly capacity: CapacityService,
    private readonly estimations: EstimationsService,
    resolver: AssistantResolverService,
  ) {
    resolver.useAppointments(this);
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
    assertPatchFields(patch, [
      'slotId',
      'startAt',
      'mechanicId',
      'refreshSlots',
      'vehicleId',
      'vehiclePlateText',
      'customerContactName',
      'customerContactPhone',
      'jobs',
    ]);
    if (patch.vehicleId !== undefined && patch.vehiclePlateText !== undefined)
      throw new BadRequestException(
        'Indica el vehículo o una matrícula temporal, no las dos cosas',
      );
    if (patch.slotId !== undefined && patch.startAt !== undefined)
      throw new BadRequestException(
        'Elige un hueco o indica otra hora, no las dos cosas',
      );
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
    } else if (prevSlot) {
      if (!jobsChanged && !mechanicChanged)
        slot = {
          kind: 'ID',
          value: prevSlot.id,
          source: prevSource,
          kept: true,
        };
      else if (prevSource === 'CUSTOM')
        slot = {
          kind: 'START',
          value: prevSlot.startAt,
          source: 'CUSTOM',
          kept: true,
        };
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
      customerContactName:
        patch.customerContactName ??
        text(prev.customerContactName) ??
        (prev.contactEdited === true ? '' : undefined),
      customerContactPhone:
        patch.customerContactPhone ??
        text(prev.customerContactPhone) ??
        (prev.contactEdited === true ? '' : undefined),
      jobs,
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
    const ownerOverrides: OwnerOverrides = {
      vehicleId: overrides.vehicleId,
      vehiclePlateText: overrides.vehiclePlateText,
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
      else if (workOrder.vehiclePlateText)
        ownerOverrides.vehiclePlateText = workOrder.vehiclePlateText;
    }
    const owner = await resolveOwner(
      this.prisma,
      tenantId,
      input,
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
    );
    resolved.jobs = jobs;
    if (overrides.jobs) resolved.jobsEdited = true;
    if (input.note) resolved.notes = input.note.slice(0, NOTES_MAX);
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

  private readSlot(value: unknown): AppointmentSlot | null {
    if (!value || typeof value !== 'object') return null;
    const s = value as Record<string, unknown>;
    return typeof s.id === 'string' && typeof s.startAt === 'string'
      ? (s as unknown as AppointmentSlot)
      : null;
  }

  // ---------------------------------------------------------------- trabajos

  /**
   * Minutos por trabajo: los dictados o corregidos mandan; lo ya resuelto se conserva; el resto
   * se pide al estimador de la agenda manual (histórico, IA con marca/modelo/año del vehículo
   * del taller —nunca la matrícula—, plantilla). Si no da nada o falla, duda `MISSING`.
   */
  private async resolveJobs(
    tenantId: string,
    input: CreateAppointmentInput,
    overrides: AppointmentOverrides,
    vehicleId: string | null,
    doubts: AssistantDoubt[],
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
        const estimate = await this.estimations.estimate(tenantId, {
          ...(vehicleId ? { vehicleId } : { vehicle: {} }),
          jobs: pending.map(({ job, index }) => ({
            key: `j${index}`,
            name: job.name,
          })),
        });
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
        // Un fallo del estimador no rompe el borrador: esos trabajos quedan con duda.
        this.logger.warn(`Estimación de la cita no disponible (${tenantId})`);
      }
    }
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
    const { items } = await this.capacity.checkPlacements(p.tenantId, [
      {
        key: 'cita',
        startAt,
        durationMinutes: p.durationMinutes,
        mechanicId,
        bayId,
        requiresBay: p.requiresBay,
        label: p.label,
      },
    ]);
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
    };
  }

  /** `parseSlotId` + ids que existen en el taller (mecánico planificable y elevador activo). */
  private verifiedSlotId(p: PlaceParams, id: string): ParsedSlotId | null {
    const parsed = parseSlotId(id);
    if (!parsed) return null;
    if (
      parsed.mechanicId &&
      !p.res.mechanics.some((m) => m.id === parsed.mechanicId)
    )
      return null;
    if (parsed.bayId && !p.res.bays.some((b) => b.id === parsed.bayId))
      return null;
    return parsed;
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
    let startAt: Date;
    let mechanicId: string | null;
    let bayId: string | null = null;
    if (override.kind === 'ID') {
      const parsed = this.verifiedSlotId(p, override.value);
      if (!parsed) return fail(INVALID_SLOT);
      ({ startAt, mechanicId, bayId } = parsed);
    } else {
      startAt = new Date(override.value);
      if (Number.isNaN(startAt.getTime()))
        return fail('La fecha y hora indicadas no son válidas');
      mechanicId = p.mechanicId;
    }
    if (startAt.getTime() <= p.now.getTime())
      return fail('Esa hora ya ha pasado');
    const placement = await this.check(p, startAt, mechanicId, bayId);
    if (placement.blocking.length > 0)
      return fail(placement.blocking[0].message);

    const slot = this.toSlot(
      p,
      startAt,
      placement.endAt ?? startAt,
      mechanicId,
      bayId,
    );
    const plan = this.emptyPlan();
    plan.slot = slot;
    plan.source = override.source;
    plan.warnings = placement.warnings.map((c) => c.message);
    plan.accepted = placement.warnings.map((c) => c.code);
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
        const placement = await this.check(p, candidate, p.mechanicId, null);
        if (placement.blocking.length > 0) continue;
        const slot = this.toSlot(
          p,
          candidate,
          placement.endAt ?? candidate,
          p.mechanicId,
          null,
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
      const placement = await this.check(p, rw.startAt, p.mechanicId, null);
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
        null,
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
}
