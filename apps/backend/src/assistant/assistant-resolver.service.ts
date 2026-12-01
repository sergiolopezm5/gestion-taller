import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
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
import {
  formatPlate,
  normalizePlate,
  plateContainsDigits,
  platesEqual,
} from './lib/spoken-plate';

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

interface OpenWorkOrder {
  id: string;
  internalNumber: string;
  title: string | null;
  status: WorkOrderStatus;
  createdAt: Date;
  vehiclePlateText: string | null;
  vehicle: { plate: string } | null;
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

const OPEN_WO_SELECT = {
  id: true,
  internalNumber: true,
  title: true,
  status: true,
  createdAt: true,
  vehiclePlateText: true,
  vehicle: { select: { plate: true } },
} as const;

/** Tope de OT abiertas que se cargan para comparar matrículas en memoria. */
const MAX_OPEN_WORK_ORDERS = 1000;
const MAX_OPTIONS = 10;
const JOB_MATCH_THRESHOLD = 0.3;
const MAX_MATERIAL_CANDIDATES = 200;
const MAX_MATERIAL_OPTIONS = 5;
const MAX_TEMPLATES = 500;
const MAX_VEHICLE_CANDIDATES = 50;
const DEFAULT_LABOR_NAME = 'Mano de obra';

function woPlate(wo: OpenWorkOrder): string | null {
  return wo.vehicle?.plate ?? wo.vehiclePlateText ?? null;
}

function formatDate(date: Date): string {
  const d = String(date.getUTCDate()).padStart(2, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${date.getUTCFullYear()}`;
}

function woLabel(wo: OpenWorkOrder): string {
  const plate = woPlate(wo);
  const subject =
    wo.title?.trim() || (plate ? formatPlate(plate) : 'Sin matrícula');
  return `OT ${wo.internalNumber} · ${subject} · ${formatDate(wo.createdAt)}`;
}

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
      where: TenantPrisma.where(tenantId, {
        status: {
          notIn: [WorkOrderStatus.DELIVERED, WorkOrderStatus.CANCELLED],
        },
        invoicedAt: null,
      }),
      select: OPEN_WO_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_OPEN_WORK_ORDERS,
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
    const wos = await this.loadOpenWorkOrders(tenantId);
    const blocked = (reason: string) => ({
      outcome: blockedOutcome(reason),
    });

    if (opts.overrideWorkOrderId) {
      const wo = wos.find((w) => w.id === opts.overrideWorkOrderId);
      if (!wo)
        throw new BadRequestException(
          'La OT indicada no existe o ya no está abierta',
        );
      return { wo, partialMatch: false };
    }

    const plate = hints.plateHint ?? null;
    const digits = plate ? null : (hints.digitsHint ?? null);
    const ctx = opts.contextWorkOrderId
      ? wos.find((w) => w.id === opts.contextWorkOrderId)
      : undefined;
    if (opts.contextWorkOrderId && !ctx)
      return blocked('La OT fijada ya no está abierta');

    const matches = plate
      ? wos.filter((w) => matchesPlate(w, plate))
      : digits
        ? wos.filter((w) => matchesDigits(w, digits))
        : null;
    const noMatchReason = plate
      ? `La ${formatPlate(plate)} no tiene OT abierta`
      : `Ninguna OT abierta tiene una matrícula con ${digits}`;

    if (ctx) {
      if (!matches || matches.some((w) => w.id === ctx.id))
        return { wo: ctx, partialMatch: false };
      if (matches.length === 0) return blocked(noMatchReason);
      return { outcome: this.workOrderDoubt([ctx, ...matches]) };
    }
    if (!matches) {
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
    if (matches.length === 0) return blocked(noMatchReason);
    if (matches.length > 1) return { outcome: this.workOrderDoubt(matches) };
    return { wo: matches[0], partialMatch: !plate };
  }

  async resolveClockStart(
    tenantId: string,
    actor: ActorContext,
    hints: ClockStartHints,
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

  private async loadJobCandidates(
    tenantId: string,
    workOrderId: string,
  ): Promise<JobCandidate[]> {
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
      select: { id: true, name: true },
    });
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
          'El trabajo indicado no pertenece a esta OT o ya está cerrado',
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
    } else if (services.length === 1) {
      resolved.serviceId = services[0].id;
      resolved.serviceName = services[0].name;
    } else {
      doubts.push({
        field: 'serviceId',
        kind: 'MISSING',
        options: this.jobOptions(services),
      });
    }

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

    return {
      status: this.status(doubts),
      blockedReason: null,
      resolved,
      doubts,
      warnings: [],
    };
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

    // Trabajo al que va el material: solo si encaja claro; si no, sin trabajo.
    const services = await this.loadJobCandidates(tenantId, wo.id);
    let service: JobCandidate | undefined;
    if (overrides.serviceId) {
      service = services.find((s) => s.id === overrides.serviceId);
      if (!service)
        throw new BadRequestException(
          'El trabajo indicado no pertenece a esta OT o ya está cerrado',
        );
    } else if (input.jobHint?.trim()) {
      const match = this.matchJobs(services, input.jobHint);
      if (match.kind === 'one') service = match.service;
    }
    if (service) {
      resolved.serviceId = service.id;
      resolved.serviceName = service.name;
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

    // Cantidad y unidad.
    const quantity = overrides.quantity ?? input.quantity ?? null;
    if (quantity === null || !(quantity > 0))
      doubts.push({ field: 'quantity', kind: 'MISSING' });
    else resolved.quantity = formatQuantity(quantity);

    const dictated = canonicalUnit(overrides.unit ?? input.unit);
    const catalog = canonicalUnit(materialUnit);
    if (overrides.unit) {
      resolved.unit = overrides.unit;
      resolved.unitConfirmed = true;
    } else if (dictated && catalog && dictated !== catalog) {
      resolved.unit = dictated;
      doubts.push({
        field: 'unit',
        kind: 'MULTIPLE',
        options: [
          { id: catalog, label: `${catalog} (unidad del material)` },
          { id: dictated, label: `${dictated} (la que dijiste)` },
        ],
      });
    } else {
      resolved.unit = dictated ?? catalog ?? materialUnit ?? null;
    }

    return {
      status: this.status(doubts),
      blockedReason: null,
      resolved,
      doubts,
      warnings: [],
    };
  }

  private async findVehicles(
    tenantId: string,
    hints: ClockStartHints,
  ): Promise<{ vehicles: VehicleCandidate[]; partial: boolean }> {
    const plate = hints.plateHint ?? null;
    const digits = plate
      ? (/\d{4}/.exec(normalizePlate(plate))?.[0] ?? null)
      : (hints.digitsHint ?? null);
    if (!digits) return { vehicles: [], partial: !plate };
    const rows = (await this.prisma.vehicle.findMany({
      where: TenantPrisma.where(tenantId, {
        plate: { contains: digits, mode: 'insensitive' },
      }),
      select: {
        id: true,
        plate: true,
        brand: true,
        model: true,
        customerId: true,
      },
      take: MAX_VEHICLE_CANDIDATES,
    })) as VehicleCandidate[];
    // Se compara normalizando los dos lados.
    return {
      vehicles: plate ? rows.filter((v) => platesEqual(v.plate, plate)) : rows,
      partial: !plate,
    };
  }

  /** `CREATE_WORK_ORDER`: vehículo del taller (sin él, bloqueada), trabajos con minutos y aviso si ya hay OT abierta. */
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
    if (overrides.vehicleId) {
      vehicle = (await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: overrides.vehicleId }),
        select: {
          id: true,
          plate: true,
          brand: true,
          model: true,
          customerId: true,
        },
      })) as VehicleCandidate | undefined;
      if (!vehicle)
        throw new BadRequestException('El vehículo indicado no existe');
    } else if (!input.plateHint && !input.digitsHint) {
      doubts.push({ field: 'vehicleId', kind: 'MISSING' });
    } else {
      const { vehicles, partial } = await this.findVehicles(tenantId, input);
      if (vehicles.length === 0)
        return blockedOutcome('Da de alta el vehículo primero');
      if (vehicles.length === 1) {
        vehicle = vehicles[0];
        partialMatch = partial;
      } else {
        doubts.push({
          field: 'vehicleId',
          kind: 'MULTIPLE',
          options: vehicles
            .slice(0, MAX_OPTIONS)
            .map((v) => ({ id: v.id, label: vehicleLabel(v) })),
        });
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
          status: {
            notIn: [WorkOrderStatus.DELIVERED, WorkOrderStatus.CANCELLED],
          },
          invoicedAt: null,
        }),
        select: { internalNumber: true },
      });
      if (open)
        warnings.push(
          `La ${formatPlate(vehicle.plate)} ya tiene una OT abierta (OT ${open.internalNumber})`,
        );
    }

    // Trabajos: los minutos son los dictados, o los de la plantilla que encaje; si no, duda.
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
    if (services.length === 0) doubts.push({ field: 'jobs', kind: 'MISSING' });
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
      if (patch.timeEntryId !== undefined)
        throw new BadRequestException(
          'Ese campo no se puede corregir en esta acción',
        );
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
      };
      return this.resolveClockStart(
        tenantId,
        actor,
        action.input as ClockStartHints,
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
    const overrides: AssistantResolvedPatch = {
      workOrderId: patch.workOrderId ?? prevWo,
      serviceId:
        patch.serviceId ?? (woChanged ? undefined : str(prev.serviceId)),
      inventoryItemId: placeholder
        ? undefined
        : (patch.inventoryItemId ?? str(prev.inventoryItemId)),
      isPlaceholder: placeholder || undefined,
      placeholderLabel: placeholder
        ? (patch.placeholderLabel ?? str(prev.placeholderLabel))
        : undefined,
      quantity: patch.quantity ?? num(prev.quantity),
      unit:
        patch.unit ??
        (prev.unitConfirmed === true ? str(prev.unit) : undefined),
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
    assertPatchFields(patch, ['vehicleId', 'jobs']);
    const edited =
      action.resolved.jobsEdited === true &&
      Array.isArray(action.resolved.services)
        ? (action.resolved.services as Record<string, unknown>[]).flatMap(
            (j) =>
              typeof j.name === 'string' &&
              typeof j.estimatedMinutes === 'number'
                ? [{ name: j.name, estimatedMinutes: j.estimatedMinutes }]
                : [],
          )
        : undefined;
    const overrides: AssistantResolvedPatch = {
      vehicleId: patch.vehicleId ?? str(action.resolved.vehicleId),
      jobs: patch.jobs ?? (edited?.length ? edited : undefined),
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
    const mineOf = (s: ServiceCandidate) =>
      s.labors.filter((l) => l.mechanicId === actor.userId);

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
