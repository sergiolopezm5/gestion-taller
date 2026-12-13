import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  WorkOrderStatus,
  WorkOrderStatusChangeSource,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WORK_ORDER_INVOICED_MESSAGE } from './lib/work-order-edit-guard';
import {
  isAllowedTransition,
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_ORDER,
} from './lib/work-order-status';

type Db = Prisma.TransactionClient;

export type ChangeWorkOrderStatusInput = {
  tenantId: string;
  workOrderId: string;
  toStatus: WorkOrderStatus;
  source: WorkOrderStatusChangeSource;
  userId?: string | null;
  reason?: string | null;
  /** Permite transiciones fuera del flujo habitual (solo administradores). */
  force?: boolean;
  /** Si se indica, la OT debe estar todavía en este estado (control de concurrencia). */
  expectedFromStatus?: WorkOrderStatus;
};

export type ChangeWorkOrderStatusResult = {
  changed: boolean;
  fromStatus: WorkOrderStatus;
  toStatus: WorkOrderStatus;
};

/**
 * Hook ejecutado dentro de la misma transacción tras cada cambio de estado.
 * Lo usan otros módulos (p. ej. planificación) sin crear dependencias cíclicas.
 */
export type WorkOrderStatusChangeHook = (
  db: Db,
  event: ChangeWorkOrderStatusInput & {
    fromStatus: WorkOrderStatus;
    changedAt: Date;
  },
) => Promise<void>;

const DEFAULT_COLUMN_NAMES = WORK_ORDER_STATUS_LABELS;

@Injectable()
export class WorkOrderStatusService {
  private readonly hooks: WorkOrderStatusChangeHook[] = [];

  constructor(private readonly prisma: PrismaService) {}

  registerHook(hook: WorkOrderStatusChangeHook) {
    this.hooks.push(hook);
  }

  /** Garantiza que el tenant tiene una columna por estado y devuelve el mapa estado → columna. */
  async ensureStatusColumns(
    tenantId: string,
    db: Db | PrismaService = this.prisma,
  ): Promise<Map<WorkOrderStatus, string>> {
    const existing = await db.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId),
      select: { id: true, mappedStatus: true },
    });
    const map = new Map(existing.map((c) => [c.mappedStatus, c.id]));
    const missing = WORK_ORDER_STATUS_ORDER.filter(
      (status) => !map.has(status),
    );
    if (missing.length === 0) return map;

    await db.workOrderColumn.createMany({
      data: missing.map((status) =>
        TenantPrisma.createData(tenantId, {
          id: this.defaultColumnId(tenantId, status),
          name: DEFAULT_COLUMN_NAMES[status],
          position: WORK_ORDER_STATUS_ORDER.indexOf(status),
          mappedStatus: status,
        }),
      ),
      skipDuplicates: true,
    });

    const all = await db.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId),
      select: { id: true, mappedStatus: true },
    });
    return new Map(all.map((c) => [c.mappedStatus, c.id]));
  }

  async changeStatus(
    input: ChangeWorkOrderStatusInput,
    db?: Db,
  ): Promise<ChangeWorkOrderStatusResult> {
    if (db) return this.changeStatusInTx(db, input);
    return this.prisma.$transaction((tx) => this.changeStatusInTx(tx, input));
  }

  async getHistory(tenantId: string, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });
    if (!workOrder)
      throw new NotFoundException('Orden de trabajo no encontrada');

    return this.prisma.workOrderStatusHistory.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, displayName: true, email: true } },
      },
    });
  }

  private async changeStatusInTx(
    db: Db,
    input: ChangeWorkOrderStatusInput,
  ): Promise<ChangeWorkOrderStatusResult> {
    const { tenantId, workOrderId, toStatus } = input;
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: {
        id: true,
        status: true,
        invoicedAt: true,
        checkedInAt: true,
        checkedOutAt: true,
      },
    });
    if (!workOrder)
      throw new NotFoundException('Orden de trabajo no encontrada');
    if (workOrder.invoicedAt) {
      throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
    }

    const fromStatus = workOrder.status;
    if (input.expectedFromStatus && input.expectedFromStatus !== fromStatus) {
      throw new ConflictException(
        `La orden ya no está en "${WORK_ORDER_STATUS_LABELS[input.expectedFromStatus]}" (ahora: "${WORK_ORDER_STATUS_LABELS[fromStatus]}"). Actualiza la vista.`,
      );
    }
    if (fromStatus === toStatus) {
      return { changed: false, fromStatus, toStatus };
    }

    const automatic = input.source === WorkOrderStatusChangeSource.AUTO;
    if (
      !automatic &&
      !input.force &&
      !isAllowedTransition(fromStatus, toStatus)
    ) {
      throw new BadRequestException(
        `No se puede pasar de "${WORK_ORDER_STATUS_LABELS[fromStatus]}" a "${WORK_ORDER_STATUS_LABELS[toStatus]}".`,
      );
    }

    const now = new Date();
    const columns = await this.ensureStatusColumns(tenantId, db);
    const data: Prisma.WorkOrderUncheckedUpdateManyInput = {
      status: toStatus,
      statusChangedAt: now,
      workOrderColumnId: columns.get(toStatus) ?? null,
    };

    if (toStatus === WorkOrderStatus.DELIVERED) {
      data.checkedOutAt = workOrder.checkedOutAt ?? now;
      if (!workOrder.checkedInAt) data.checkedInAt = now;
    }
    if (fromStatus === WorkOrderStatus.DELIVERED) {
      // Reapertura de una OT entregada: el vehículo vuelve a contar como en taller.
      data.checkedOutAt = null;
    }
    if (toStatus === WorkOrderStatus.IN_PROGRESS && !workOrder.checkedInAt) {
      // Si se está trabajando en la OT, el vehículo está en el taller.
      data.checkedInAt = now;
    }

    await db.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      data,
    });

    if (
      toStatus === WorkOrderStatus.DONE ||
      toStatus === WorkOrderStatus.DELIVERED ||
      toStatus === WorkOrderStatus.CANCELLED
    ) {
      // El kit de recambios de la estantería ya no es necesario.
      await db.workOrderStagingAssignment.updateMany({
        where: TenantPrisma.where(tenantId, { workOrderId, releasedAt: null }),
        data: { releasedAt: now },
      });
    }

    await db.workOrderStatusHistory.create({
      data: TenantPrisma.createData(tenantId, {
        workOrderId,
        fromStatus,
        toStatus,
        source: input.source,
        reason: input.reason?.trim() || null,
        userId: input.userId ?? null,
        createdAt: now,
      }),
    });

    for (const hook of this.hooks) {
      await hook(db, { ...input, fromStatus, changedAt: now });
    }

    return { changed: true, fromStatus, toStatus };
  }

  private defaultColumnId(tenantId: string, status: WorkOrderStatus) {
    return `workflow:${tenantId}:${status}`;
  }
}
