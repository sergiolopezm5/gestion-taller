import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  PurchaseRequestStatus,
  WorkOrderServiceLaborStatus,
  WorkOrderStatus,
  WorkOrderStatusChangeSource,
  WorkSlotStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import {
  CLOSED_WORK_ORDER_STATUSES,
  FINISHED_WORK_ORDER_STATUSES,
  WORK_ORDER_PRIORITY_RANK,
  WORK_ORDER_STATUS_ORDER,
} from '../lib/work-order-status';
import { canHaveStatusAlert, computeStatusAlert } from '../lib/status-alert';
import { WorkOrderStatusService } from '../work-order-status.service';
import { ListWorkflowBoardQueryDto } from './dto/list-workflow-board-query.dto';
import { MoveWorkOrderWorkflowDto } from './dto/move-work-order-workflow.dto';
import {
  ReorderWorkOrderColumnsDto,
  UpdateWorkOrderColumnDto,
} from './dto/update-work-order-column.dto';

/** Días que una OT entregada o cancelada sigue visible en el tablero. */
export const DEFAULT_HIDE_CLOSED_AFTER_DAYS = 3;

const OPEN_PURCHASE_LINE_STATUSES: PurchaseRequestStatus[] = [
  PurchaseRequestStatus.DRAFT,
  PurchaseRequestStatus.REQUESTED,
  PurchaseRequestStatus.PARTIALLY_ORDERED,
  PurchaseRequestStatus.ORDERED,
  PurchaseRequestStatus.PARTIALLY_RECEIVED,
];

const BOARD_INCLUDE = {
  customer: { select: { id: true, name: true, phone: true } },
  vehicle: {
    select: { id: true, plate: true, brand: true, model: true, vin: true },
  },
  consent: { select: { id: true } },
  workOrderServiceLabors: {
    select: {
      id: true,
      status: true,
      mechanic: { select: { id: true, displayName: true, email: true } },
    },
  },
  timeEntries: {
    where: { finishedAt: null },
    select: {
      id: true,
      startedAt: true,
      user: { select: { id: true, displayName: true, email: true } },
    },
  },
  workSlots: {
    where: {
      status: { in: [WorkSlotStatus.PLANNED, WorkSlotStatus.IN_PROGRESS] },
      // Con hora o de solo día (las sin fecha no son "próxima visita").
      OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
    },
    orderBy: [
      { startAt: { sort: 'asc' as const, nulls: 'last' as const } },
      { scheduledDate: 'asc' as const },
    ],
    // Se leen unas pocas y se elige la más próxima (las de solo día no tienen hora para ordenar en SQL).
    take: 10,
    select: {
      id: true,
      label: true,
      startAt: true,
      endAt: true,
      scheduledDate: true,
      mechanic: { select: { displayName: true, email: true } },
    },
  },
  stagingAssignments: {
    where: { releasedAt: null },
    take: 1,
    select: {
      kitStatus: true,
      needsReview: true,
      stagingSlot: { select: { id: true, code: true } },
    },
  },
  _count: {
    select: {
      purchaseRequestLines: {
        where: { status: { in: OPEN_PURCHASE_LINE_STATUSES } },
      },
    },
  },
} satisfies Prisma.WorkOrderInclude;

type BoardWorkOrder = Prisma.WorkOrderGetPayload<{
  include: typeof BOARD_INCLUDE;
}>;

export type WorkflowCard = ReturnType<WorkOrderWorkflowService['toCard']>;

function userLabel(user: { displayName: string | null; email: string }) {
  return user.displayName?.trim() || user.email;
}

