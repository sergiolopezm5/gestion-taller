import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  WorkOrderServiceLaborStatus,
  WorkOrderServiceStatus,
  WorkOrderStatus,
} from '@prisma/client';
import {
  jobSimilarity,
  jobTokens,
  normalizeJobName,
} from '../estimations/lib/job-text';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  OPEN_WORK_ORDER_WHERE,
  openWorkOrderWarning,
} from '../work-orders/lib/work-order-status';
import {
  AssistantActionV1,
  AssistantDoubt,
  AssistantResolvedPatch,
} from './lib/assistant.types';
import {
  MaterialCandidate,
  canonicalUnit,
  materialLabel,
  materialTokens,
  pickClearMaterial,
  rankMaterials,
} from './lib/material-match';
import { UnitConversion, convertQuantity } from './lib/unit-conversion';
import {
  formatPlate,
  normalizePlate,
  plateContainsDigits,
  plateSearchKeys,
  platesEqual,
} from './lib/spoken-plate';
import {
  OPEN_WO_SELECT,
  OpenWorkOrder,
  woLabel,
} from './lib/work-order-labels';

export interface ActorContext {
  userId: string;
  role: Role;
}

/** Lo que la resolución aporta a una acción (el resto lo pone el servicio de borradores). */
export interface ResolutionOutcome {
  status: 'READY' | 'NEEDS_INPUT' | 'BLOCKED';
  blockedReason: string | null;
  resolved: Record<string, unknown>;
  doubts: AssistantDoubt[];
  warnings: string[];
}

export interface ClockStartHints {
  plateHint?: string | null;
  digitsHint?: string | null;
  jobHint?: string | null;
}

/** Un job candidato para fichar con sus labores abiertas. */
interface ServiceCandidate {
  id: string;
  name: string;
  labors: {
    id: string;
    name: string;
    status: WorkOrderServiceLaborStatus;
    mechanicId: string | null;
  }[];
}

/** Trabajo de una OT al que se puede apuntar mano de obra o material. */
interface JobCandidate {
  id: string;
  name: string;
  status?: WorkOrderServiceStatus;
  serviceTemplateId?: string | null;
}

interface TemplateCandidate {
  id: string;
  name: string;
  /** Suma de los minutos estimados de sus labores. */
  minutes: number;
}

interface VehicleCandidate {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  customerId: string;
}

export interface LaborInput extends ClockStartHints {
  minutes?: number | null;
  note?: string | null;
}

export interface MaterialInput extends ClockStartHints {
  query?: string | null;
  quantity?: number | null;
  unit?: string | null;
}

export interface CreateWorkOrderInput extends ClockStartHints {
  jobs?: { name: string; minutes?: number | null }[] | null;
  note?: string | null;
}

interface ResolveOpts {
  contextWorkOrderId?: string | null;
  overrides?: AssistantResolvedPatch;
}

/** Tope de OT abiertas que se cargan para comparar matrículas en memoria. */
const MAX_OPEN_WORK_ORDERS = 1000;
const MAX_OPTIONS = 10;
const JOB_MATCH_THRESHOLD = 0.3;
const MAX_MATERIAL_CANDIDATES = 200;
const MAX_MATERIAL_OPTIONS = 5;
const MAX_TEMPLATES = 500;
const MAX_VEHICLE_CANDIDATES = 50;
/** Candidatas que se traen de BD para comparar matrículas normalizadas en memoria. */
const MAX_PLATE_CANDIDATES = 200;
const CONTACT_NAME_MAX = 120;
const CONTACT_PHONE_MAX = 30;
const PLATE_TEXT_MAX = 20;
const VEHICLE_SELECT = {
  id: true,
  plate: true,
  brand: true,
  model: true,
  customerId: true,
} as const;
const DEFAULT_LABOR_NAME = 'Mano de obra';
/** Valor del PATCH `serviceId` que deja el material sin trabajo. */
const NO_SERVICE_ID = 'none';
const NOTES_MAX = 300;
const LABOR_NOTE_MAX = 120;
const NO_SERVICE_OPTION = { id: NO_SERVICE_ID, label: 'Sin trabajo concreto' };
const RATE_PATTERN = /^\d{1,4}(\.\d{1,2})?$/;

function matchesPlate(wo: OpenWorkOrder, plate: string): boolean {
  return (
    platesEqual(wo.vehicle?.plate, plate) ||
    platesEqual(wo.vehiclePlateText, plate)
  );
}

function matchesDigits(wo: OpenWorkOrder, digits: string): boolean {
  return (
    plateContainsDigits(wo.vehicle?.plate, digits) ||
    plateContainsDigits(wo.vehiclePlateText, digits)
  );
}

