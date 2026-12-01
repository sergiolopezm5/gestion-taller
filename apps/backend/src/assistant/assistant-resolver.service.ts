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
import { jobSimilarity, jobTokens } from '../estimations/lib/job-text';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  AssistantActionV1,
  AssistantDoubt,
  AssistantResolvedPatch,
} from './lib/assistant.types';
import {
  formatPlate,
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

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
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
    const wos = await this.loadOpenWorkOrders(tenantId);
    const blocked = (
      reason: string,
      resolved: Record<string, unknown> = {},
    ): ResolutionOutcome => ({
      status: 'BLOCKED',
      blockedReason: reason,
      resolved,
      doubts: [],
      warnings: [],
    });

    // 1. Qué OT
    let wo: OpenWorkOrder | undefined;
    let partialMatch = false;
    if (overrides.workOrderId) {
      wo = wos.find((w) => w.id === overrides.workOrderId);
      if (!wo)
        throw new BadRequestException(
          'La OT indicada no existe o ya no está abierta',
        );
    } else {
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

      if (ctx) {
        if (!matches || matches.some((w) => w.id === ctx.id)) {
          wo = ctx;
        } else if (matches.length === 0) {
          return blocked(
            plate
              ? `La ${formatPlate(plate)} no tiene OT abierta`
              : `Ninguna OT abierta tiene una matrícula con ${digits}`,
          );
        } else {
          return this.workOrderDoubt([ctx, ...matches]);
        }
      } else if (!matches) {
        return {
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
        };
      } else if (matches.length === 0) {
        return blocked(
          plate
            ? `La ${formatPlate(plate)} no tiene OT abierta`
            : `Ninguna OT abierta tiene una matrícula con ${digits}`,
        );
      } else if (matches.length > 1) {
        return this.workOrderDoubt(matches);
      } else {
        wo = matches[0];
        partialMatch = !plate;
      }
    }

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
    throw new BadRequestException('Esta acción no se puede corregir todavía');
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