@Injectable()
export class WorkOrderWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly statusService: WorkOrderStatusService,
  ) {}

  async listColumns(tenantId: string) {
    await this.statusService.ensureStatusColumns(tenantId);

    const columns = await this.prisma.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId),
      orderBy: { position: 'asc' },
    });
    const counts = await this.prisma.workOrder.groupBy({
      by: ['status'],
      where: TenantPrisma.where(tenantId, { invoicedAt: null }),
      _count: { _all: true },
    });
    const countByStatus = new Map(
      counts.map((row) => [row.status, row._count._all]),
    );

    return columns.map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
      isArchived: column.isArchived,
      mappedStatus: column.mappedStatus,
      alertAfterMinutes: column.alertAfterMinutes,
      count: countByStatus.get(column.mappedStatus) ?? 0,
    }));
  }

  async updateColumn(
    tenantId: string,
    id: string,
    dto: UpdateWorkOrderColumnDto,
  ) {
    const current = await this.prisma.workOrderColumn.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, mappedStatus: true },
    });
    if (!current) throw new NotFoundException('Columna no encontrada');

    const data: Prisma.WorkOrderColumnUpdateInput = {};
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('El nombre es obligatorio');
      data.name = name;
    }
    if (dto.isArchived !== undefined) data.isArchived = dto.isArchived;
    if (dto.alertAfterMinutes !== undefined) {
      if (
        dto.alertAfterMinutes !== null &&
        !canHaveStatusAlert(current.mappedStatus)
      ) {
        throw new BadRequestException(
          'Los estados finales no admiten aviso por tiempo',
        );
      }
      data.alertAfterMinutes = dto.alertAfterMinutes;
    }

    return this.prisma.workOrderColumn.update({ where: { id }, data });
  }

  async reorderColumns(tenantId: string, dto: ReorderWorkOrderColumnsDto) {
    await this.statusService.ensureStatusColumns(tenantId);
    const columns = await this.prisma.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId),
      select: { id: true },
    });
    const known = new Set(columns.map((c) => c.id));
    const unique = new Set(dto.columnIds);
    if (
      unique.size !== dto.columnIds.length ||
      dto.columnIds.length !== known.size ||
      dto.columnIds.some((id) => !known.has(id))
    ) {
      throw new BadRequestException(
        'El orden debe incluir todas las columnas una sola vez',
      );
    }
    await this.prisma.$transaction(
      dto.columnIds.map((id, position) =>
        this.prisma.workOrderColumn.updateMany({
          where: TenantPrisma.where(tenantId, { id }),
          data: { position },
        }),
      ),
    );
    return this.listColumns(tenantId);
  }

  async getBoard(tenantId: string, query: ListWorkflowBoardQueryDto) {
    const statusColumns =
      await this.statusService.ensureStatusColumns(tenantId);
    const columns = await this.prisma.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId),
      orderBy: { position: 'asc' },
      select: {
        id: true,
        name: true,
        position: true,
        isArchived: true,
        mappedStatus: true,
        alertAfterMinutes: true,
      },
    });
    const limitsByStatus = new Map<WorkOrderStatus, number | null>(
      columns.map((c) => [c.mappedStatus, c.alertAfterMinutes]),
    );

    const now = new Date();
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { boardHideClosedAfterDays: true },
    });
    const hideAfterDays =
      settings?.boardHideClosedAfterDays ?? DEFAULT_HIDE_CLOSED_AFTER_DAYS;
    const closedSince = new Date(
      now.getTime() - hideAfterDays * 24 * 60 * 60 * 1000,
    );
    const and: Prisma.WorkOrderWhereInput[] = [
      // Las OTs facturadas salen del workflow (siguen visibles en Documentos).
      { invoicedAt: null },
      // Entregadas y canceladas solo se ven unos días.
      {
        OR: [
          { status: { notIn: CLOSED_WORK_ORDER_STATUSES } },
          { statusChangedAt: { gte: closedSince } },
        ],
      },
    ];

    const search = query.search?.trim();
    if (search) {
      and.push({
        OR: [
          { internalNumber: { contains: search, mode: 'insensitive' } },
          { notes: { contains: search, mode: 'insensitive' } },
          { customerContactName: { contains: search, mode: 'insensitive' } },
          { customerContactPhone: { contains: search, mode: 'insensitive' } },
          { vehiclePlateText: { contains: search, mode: 'insensitive' } },
          { vehicleBrandText: { contains: search, mode: 'insensitive' } },
          { vehicleModelText: { contains: search, mode: 'insensitive' } },
          {
            customer: {
              is: { name: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            customer: {
              is: { phone: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            vehicle: {
              is: { plate: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            vehicle: {
              is: { brand: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            vehicle: {
              is: { model: { contains: search, mode: 'insensitive' } },
            },
          },
          { tags: { hasSome: [search] } },
        ],
      });
    }
    if (query.priority?.length) {
      and.push({ priority: { in: query.priority } });
    }
    if (query.tag) {
      and.push({ tags: { has: query.tag } });
    }
    if (query.mechanicId) {
      and.push({
        OR: [
          {
            workOrderServiceLabors: { some: { mechanicId: query.mechanicId } },
          },
          {
            workSlots: {
              some: {
                mechanicId: query.mechanicId,
                status: {
                  in: [WorkSlotStatus.PLANNED, WorkSlotStatus.IN_PROGRESS],
                },
              },
            },
          },
        ],
      });
    }
    if (query.onSite === 'true') {
      and.push({
        checkedInAt: { not: null },
        checkedOutAt: null,
        status: { notIn: CLOSED_WORK_ORDER_STATUSES },
      });
    }
    if (query.overdue === 'true') {
      and.push({
        promisedAt: { lt: now },
        status: { notIn: FINISHED_WORK_ORDER_STATUSES },
      });
    }

    const workOrders = await this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, { AND: and }),
      include: BOARD_INCLUDE,
    });

    const cards = workOrders
      .map((order) => this.toCard(order, statusColumns, now, limitsByStatus))
      .sort(compareCards);

    const cardsByColumn: Record<string, WorkflowCard[]> = {};
    for (const column of columns) cardsByColumn[column.id] = [];
    for (const card of cards) {
      if (card.workOrderColumnId && card.workOrderColumnId in cardsByColumn) {
        cardsByColumn[card.workOrderColumnId].push(card);
      }
    }

    return { columns, cardsByColumn };
  }

  async moveWorkOrder(
    tenantId: string,
    dto: MoveWorkOrderWorkflowDto,
    actor: { userId: string; role: string },
  ) {
    const toColumn = await this.prisma.workOrderColumn.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.toColumnId }),
      select: { id: true, mappedStatus: true },
    });
    if (!toColumn)
      throw new NotFoundException('Columna de destino no encontrada');

    let expectedFromStatus: WorkOrderStatus | undefined;
    if (dto.fromColumnId) {
      const fromColumn = await this.prisma.workOrderColumn.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.fromColumnId }),
        select: { mappedStatus: true },
      });
      if (!fromColumn) {
        throw new ConflictException(
          'El tablero ha cambiado. Actualiza la vista e inténtalo de nuevo.',
        );
      }
      expectedFromStatus = fromColumn.mappedStatus;
    }

    const isAdmin = actor.role === 'ADMIN' || actor.role === 'SUPERADMIN';
    const result = await this.statusService.changeStatus({
      tenantId,
      workOrderId: dto.workOrderId,
      toStatus: toColumn.mappedStatus,
      source: WorkOrderStatusChangeSource.BOARD,
      userId: actor.userId,
      reason: dto.reason,
      force: Boolean(dto.force && isAdmin),
      expectedFromStatus,
    });

    return { success: true, changed: result.changed, status: result.toStatus };
  }

  toCard(
    order: BoardWorkOrder,
    statusColumns: Map<WorkOrderStatus, string>,
    now: Date,
    limitsByStatus?: Map<WorkOrderStatus, number | null>,
  ) {
    const labors = order.workOrderServiceLabors.filter(
      (labor) => labor.status !== WorkOrderServiceLaborStatus.CANCELLED,
    );
    const doneLabors = labors.filter(
      (labor) => labor.status === WorkOrderServiceLaborStatus.DONE,
    ).length;
    const mechanics = new Map<string, { id: string; name: string }>();
    for (const labor of labors) {
      if (labor.mechanic) {
        mechanics.set(labor.mechanic.id, {
          id: labor.mechanic.id,
          name: userLabel(labor.mechanic),
        });
      }
    }
    const activeTimers = order.timeEntries.map((entry) => ({
      id: entry.id,
      startedAt: entry.startedAt,
      userId: entry.user.id,
      userName: userLabel(entry.user),
    }));
    const staging = order.stagingAssignments[0] ?? null;
    const slotWhen = (slot: (typeof order.workSlots)[number]) =>
      slot.startAt?.getTime() ??
      slot.scheduledDate?.getTime() ??
      Number.POSITIVE_INFINITY;
    const nextSlot =
      [...order.workSlots].sort((a, b) => slotWhen(a) - slotWhen(b))[0] ?? null;
    const isFinished = FINISHED_WORK_ORDER_STATUSES.includes(order.status);

    return {
      id: order.id,
      internalNumber: order.internalNumber,
      title: order.title,
      status: order.status,
      workOrderColumnId: statusColumns.get(order.status) ?? null,
      priority: order.priority,
      tags: order.tags,
      tagColors: order.tagColors,
      km: order.km,
      consentGiven: Boolean(order.consent),
      notes: order.notes,
      customerContactName: order.customerContactName,
      customerContactPhone: order.customerContactPhone,
      vehiclePlateText: order.vehiclePlateText,
      vehicleBrandText: order.vehicleBrandText,
      vehicleModelText: order.vehicleModelText,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      statusChangedAt: order.statusChangedAt,
      statusAlert: computeStatusAlert(
        order,
        limitsByStatus?.get(order.status),
        now,
      ),
      promisedAt: order.promisedAt,
      checkedInAt: order.checkedInAt,
      checkedOutAt: order.checkedOutAt,
      isOnSite:
        Boolean(order.checkedInAt) &&
        !order.checkedOutAt &&
        !CLOSED_WORK_ORDER_STATUSES.includes(order.status),
      isOverdue:
        Boolean(order.promisedAt) &&
        !isFinished &&
        order.promisedAt!.getTime() < now.getTime(),
      estimatedMinutes: order.estimatedMinutes,
      workedMinutes: order.workedMinutes,
      laborProgress: { done: doneLabors, total: labors.length },
      mechanics: [...mechanics.values()],
      activeTimers,
      pendingPurchaseLines: order._count.purchaseRequestLines,
      nextSlot: nextSlot
        ? {
            id: nextSlot.id,
            label: nextSlot.label,
            startAt: nextSlot.startAt,
            endAt: nextSlot.endAt,
            /** Solo día ('AAAA-MM-DD') cuando la visita no tiene hora. */
            scheduledDate: nextSlot.scheduledDate
              ? nextSlot.scheduledDate.toISOString().slice(0, 10)
              : null,
            mechanicName: nextSlot.mechanic
              ? userLabel(nextSlot.mechanic)
              : null,
          }
        : null,
      shelf: staging
        ? {
            code: staging.stagingSlot.code,
            kitStatus: staging.kitStatus,
            needsReview: staging.needsReview,
          }
        : null,
      customer: order.customer
        ? {
            id: order.customer.id,
            name: order.customer.name,
            phone: order.customer.phone,
          }
        : null,
      vehicle: order.vehicle
        ? {
            id: order.vehicle.id,
            plate: order.vehicle.plate,
            brand: order.vehicle.brand,
            model: order.vehicle.model,
            vin: order.vehicle.vin,
          }
        : null,
    };
  }
}