function blockedOutcome(
  reason: string,
  resolved: Record<string, unknown> = {},
): ResolutionOutcome {
  return {
    status: 'BLOCKED',
    blockedReason: reason,
    resolved,
    doubts: [],
    warnings: [],
  };
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/** Número con coma decimal, como se lee en la interfaz ("0,5"). */
function spanishNumber(value: number): string {
  return formatQuantity(value).replace('.', ',');
}

/** Texto guardado en `resolved`, también vacío (un borrado explícito). */
function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function num(value: unknown): number | undefined {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Cantidad como decimal en texto ("4", "0.5"), como la espera `WorkOrderPartsService`. */
function formatQuantity(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** Tarifa como cadena decimal con 2 decimales ("45.00"); null si no hay o no es válida. */
function rateString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  try {
    const rate = new Prisma.Decimal(String(value));
    return rate.isNegative() ? null : rate.toFixed(2);
  } catch {
    return null;
  }
}

function isClosedJob(service: { status?: WorkOrderServiceStatus }): boolean {
  return (
    service.status === WorkOrderServiceStatus.DONE ||
    service.status === WorkOrderServiceStatus.CANCELLED
  );
}

/** Aviso (no bloqueo) si el trabajo elegido está terminado o cancelado. */
function jobWarning(service: JobCandidate): string | null {
  if (service.status === WorkOrderServiceStatus.DONE)
    return `El trabajo «${service.name}» está terminado`;
  if (service.status === WorkOrderServiceStatus.CANCELLED)
    return `El trabajo «${service.name}» está cancelado`;
  return null;
}

/** Matrícula temporal tecleada: mayúsculas y espacios simples; null si no tiene 2 letras o números. */
function cleanPlateText(value: string): string | null {
  const text = value.trim().replace(/\s+/g, ' ').toUpperCase();
  return normalizePlate(text).length >= 2 && text.length <= PLATE_TEXT_MAX
    ? text
    : null;
}

function vehicleLabel(v: VehicleCandidate): string {
  const model = [v.brand, v.model].filter(Boolean).join(' ');
  return model ? `${formatPlate(v.plate)} · ${model}` : formatPlate(v.plate);
}

const NO_FIELD_MESSAGE = 'Ese campo no se puede corregir en esta acción';

/** Falla con 400 si el PATCH trae un campo que la acción no admite. */
function assertPatchFields(patch: AssistantResolvedPatch, allowed: string[]) {
  const extra = Object.entries(patch).some(
    ([k, v]) => v !== undefined && !allowed.includes(k),
  );
  if (extra) throw new BadRequestException(NO_FIELD_MESSAGE);
}

/**
 * Resolución de las acciones contra la BD del taller. Todo con `TenantPrisma.where`:
 * el cliente nunca aporta un id que no se verifique contra el tenant.
 */
@Injectable()
export class AssistantResolverService {
  constructor(private readonly prisma: PrismaService) {}

  /** La OT fijada con `contextWorkOrderId` debe ser del taller (404 si no). */
  async assertWorkOrderInTenant(
    tenantId: string,
    workOrderId: string,
  ): Promise<void> {
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });
    if (!wo) throw new NotFoundException('La orden de trabajo no existe');
  }

  private loadOpenWorkOrders(tenantId: string): Promise<OpenWorkOrder[]> {
    return this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, { ...OPEN_WORK_ORDER_WHERE }),
      select: OPEN_WO_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_OPEN_WORK_ORDERS,
    });
  }

  /** Una OT abierta del taller por id (la elegida a mano puede ser más antigua que el tope). */
  private loadOpenWorkOrder(
    tenantId: string,
    id: string,
  ): Promise<OpenWorkOrder | null> {
    return this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id, ...OPEN_WORK_ORDER_WHERE }),
      select: OPEN_WO_SELECT,
    });
  }

  private async activeEntryWarning(
    tenantId: string,
    userId: string,
  ): Promise<string | null> {
    const active = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { userId, finishedAt: null }),
      select: {
        workOrder: {
          select: {
            internalNumber: true,
            vehiclePlateText: true,
            vehicle: { select: { plate: true } },
          },
        },
      },
    });
    if (!active) return null;
    const plate =
      active.workOrder.vehicle?.plate ?? active.workOrder.vehiclePlateText;
    return `Se parará el fichaje de ${plate ? `la ${formatPlate(plate)}` : `la OT ${active.workOrder.internalNumber}`}`;
  }

  /**
   * Qué OT abierta: la elegida a mano, la fijada por contexto o la de la matrícula dictada.
   * Devuelve la OT o el resultado (bloqueo o duda) que corta la resolución.
   */
  private async resolveWorkOrder(
    tenantId: string,
    hints: ClockStartHints,
    opts: { contextWorkOrderId?: string | null; overrideWorkOrderId?: string },
  ): Promise<
    | { wo: OpenWorkOrder; partialMatch: boolean }
    | { outcome: ResolutionOutcome }
  > {
    const blocked = (reason: string) => ({
      outcome: blockedOutcome(reason),
    });

    if (opts.overrideWorkOrderId) {
      const wo = await this.loadOpenWorkOrder(
        tenantId,
        opts.overrideWorkOrderId,
      );
      if (!wo)
        throw new BadRequestException(
          'La OT indicada no existe o ya no está abierta',
        );
      return { wo, partialMatch: false };
    }

    const plate = hints.plateHint ?? null;
    const digits = plate ? null : (hints.digitsHint ?? null);
    const ctx = opts.contextWorkOrderId
      ? await this.loadOpenWorkOrder(tenantId, opts.contextWorkOrderId)
      : null;
    if (opts.contextWorkOrderId && !ctx)
      return blocked('La OT fijada ya no está abierta');

    const hasHint = !!plate || !!digits;
    const matcher = (w: OpenWorkOrder) =>
      plate ? matchesPlate(w, plate) : matchesDigits(w, digits!);
    const noMatchReason = plate
      ? `La ${formatPlate(plate)} no tiene OT abierta`
      : `Ninguna OT abierta tiene una matrícula con ${digits}`;

    if (ctx) {
      if (!hasHint || matcher(ctx)) return { wo: ctx, partialMatch: false };
      const others = (await this.loadOpenWorkOrders(tenantId)).filter(
        (w) => w.id !== ctx.id && matcher(w),
      );
      if (others.length === 0) return blocked(noMatchReason);
      return { outcome: this.workOrderDoubt([ctx, ...others]) };
    }

    const wos = await this.loadOpenWorkOrders(tenantId);
    if (!hasHint) {
      return {
        outcome: {
          status: 'NEEDS_INPUT',
          blockedReason: null,
          resolved: {},
          doubts: [
            {
              field: 'workOrderId',
              kind: 'MISSING',
              options: this.toOptions(wos.slice(0, MAX_OPTIONS)),
            },
          ],
          warnings: [],
        },
      };
    }
    const matches = wos.filter(matcher);
    if (matches.length === 0) return blocked(noMatchReason);
    if (matches.length > 1) return { outcome: this.workOrderDoubt(matches) };
    return { wo: matches[0], partialMatch: !plate };
  }

  async resolveClockStart(
    tenantId: string,
    actor: ActorContext,
    hints: ClockStartHints & { notes?: string | null },
    opts: {
      contextWorkOrderId?: string | null;
      overrides?: AssistantResolvedPatch;
    } = {},
  ): Promise<ResolutionOutcome> {
    const overrides = opts.overrides ?? {};
    const picked = await this.resolveWorkOrder(tenantId, hints, {
      contextWorkOrderId: opts.contextWorkOrderId,
      overrideWorkOrderId: overrides.workOrderId,
    });
    if ('outcome' in picked) return picked.outcome;
    const { wo, partialMatch } = picked;
    const blocked = (
      reason: string,
      resolved: Record<string, unknown> = {},
    ): ResolutionOutcome => blockedOutcome(reason, resolved);

    const resolved: Record<string, unknown> = {
      workOrderId: wo.id,
      workOrderLabel: woLabel(wo),
    };
    if (partialMatch) resolved.partialMatch = true;
    // Un PATCH vacío borra las notas dictadas (queda `''`, para que no reaparezcan al re-resolver).
    const notes = (overrides.notes ?? hints.notes)?.trim();
    if (notes !== undefined && (notes || overrides.notes !== undefined))
      resolved.notes = notes.slice(0, NOTES_MAX);

    // 2. Qué trabajo (y labor)
    const services = await this.loadServiceCandidates(tenantId, wo.id);
    const job = this.chooseJob(
      actor,
      services,
      hints.jobHint ?? null,
      overrides,
    );
    if (job.error) return blocked(job.error, resolved);
    if (job.service) {
      resolved.workOrderServiceId = job.service.id;
      resolved.workOrderServiceName = job.service.name;
    }
    if (job.labor) {
      resolved.workOrderServiceLaborId = job.labor.id;
      resolved.workOrderServiceLaborName = job.labor.name;
      if (wo.status === WorkOrderStatus.WAITING_PARTS) {
        return blocked(
          'La OT está esperando piezas: no se puede fichar en una labor',
          resolved,
        );
      }
    }

    const warnings: string[] = [];
    const woWarning = openWorkOrderWarning(wo);
    if (woWarning) warnings.push(woWarning);
    const stopWarning = await this.activeEntryWarning(tenantId, actor.userId);
    if (stopWarning) warnings.push(stopWarning);

    return {
      status: job.doubts.length ? 'NEEDS_INPUT' : 'READY',
      blockedReason: null,
      resolved,
      doubts: job.doubts,
      warnings,
    };
  }

  async resolveClockStop(
    tenantId: string,
    actor: ActorContext,
    hints: { plateHint?: string | null } = {},
    overrideTimeEntryId?: string,
  ): Promise<ResolutionOutcome> {
    const entry = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, {
        userId: actor.userId,
        finishedAt: null,
        ...(overrideTimeEntryId ? { id: overrideTimeEntryId } : {}),
      }),
      orderBy: { startedAt: 'desc' },
      select: {
        id: true,
        workOrderId: true,
        workOrder: {
          select: {
            internalNumber: true,
            vehiclePlateText: true,
            vehicle: { select: { plate: true } },
          },
        },
      },
    });
    if (!entry) {
      if (overrideTimeEntryId)
        throw new BadRequestException('El fichaje indicado no está en marcha');
      return {
        status: 'BLOCKED',
        blockedReason: 'No tienes ningún fichaje en marcha',
        resolved: {},
        doubts: [],
        warnings: [],
      };
    }
    const plate =
      entry.workOrder.vehicle?.plate ?? entry.workOrder.vehiclePlateText;
    const warnings: string[] = [];
    if (hints.plateHint && plate && !platesEqual(plate, hints.plateHint)) {
      warnings.push(
        `Tu fichaje en marcha es de la ${formatPlate(plate)}, no de la ${formatPlate(hints.plateHint)}`,
      );
    }
    return {
      status: 'READY',
      blockedReason: null,
      resolved: {
        timeEntryId: entry.id,
        workOrderId: entry.workOrderId,
        workOrderLabel: plate
          ? formatPlate(plate)
          : `OT ${entry.workOrder.internalNumber}`,
      },
      doubts: [],
      warnings,
    };
  }

  // ------------------------------------------------------------ mano de obra, material y crear OT

  /** Trabajos de la OT en cualquier estado (como el modo manual), los activos primero. */
  private async loadJobCandidates(
    tenantId: string,
    workOrderId: string,
  ): Promise<JobCandidate[]> {
    const rows: JobCandidate[] = await this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, status: true, serviceTemplateId: true },
    });
    const rank = (s: JobCandidate) => (isClosedJob(s) ? 1 : 0);
    return [...rows].sort((x, y) => rank(x) - rank(y));
  }

  private async loadTemplates(tenantId: string): Promise<TemplateCandidate[]> {
    const rows = await this.prisma.serviceTemplate.findMany({
      where: TenantPrisma.where(tenantId, { isArchived: false }),
      select: {
        id: true,
        name: true,
        labors: { where: { tenantId }, select: { estimatedMinutes: true } },
      },
      take: MAX_TEMPLATES,
    });
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      minutes: (t.labors ?? []).reduce(
        (sum: number, l: { estimatedMinutes: number | null }) =>
          sum + (l.estimatedMinutes ?? 0),
        0,
      ),
    }));
  }

  /** Plantilla no archivada con el mismo nombre normalizado. */
  private templateFor(
    templates: TemplateCandidate[],
    name: string,
  ): TemplateCandidate | undefined {
    const wanted = normalizeJobName(name);
    return wanted
      ? templates.find((t) => normalizeJobName(t.name) === wanted)
      : undefined;
  }

  /** Compara una pista con los trabajos de la OT: uno claro, varios empatados o ninguno. */
  private matchJobs(
    services: JobCandidate[],
    hint: string,
  ):
    | { kind: 'one'; service: JobCandidate }
    | { kind: 'many'; services: JobCandidate[] }
    | { kind: 'none' } {
    const wanted = jobTokens(hint);
    const scored = services
      .map((service) => ({
        service,
        score: jobSimilarity(wanted, jobTokens(service.name)),
      }))
      .filter((s) => s.score >= JOB_MATCH_THRESHOLD)
      .sort((a, b) => b.score - a.score);
    if (scored.length === 0) return { kind: 'none' };
    if (scored.length === 1 || scored[0].score > scored[1].score)
      return { kind: 'one', service: scored[0].service };
    return { kind: 'many', services: scored.map((s) => s.service) };
  }

  private jobOptions(services: JobCandidate[]) {
    return services
      .slice(0, MAX_OPTIONS)
      .map((s) => ({ id: s.id, label: s.name }));
  }

  /**
   * El trabajo que se elige solo cuando no hay pista: el único activo (o el único, si todos
   * están cerrados). Con varios, se pregunta.
   */
  private onlyJob(services: JobCandidate[]): JobCandidate | undefined {
    const active = services.filter((s) => !isClosedJob(s));
    const pool = active.length > 0 ? active : services;
    return pool.length === 1 ? pool[0] : undefined;
  }

  private status(doubts: AssistantDoubt[]): 'READY' | 'NEEDS_INPUT' {
    return doubts.length ? 'NEEDS_INPUT' : 'READY';
  }

  /**
   * `ADD_LABOR`: OT, trabajo (existente, duda o nuevo con su plantilla) y minutos.
   * `opts.mechanicId` es el autor si es MECHANIC (D-103); se conserva al corregir.
   */
  async resolveAddLabor(
    tenantId: string,
    _actor: ActorContext,
    input: LaborInput & { jobHint?: string | null },
    opts: ResolveOpts & { mechanicId?: string | null } = {},
  ): Promise<ResolutionOutcome> {
    const overrides = opts.overrides ?? {};
    const picked = await this.resolveWorkOrder(tenantId, input, {
      contextWorkOrderId: opts.contextWorkOrderId,
      overrideWorkOrderId: overrides.workOrderId,
    });
    if ('outcome' in picked) return picked.outcome;
    const { wo, partialMatch } = picked;
    const resolved: Record<string, unknown> = {
      workOrderId: wo.id,
      workOrderLabel: woLabel(wo),
    };
    if (partialMatch) resolved.partialMatch = true;

    const hint = input.jobHint?.trim() || null;
    const services = await this.loadJobCandidates(tenantId, wo.id);
    const doubts: AssistantDoubt[] = [];
    let newServiceName: string | null = null;

    if (overrides.serviceId) {
      const service = services.find((s) => s.id === overrides.serviceId);
      if (!service)
        throw new BadRequestException(
          'El trabajo indicado no pertenece a esta OT',
        );
      resolved.serviceId = service.id;
      resolved.serviceName = service.name;
    } else if (overrides.newServiceName) {
      newServiceName = overrides.newServiceName.trim();
    } else if (hint) {
      const match = this.matchJobs(services, hint);
      if (match.kind === 'one') {
        resolved.serviceId = match.service.id;
        resolved.serviceName = match.service.name;
      } else if (match.kind === 'many') {
        doubts.push({
          field: 'serviceId',
          kind: 'MULTIPLE',
          options: this.jobOptions(match.services),
        });
      } else {
        newServiceName = hint;
      }
    } else {
      const only = this.onlyJob(services);
      if (only) {
        resolved.serviceId = only.id;
        resolved.serviceName = only.name;
      } else {
        doubts.push({
          field: 'serviceId',
          kind: 'MISSING',
          options: this.jobOptions(services),
        });
      }
    }

    const warnings: string[] = [];
    const woWarning = openWorkOrderWarning(wo);
    if (woWarning) warnings.push(woWarning);
    const chosenService = services.find((s) => s.id === resolved.serviceId);
    const chosenWarning = chosenService ? jobWarning(chosenService) : null;
    if (chosenWarning) warnings.push(chosenWarning);

    if (newServiceName) {
      resolved.newServiceName = newServiceName;
      const template = this.templateFor(
        await this.loadTemplates(tenantId),
        newServiceName,
      );
      if (template) resolved.serviceTemplateId = template.id;
    }

    resolved.name = hint ?? newServiceName ?? DEFAULT_LABOR_NAME;
    const minutes = overrides.minutes ?? input.minutes ?? null;
    if (minutes === null) doubts.push({ field: 'minutes', kind: 'MISSING' });
    else resolved.minutes = minutes;
    if (opts.mechanicId) resolved.mechanicId = opts.mechanicId;

    // Un PATCH vacío borra la nota dictada (queda `''`, para que no reaparezca al re-resolver).
    const note = (overrides.note ?? input.note)?.trim();
    if (note !== undefined && (note || overrides.note !== undefined))
      resolved.note = note.slice(0, LABOR_NOTE_MAX);

    // Tarifa: la elegida a mano, la de la plantilla del trabajo o la del taller.
    const templateId = resolved.serviceId
      ? services.find((s) => s.id === resolved.serviceId)?.serviceTemplateId
      : str(resolved.serviceTemplateId);
    const rate = await this.resolveLaborRate(tenantId, overrides, templateId);
    resolved.rateSnapshot = rate.rateSnapshot;
    resolved.rateSource = rate.rateSource;

    return {
      status: this.status(doubts),
      blockedReason: null,
      resolved,
      doubts,
      warnings,
    };
  }

  /**
   * Tarifa de una línea de MO. Prioridad: la tecleada (PATCH, `null` = sin tarifa a propósito),
   * la primera labor con tarifa de la plantilla del trabajo y la tarifa por defecto del taller.
   */
  private async resolveLaborRate(
    tenantId: string,
    overrides: AssistantResolvedPatch,
    templateId: string | null | undefined,
  ): Promise<{
    rateSnapshot: string | null;
    rateSource: 'TEMPLATE' | 'TENANT' | 'MANUAL' | null;
  }> {
    if (overrides.rateSnapshot !== undefined) {
      if (
        overrides.rateSnapshot !== null &&
        !RATE_PATTERN.test(overrides.rateSnapshot)
      )
        throw new BadRequestException(
          'La tarifa debe ser un importe de 0 a 9999,99 con dos decimales como mucho',
        );
      return {
        rateSnapshot:
          overrides.rateSnapshot === null
            ? null
            : rateString(overrides.rateSnapshot),
        rateSource: 'MANUAL',
      };
    }
    if (templateId) {
      const template = await this.prisma.serviceTemplate.findFirst({
        where: TenantPrisma.where(tenantId, { id: templateId }),
        select: {
          labors: {
            where: { tenantId },
            orderBy: { createdAt: 'asc' },
            select: { rateSnapshot: true },
          },
        },
      });
      for (const l of template?.labors ?? []) {
        const rateSnapshot = rateString(l.rateSnapshot);
        if (rateSnapshot !== null)
          return { rateSnapshot, rateSource: 'TEMPLATE' };
      }
    }
    const settings = await this.prisma.tenantSettings.findFirst({
      where: TenantPrisma.where(tenantId, {}),
      select: { defaultLaborRate: true },
    });
    const tenantRate = rateString(settings?.defaultLaborRate);
    return tenantRate !== null
      ? { rateSnapshot: tenantRate, rateSource: 'TENANT' }
      : { rateSnapshot: null, rateSource: null };
  }

  /** Materiales activos del taller que pueden encajar con la búsqueda (filtro en BD, puntuación en memoria). */
  private async searchMaterials(
    tenantId: string,
    query: string,
  ): Promise<MaterialCandidate[]> {
    const tokens = materialTokens(query).slice(0, 8);
    const words = [
      ...new Set([query.trim(), ...query.trim().split(/\s+/)].filter(Boolean)),
    ].slice(0, 9);
    const insensitive = 'insensitive' as const;
    const textMatch = (token: string) => ({
      OR: [
        { name: { contains: token, mode: insensitive } },
        { nameNormalized: { contains: token, mode: insensitive } },
        { brand: { contains: token, mode: insensitive } },
      ],
    });
    const codeMatches = words.flatMap((w) =>
      (['sku', 'ean', 'manufacturerRef'] as const).map((field) => ({
        [field]: { equals: w, mode: insensitive },
      })),
    );
    const select = {
      id: true,
      name: true,
      brand: true,
      unit: true,
      sku: true,
      ean: true,
      manufacturerRef: true,
      inventoryItem: { select: { id: true } },
    } as const;
    const find = (or: unknown[]) =>
      this.prisma.material.findMany({
        where: TenantPrisma.where(tenantId, { isActive: true, OR: or }),
        select,
        orderBy: { name: 'asc' },
        take: MAX_MATERIAL_CANDIDATES,
      }) as Promise<MaterialCandidate[]>;

    // Primero los que tienen todas las palabras (o el código exacto); si no hay, los que tienen alguna.
    const strict = await find([
      ...codeMatches,
      ...(tokens.length ? [{ AND: tokens.map(textMatch) }] : []),
    ]);
    if (strict.length > 0 || tokens.length === 0) return strict;
    return find(tokens.flatMap((t) => textMatch(t).OR));
  }

  /** `ADD_MATERIAL`: OT, material (línea de inventario, duda o placeholder), cantidad y unidad. */
  async resolveAddMaterial(
    tenantId: string,
    _actor: ActorContext,
    input: MaterialInput,
    opts: ResolveOpts = {},
  ): Promise<ResolutionOutcome> {
    const overrides = opts.overrides ?? {};
    const picked = await this.resolveWorkOrder(tenantId, input, {
      contextWorkOrderId: opts.contextWorkOrderId,
      overrideWorkOrderId: overrides.workOrderId,
    });
    if ('outcome' in picked) return picked.outcome;
    const { wo, partialMatch } = picked;
    const resolved: Record<string, unknown> = {
      workOrderId: wo.id,
      workOrderLabel: woLabel(wo),
      isPlaceholder: false,
    };
    if (partialMatch) resolved.partialMatch = true;
    const doubts: AssistantDoubt[] = [];
    const query = input.query?.trim() ?? '';

    // Trabajo al que va el material: el elegido, el de la pista, el único de la OT o una duda.
    const services = await this.loadJobCandidates(tenantId, wo.id);
    let service: JobCandidate | undefined;
    if (overrides.serviceId === NO_SERVICE_ID) {
      resolved.noService = true;
    } else if (overrides.serviceId) {
      service = services.find((s) => s.id === overrides.serviceId);
      if (!service)
        throw new BadRequestException(
          'El trabajo indicado no pertenece a esta OT',
        );
    } else {
      const hint = input.jobHint?.trim();
      const match = hint ? this.matchJobs(services, hint) : null;
      if (match?.kind === 'one') service = match.service;
      else if (match?.kind === 'many')
        doubts.push({
          field: 'serviceId',
          kind: 'MULTIPLE',
          options: [...this.jobOptions(match.services), NO_SERVICE_OPTION],
        });
      else if (this.onlyJob(services)) service = this.onlyJob(services);
      else if (services.length > 1)
        doubts.push({
          field: 'serviceId',
          kind: 'MISSING',
          options: [...this.jobOptions(services), NO_SERVICE_OPTION],
        });
    }
    const warnings: string[] = [];
    const woWarning = openWorkOrderWarning(wo);
    if (woWarning) warnings.push(woWarning);
    if (service) {
      resolved.serviceId = service.id;
      resolved.serviceName = service.name;
      const warning = jobWarning(service);
      if (warning) warnings.push(warning);
    }

    // Material.
    let materialUnit: string | null = null;
    const placeholder = (label: string) => {
      resolved.isPlaceholder = true;
      resolved.placeholderLabel = label.slice(0, 120);
    };
    if (overrides.inventoryItemId) {
      const item = await this.prisma.inventoryItem.findFirst({
        where: TenantPrisma.where(tenantId, { id: overrides.inventoryItemId }),
        select: {
          id: true,
          material: {
            select: {
              name: true,
              brand: true,
              unit: true,
              sku: true,
              ean: true,
              manufacturerRef: true,
              isActive: true,
            },
          },
        },
      });
      if (!item || !item.material?.isActive)
        throw new BadRequestException('El material indicado no existe');
      resolved.inventoryItemId = item.id;
      resolved.materialLabel = materialLabel({
        id: item.id,
        inventoryItem: { id: item.id },
        ...item.material,
      });
      materialUnit = item.material.unit ?? null;
    } else if (overrides.isPlaceholder) {
      const label = overrides.placeholderLabel?.trim() || query;
      if (!label)
        throw new BadRequestException(
          'Indica qué material es (placeholderLabel)',
        );
      placeholder(label);
    } else if (!query) {
      doubts.push({ field: 'inventoryItemId', kind: 'MISSING' });
    } else {
      const ranked = rankMaterials(
        query,
        await this.searchMaterials(tenantId, query),
      );
      const clear = pickClearMaterial(ranked);
      if (ranked.length === 0) {
        placeholder(query);
      } else if (clear) {
        materialUnit = clear.material.unit;
        if (clear.material.inventoryItem) {
          resolved.inventoryItemId = clear.material.inventoryItem.id;
          resolved.materialLabel = materialLabel(clear.material);
        } else {
          // Material sin línea de inventario: se apunta como placeholder con su nombre.
          placeholder(clear.material.name);
        }
      } else {
        const options = ranked
          .filter((r) => r.material.inventoryItem)
          .slice(0, MAX_MATERIAL_OPTIONS)
          .map((r) => ({
            id: r.material.inventoryItem!.id,
            label: materialLabel(r.material),
          }));
        if (options.length === 0) placeholder(query);
        else
          doubts.push({
            field: 'inventoryItemId',
            kind: 'MULTIPLE',
            options,
          });
      }
    }

    // Cantidad y unidad. Una línea de inventario va siempre en la unidad del catálogo: lo
    // dictado en otra unidad de la misma magnitud se convierte; si no se puede, se bloquea.
    const quantity = overrides.quantity ?? input.quantity ?? null;
    const hasQuantity = quantity !== null && quantity > 0;
    if (!hasQuantity) doubts.push({ field: 'quantity', kind: 'MISSING' });

    const dictated = canonicalUnit(input.unit);
    const catalog = canonicalUnit(materialUnit);
    const isInventory = typeof resolved.inventoryItemId === 'string';
    let finalQuantity = hasQuantity ? quantity : null;
    if (!isInventory) {
      if (overrides.unit) {
        resolved.unit = overrides.unit;
        resolved.unitConfirmed = true;
      } else {
        resolved.unit = dictated ?? catalog ?? materialUnit ?? null;
      }
    } else {
      resolved.unit = catalog ?? materialUnit ?? null;
      const edited = overrides.quantity !== undefined;
      if (dictated && dictated !== catalog && !edited) {
        const unitLabel = materialUnit?.trim() || 'sin unidad';
        const asked = `${hasQuantity ? `${spanishNumber(quantity)} ` : ''}${dictated}`;
        const blockedBy = (detail: string) =>
          blockedOutcome(
            `Este material se cuenta en ${unitLabel}: ${detail}. Díctalo en ${unitLabel}.`,
            resolved,
          );
        const probe: UnitConversion = catalog
          ? convertQuantity(hasQuantity ? quantity : 1, dictated, catalog)
          : { ok: false, quantity: null, reason: 'MAGNITUDE' };
        if (!probe.ok && probe.reason === 'MAGNITUDE')
          return blockedBy(`no se puede pasar ${asked}`);
        if (!probe.ok && probe.reason === 'RANGE')
          return blockedBy(
            `${asked} pasa de 9.999 ${unitLabel}, el máximo de una línea`,
          );
        if (!probe.ok)
          return blockedBy(
            `no se puede pasar ${asked} sin perder precisión (máximo 3 decimales)`,
          );
        if (hasQuantity) {
          finalQuantity = probe.quantity;
          resolved.spokenQuantity = formatQuantity(quantity);
          resolved.spokenUnit = dictated;
        }
      }
    }
    if (finalQuantity !== null)
      resolved.quantity = formatQuantity(finalQuantity);
    if (overrides.quantity !== undefined) resolved.quantityEdited = true;

    return {
      status: this.status(doubts),
      blockedReason: null,
      resolved,
      doubts,
      warnings,
    };
  }

  /**
   * Vehículos del taller que encajan con la matrícula dictada. Con matrícula completa se busca
   * en BD por sus tramos (la guardada puede llevar espacios o guiones, y no tiene por qué ser
   * española) y se confirma comparando normalizados los dos lados. La búsqueda parcial por
   * dígitos queda solo para cuando únicamente se dictan dígitos.
   */
  private async findVehicles(
    tenantId: string,
    hints: ClockStartHints,
  ): Promise<{ vehicles: VehicleCandidate[]; partial: boolean }> {
    const plate = hints.plateHint ?? null;
    const insensitive = 'insensitive' as const;
    let where: Prisma.VehicleWhereInput;
    if (plate) {
      const keys = plateSearchKeys(plate);
      if (keys.length === 0) return { vehicles: [], partial: false };
      where = {
        OR: keys.map((k) => ({
          plate: { contains: k, mode: insensitive },
        })),
      };
    } else {
      const digits = hints.digitsHint ?? null;
      if (!digits) return { vehicles: [], partial: true };
      where = { plate: { contains: digits, mode: insensitive } };
    }
    const rows = (await this.prisma.vehicle.findMany({
      where: TenantPrisma.where(tenantId, where),
      select: VEHICLE_SELECT,
      take: plate ? MAX_PLATE_CANDIDATES : MAX_VEHICLE_CANDIDATES,
    })) as VehicleCandidate[];
    return {
      vehicles: plate ? rows.filter((v) => platesEqual(v.plate, plate)) : rows,
      partial: !plate,
    };
  }

  /** OT abierta con esa matrícula temporal (la guardada puede llevar espacios o guiones). */
  private async openWorkOrderByPlateText(
    tenantId: string,
    plate: string,
  ): Promise<{ internalNumber: string } | undefined> {
    const keys = plateSearchKeys(plate);
    if (keys.length === 0) return undefined;
    const rows = (await this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, {
        ...OPEN_WORK_ORDER_WHERE,
        vehicleId: null,
        OR: keys.map((k) => ({
          vehiclePlateText: { contains: k, mode: 'insensitive' },
        })),
      }),
      select: { internalNumber: true, vehiclePlateText: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_PLATE_CANDIDATES,
    })) as { internalNumber: string; vehiclePlateText: string | null }[];
    return rows.find((w) => platesEqual(w.vehiclePlateText, plate));
  }

  /**
   * `CREATE_WORK_ORDER`: vehículo del taller o matrícula temporal, trabajos con minutos (pueden
   * faltar: el backend crea el «Servicio» de 0 minutos) y aviso si ya hay OT abierta.
   * Nunca bloquea por un vehículo sin dar de alta (D-139).
   */
  async resolveCreateWorkOrder(
    tenantId: string,
    _actor: ActorContext,
    input: CreateWorkOrderInput,
    opts: ResolveOpts = {},
  ): Promise<ResolutionOutcome> {
    const overrides = opts.overrides ?? {};
    const doubts: AssistantDoubt[] = [];
    const warnings: string[] = [];
    const resolved: Record<string, unknown> = {};

    let vehicle: VehicleCandidate | undefined;
    let partialMatch = false;
    /** Matrícula para una OT sin vehículo del taller. */
    let tempPlate: string | undefined;
    let searchHints: ClockStartHints | null = null;

    if (overrides.vehicleId) {
      vehicle = (await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: overrides.vehicleId }),
        select: VEHICLE_SELECT,
      })) as VehicleCandidate | undefined;
      if (!vehicle)
        throw new BadRequestException('El vehículo indicado no existe');
    } else if (overrides.vehiclePlateText !== undefined) {
      const typed = cleanPlateText(overrides.vehiclePlateText);
      if (!typed)
        throw new BadRequestException(
          'La matrícula debe tener de 2 a 20 caracteres, con al menos 2 letras o números',
        );
      searchHints = { plateHint: typed };
      tempPlate = typed;
    } else if (input.plateHint || input.digitsHint) {
      searchHints = input;
      if (input.plateHint) tempPlate = formatPlate(input.plateHint);
    } else {
      doubts.push({ field: 'vehicleId', kind: 'MISSING' });
    }

    if (searchHints) {
      const { vehicles, partial } = await this.findVehicles(
        tenantId,
        searchHints,
      );
      if (vehicles.length === 1) {
        vehicle = vehicles[0];
        partialMatch = partial;
        tempPlate = undefined;
      } else if (vehicles.length > 1) {
        tempPlate = undefined;
        doubts.push({
          field: 'vehicleId',
          kind: 'MULTIPLE',
          options: vehicles
            .slice(0, MAX_OPTIONS)
            .map((v) => ({ id: v.id, label: vehicleLabel(v) })),
        });
      } else if (!tempPlate) {
        // Solo dígitos y ninguna coincidencia: no hay matrícula que guardar.
        doubts.push({ field: 'vehicleId', kind: 'MISSING' });
      }
    }

    if (vehicle) {
      resolved.vehicleId = vehicle.id;
      resolved.vehicleLabel = vehicleLabel(vehicle);
      resolved.customerId = vehicle.customerId;
      if (partialMatch) resolved.partialMatch = true;
      const open = await this.prisma.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, {
          vehicleId: vehicle.id,
          ...OPEN_WORK_ORDER_WHERE,
        }),
        select: { internalNumber: true },
      });
      if (open)
        warnings.push(
          `La ${formatPlate(vehicle.plate)} ya tiene una OT abierta (OT ${open.internalNumber})`,
        );
    } else if (tempPlate) {
      resolved.vehiclePlateText = tempPlate;
      warnings.push(
        `La matrícula ${tempPlate} no está dada de alta: la OT se creará con matrícula temporal`,
      );
      const open = await this.openWorkOrderByPlateText(tenantId, tempPlate);
      if (open)
        warnings.push(
          `La ${tempPlate} ya tiene una OT abierta (OT ${open.internalNumber})`,
        );
    }
    if (!vehicle) {
      // Contacto temporal: solo sin vehículo (con vehículo, el cliente es el del vehículo).
      const name = overrides.customerContactName?.trim();
      const phone = overrides.customerContactPhone?.trim();
      if (name) resolved.customerContactName = name.slice(0, CONTACT_NAME_MAX);
      if (phone)
        resolved.customerContactPhone = phone.slice(0, CONTACT_PHONE_MAX);
    }

    // Trabajos: los minutos son los dictados, o los de la plantilla que encaje; si no, duda.
    // Sin trabajos se permite: el backend crea el «Servicio» de 0 minutos.
    const jobs = overrides.jobs
      ? overrides.jobs.map((j) => ({
          name: j.name,
          minutes: j.estimatedMinutes,
        }))
      : (input.jobs ?? []);
    const templates = jobs.length ? await this.loadTemplates(tenantId) : [];
    const services = jobs.map((job, index) => {
      const template = this.templateFor(templates, job.name);
      const fromTemplate =
        template && template.minutes > 0 ? template.minutes : null;
      const estimatedMinutes = job.minutes ?? fromTemplate;
      if (estimatedMinutes === null)
        doubts.push({
          field: `jobs[${index}].estimatedMinutes`,
          kind: 'MISSING',
        });
      return {
        name: job.name,
        estimatedMinutes,
        ...(template ? { serviceTemplateId: template.id } : {}),
      };
    });
    resolved.services = services;
    if (overrides.jobs) resolved.jobsEdited = true;
    if (input.note) resolved.notes = input.note;

    return {
      status: this.status(doubts),
      blockedReason: null,
      resolved,
      doubts,
      warnings,
    };
  }

  /**
   * Vuelve a resolver una acción tras un PATCH. Cada id del cliente se verifica contra el tenant,
   * la OT y el trabajo; un id que no cuadre da 400 y no se guarda nada.
   */
  async applyCorrection(
    tenantId: string,
    actor: ActorContext,
    contextWorkOrderId: string | null,
    action: AssistantActionV1,
    patch: AssistantResolvedPatch,
  ): Promise<ResolutionOutcome> {
    const provided = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (action.type === 'CLOCK_START') {
      assertPatchFields(patch, [
        'workOrderId',
        'workOrderServiceId',
        'workOrderServiceLaborId',
        'notes',
      ]);
      const prev = action.resolved;
      const prevWo = str(prev.workOrderId);
      const prevService = str(prev.workOrderServiceId);
      const woChanged = !!patch.workOrderId && patch.workOrderId !== prevWo;
      const serviceChanged =
        !!patch.workOrderServiceId && patch.workOrderServiceId !== prevService;
      const overrides: AssistantResolvedPatch = {
        workOrderId: patch.workOrderId ?? prevWo,
        workOrderServiceId:
          patch.workOrderServiceId ?? (woChanged ? undefined : prevService),
        workOrderServiceLaborId:
          patch.workOrderServiceLaborId ??
          (woChanged || serviceChanged
            ? undefined
            : str(prev.workOrderServiceLaborId)),
        notes: patch.notes ?? text(prev.notes),
      };
      return this.resolveClockStart(
        tenantId,
        actor,
        action.input as ClockStartHints & { notes?: string | null },
        { contextWorkOrderId, overrides },
      );
    }
    if (action.type === 'CLOCK_STOP') {
      if (provided.some(([k]) => k !== 'timeEntryId'))
        throw new BadRequestException(
          'Ese campo no se puede corregir en esta acción',
        );
      return this.resolveClockStop(
        tenantId,
        actor,
        action.input as { plateHint?: string | null },
        patch.timeEntryId,
      );
    }
    if (action.type === 'ADD_LABOR')
      return this.correctAddLabor(
        tenantId,
        actor,
        contextWorkOrderId,
        action,
        patch,
      );
    if (action.type === 'ADD_MATERIAL')
      return this.correctAddMaterial(
        tenantId,
        actor,
        contextWorkOrderId,
        action,
        patch,
      );
    return this.correctCreateWorkOrder(tenantId, actor, action, patch);
  }

  private async correctAddLabor(
    tenantId: string,
    actor: ActorContext,
    contextWorkOrderId: string | null,
    action: AssistantActionV1,
    patch: AssistantResolvedPatch,
  ) {
    assertPatchFields(patch, [
      'workOrderId',
      'serviceId',
      'newServiceName',
      'minutes',
      'rateSnapshot',
      'note',
    ]);
    const prev = action.resolved;
    const prevWo = str(prev.workOrderId);
    const woChanged = !!patch.workOrderId && patch.workOrderId !== prevWo;
    const overrides: AssistantResolvedPatch = {
      workOrderId: patch.workOrderId ?? prevWo,
      serviceId:
        patch.serviceId ??
        (patch.newServiceName || woChanged ? undefined : str(prev.serviceId)),
      newServiceName: patch.serviceId
        ? undefined
        : (patch.newServiceName ??
          (woChanged ? undefined : str(prev.newServiceName))),
      minutes: patch.minutes ?? num(prev.minutes),
      note: patch.note ?? text(prev.note),
      // Una tarifa elegida a mano se conserva; la automática se recalcula con el trabajo.
      rateSnapshot:
        patch.rateSnapshot !== undefined
          ? patch.rateSnapshot
          : prev.rateSource === 'MANUAL'
            ? (str(prev.rateSnapshot) ?? null)
            : undefined,
    };
    return this.resolveAddLabor(tenantId, actor, action.input as LaborInput, {
      contextWorkOrderId,
      overrides,
      mechanicId: str(prev.mechanicId),
    });
  }

  private async correctAddMaterial(
    tenantId: string,
    actor: ActorContext,
    contextWorkOrderId: string | null,
    action: AssistantActionV1,
    patch: AssistantResolvedPatch,
  ) {
    assertPatchFields(patch, [
      'workOrderId',
      'serviceId',
      'inventoryItemId',
      'isPlaceholder',
      'placeholderLabel',
      'quantity',
      'unit',
    ]);
    const prev = action.resolved;
    const prevWo = str(prev.workOrderId);
    const woChanged = !!patch.workOrderId && patch.workOrderId !== prevWo;
    const placeholder =
      patch.isPlaceholder ??
      (patch.inventoryItemId ? false : prev.isPlaceholder === true);
    // La unidad solo se corrige en un placeholder: una línea de inventario va en la del catálogo.
    if (patch.unit !== undefined && !placeholder)
      throw new BadRequestException(
        'La unidad la fija el material: dicta la cantidad en su unidad',
      );
    const keptService =
      prev.noService === true ? NO_SERVICE_ID : str(prev.serviceId);
    const overrides: AssistantResolvedPatch = {
      workOrderId: patch.workOrderId ?? prevWo,
      serviceId: patch.serviceId ?? (woChanged ? undefined : keptService),
      inventoryItemId: placeholder
        ? undefined
        : (patch.inventoryItemId ?? str(prev.inventoryItemId)),
      isPlaceholder: placeholder || undefined,
      placeholderLabel: placeholder
        ? (patch.placeholderLabel ?? str(prev.placeholderLabel))
        : undefined,
      // Solo se conserva la cantidad tecleada: la dictada se recalcula (y reconvierte) del input.
      quantity:
        patch.quantity ??
        (prev.quantityEdited === true ? num(prev.quantity) : undefined),
      unit: placeholder
        ? (patch.unit ??
          (prev.unitConfirmed === true ? str(prev.unit) : undefined))
        : undefined,
    };
    return this.resolveAddMaterial(
      tenantId,
      actor,
      action.input as MaterialInput,
      { contextWorkOrderId, overrides },
    );
  }

  private async correctCreateWorkOrder(
    tenantId: string,
    actor: ActorContext,
    action: AssistantActionV1,
    patch: AssistantResolvedPatch,
  ) {
    assertPatchFields(patch, [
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
    const prev = action.resolved;
    // Lo editado a mano se conserva, aunque quede vacío: sin trabajos es válido.
    const edited =
      prev.jobsEdited === true && Array.isArray(prev.services)
        ? (prev.services as Record<string, unknown>[]).flatMap((j) =>
            typeof j.name === 'string' && typeof j.estimatedMinutes === 'number'
              ? [{ name: j.name, estimatedMinutes: j.estimatedMinutes }]
              : [],
          )
        : undefined;
    // Elegir vehículo quita la matrícula temporal y teclear una matrícula quita el vehículo.
    const overrides: AssistantResolvedPatch = {
      vehicleId:
        patch.vehiclePlateText !== undefined
          ? undefined
          : (patch.vehicleId ?? str(prev.vehicleId)),
      vehiclePlateText:
        patch.vehicleId !== undefined
          ? undefined
          : (patch.vehiclePlateText ?? str(prev.vehiclePlateText)),
      customerContactName:
        patch.customerContactName ?? text(prev.customerContactName),
      customerContactPhone:
        patch.customerContactPhone ?? text(prev.customerContactPhone),
      jobs: patch.jobs ?? edited,
    };
    return this.resolveCreateWorkOrder(
      tenantId,
      actor,
      action.input as CreateWorkOrderInput,
      { overrides },
    );
  }

  private toOptions(wos: OpenWorkOrder[]) {
    return wos
      .slice(0, MAX_OPTIONS)
      .map((w) => ({ id: w.id, label: woLabel(w) }));
  }

  private workOrderDoubt(candidates: OpenWorkOrder[]): ResolutionOutcome {
    return {
      status: 'NEEDS_INPUT',
      blockedReason: null,
      resolved: {},
      doubts: [
        {
          field: 'workOrderId',
          kind: 'MULTIPLE',
          options: this.toOptions(candidates),
        },
      ],
      warnings: [],
    };
  }

  private async loadServiceCandidates(
    tenantId: string,
    workOrderId: string,
  ): Promise<ServiceCandidate[]> {
    return this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        status: {
          in: [
            WorkOrderServiceStatus.DRAFT,
            WorkOrderServiceStatus.IN_PROGRESS,
          ],
        },
      }),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        labors: {
          where: {
            tenantId,
            status: {
              in: [
                WorkOrderServiceLaborStatus.PENDING,
                WorkOrderServiceLaborStatus.IN_PROGRESS,
              ],
            },
          },
          orderBy: { position: 'asc' },
          select: { id: true, name: true, status: true, mechanicId: true },
        },
      },
    });
  }

  /** Elige trabajo y labor según el spec (y las reglas de `startOwn` para el mecánico). */
  private chooseJob(
    actor: ActorContext,
    services: ServiceCandidate[],
    jobHint: string | null,
    overrides: AssistantResolvedPatch,
  ): {
    service?: ServiceCandidate;
    labor?: ServiceCandidate['labors'][number];
    doubts: AssistantDoubt[];
    error?: string;
  } {
    const isMechanic = actor.role === Role.MECHANIC;
    // Un MECHANIC solo ficha en labores asignadas a él (`startOwn` rechaza las demás);
    // ADMIN y SUPERADMIN ven todas las del trabajo.
    const mineOf = (s: ServiceCandidate) =>
      isMechanic
        ? s.labors.filter((l) => l.mechanicId === actor.userId)
        : s.labors;

    // Elección explícita (PATCH): se valida contra los candidatos de la OT.
    if (overrides.workOrderServiceLaborId) {
      const service = services.find((s) =>
        s.labors.some((l) => l.id === overrides.workOrderServiceLaborId),
      );
      const labor = service?.labors.find(
        (l) => l.id === overrides.workOrderServiceLaborId,
      );
      if (!service || !labor)
        throw new BadRequestException(
          'La labor indicada no pertenece a esta OT',
        );
      if (
        overrides.workOrderServiceId &&
        overrides.workOrderServiceId !== service.id
      ) {
        throw new BadRequestException(
          'La labor indicada no pertenece al trabajo elegido',
        );
      }
      if (isMechanic && labor.mechanicId !== actor.userId) {
        throw new BadRequestException(
          'Solo puedes fichar en una labor asignada a ti',
        );
      }
      return { service, labor, doubts: [] };
    }
    if (overrides.workOrderServiceId) {
      const service = services.find(
        (s) => s.id === overrides.workOrderServiceId,
      );
      if (!service)
        throw new BadRequestException(
          'El trabajo indicado no pertenece a esta OT',
        );
      return this.withLaborOf(service, mineOf(service));
    }

    if (services.length === 0)
      return {
        doubts: [],
        error: 'La OT no tiene trabajos pendientes para fichar',
      };

    let candidates = services;
    if (jobHint) {
      const wanted = jobTokens(jobHint);
      const scored = services
        .map((service) => ({
          service,
          score: jobSimilarity(wanted, jobTokens(service.name)),
        }))
        .filter((s) => s.score >= JOB_MATCH_THRESHOLD)
        .sort((a, b) => b.score - a.score);
      if (scored.length) {
        candidates =
          scored.length === 1 || scored[0].score > scored[1].score
            ? [scored[0].service]
            : scored.map((s) => s.service);
      }
    }

    const mine = candidates.flatMap((s) =>
      mineOf(s).map((labor) => ({ service: s, labor })),
    );
    if (mine.length === 1)
      return { service: mine[0].service, labor: mine[0].labor, doubts: [] };
    if (candidates.length === 1)
      return this.withLaborOf(candidates[0], mineOf(candidates[0]));
    return {
      doubts: [
        {
          field: 'workOrderServiceId',
          kind: 'MULTIPLE',
          options: candidates
            .slice(0, MAX_OPTIONS)
            .map((s) => ({ id: s.id, label: s.name })),
        },
      ],
    };
  }

  private withLaborOf(
    service: ServiceCandidate,
    mine: ServiceCandidate['labors'],
  ) {
    if (mine.length === 1)
      return { service, labor: mine[0], doubts: [] as AssistantDoubt[] };
    if (mine.length > 1) {
      return {
        service,
        doubts: [
          {
            field: 'workOrderServiceLaborId',
            kind: 'MULTIPLE' as const,
            options: mine
              .slice(0, MAX_OPTIONS)
              .map((l) => ({ id: l.id, label: l.name })),
          },
        ],
      };
    }
    return { service, doubts: [] as AssistantDoubt[] };
  }
}