type CardSortable = {
  priority: keyof typeof WORK_ORDER_PRIORITY_RANK;
  promisedAt: Date | null;
  statusChangedAt: Date;
  status: WorkOrderStatus;
  statusAlert?: { overdue: boolean; overdueMinutes: number };
};

/** Estado → alerta por tiempo (la más pasada primero) → prioridad → fecha prometida más cercana → más tiempo en el estado. */
export function compareCards(a: CardSortable, b: CardSortable) {
  const byStatus =
    WORK_ORDER_STATUS_ORDER.indexOf(a.status) -
    WORK_ORDER_STATUS_ORDER.indexOf(b.status);
  if (byStatus !== 0) return byStatus;
  const aOver = a.statusAlert?.overdue ? 1 : 0;
  const bOver = b.statusAlert?.overdue ? 1 : 0;
  if (aOver !== bOver) return bOver - aOver;
  if (aOver && bOver) {
    const byOverdue =
      (b.statusAlert?.overdueMinutes ?? 0) -
      (a.statusAlert?.overdueMinutes ?? 0);
    if (byOverdue !== 0) return byOverdue;
  }
  const byPriority =
    WORK_ORDER_PRIORITY_RANK[b.priority] - WORK_ORDER_PRIORITY_RANK[a.priority];
  if (byPriority !== 0) return byPriority;
  const aPromised = a.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const bPromised = b.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
  if (aPromised !== bPromised) return aPromised - bPromised;
  return a.statusChangedAt.getTime() - b.statusChangedAt.getTime();
}
