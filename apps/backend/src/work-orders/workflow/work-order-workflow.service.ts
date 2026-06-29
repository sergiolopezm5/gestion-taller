import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { WORK_ORDER_INVOICED_MESSAGE } from '../lib/work-order-edit-guard';
import { CreateWorkOrderColumnDto } from './dto/create-work-order-column.dto';
import { ListWorkflowBoardQueryDto } from './dto/list-workflow-board-query.dto';
import { MoveWorkOrderWorkflowDto } from './dto/move-work-order-workflow.dto';
import { UpdateWorkOrderColumnDto } from './dto/update-work-order-column.dto';

type DefaultColumnSeed = {
  name: string;
  mappedStatus: WorkOrderStatus;
  position: number;
};

const DEFAULT_WORKFLOW_COLUMNS: DefaultColumnSeed[] = [
  { name: 'Recibido', mappedStatus: WorkOrderStatus.RECEIVED, position: 0 },
  { name: 'En progreso', mappedStatus: WorkOrderStatus.IN_PROGRESS, position: 1 },
  { name: 'Esperando repuestos', mappedStatus: WorkOrderStatus.WAITING_PARTS, position: 2 },
  { name: 'Pendiente reparación', mappedStatus: WorkOrderStatus.PENDING_REPAIR, position: 3 },
  { name: 'Finalizado', mappedStatus: WorkOrderStatus.DONE, position: 4 },
  { name: 'Cancelado', mappedStatus: WorkOrderStatus.CANCELLED, position: 5 },
];

@Injectable()
export class WorkOrderWorkflowService {
  constructor(private readonly prisma: PrismaService) {}

  async listColumns(tenantId: string) {
    await this.ensureDefaultColumns(tenantId);

    const columns = await this.prisma.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId, { isArchived: false }),
      orderBy: { position: 'asc' },
      include: {
        _count: {
          select: {
            workOrders: true,
          },
        },
      },
    });

    return columns.map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
      isArchived: column.isArchived,
      mappedStatus: column.mappedStatus,
      count: column._count.workOrders,
    }));
  }

  async createColumn(tenantId: string, dto: CreateWorkOrderColumnDto) {
    await this.ensureDefaultColumns(tenantId);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.workOrderColumn.findMany({
        where: TenantPrisma.where(tenantId),
        orderBy: { position: 'asc' },
        select: { id: true, position: true },
      });

      const insertPosition = this.resolveInsertPosition(existing.length, dto.position);

      if (insertPosition < existing.length) {
        await tx.workOrderColumn.updateMany({
          where: TenantPrisma.where(tenantId, { position: { gte: insertPosition } }),
          data: { position: { increment: 1 } },
        });
      }

      const created = await tx.workOrderColumn.create({
        data: TenantPrisma.createData(tenantId, {
          name: dto.name.trim(),
          position: insertPosition,
          mappedStatus: dto.mappedStatus ?? null,
        }),
      });

      return created;
    });
  }

  async updateColumn(tenantId: string, id: string, dto: UpdateWorkOrderColumnDto) {
    const current = await this.prisma.workOrderColumn.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, isArchived: true },
    });

    if (!current) throw new NotFoundException('Workflow column not found');

    if (dto.isArchived === true) {
      const count = await this.prisma.workOrder.count({
        where: TenantPrisma.where(tenantId, { workOrderColumnId: id }),
      });
      if (count > 0) {
        throw new ConflictException('Cannot archive a column with work orders');
      }
    }

    const data: Prisma.WorkOrderColumnUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.isArchived !== undefined) data.isArchived = dto.isArchived;
    if ('mappedStatus' in dto) data.mappedStatus = dto.mappedStatus ?? null;

    return this.prisma.workOrderColumn.update({
      where: { id },
      data,
    });
  }

  async deleteColumn(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const column = await tx.workOrderColumn.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        select: { id: true, position: true },
      });

      if (!column) throw new NotFoundException('Workflow column not found');

      const workOrdersCount = await tx.workOrder.count({
        where: TenantPrisma.where(tenantId, { workOrderColumnId: id }),
      });
      if (workOrdersCount > 0) {
        throw new ConflictException('Cannot delete a column with work orders');
      }

      await tx.workOrderColumn.delete({
        where: { id: column.id },
      });

      await tx.workOrderColumn.updateMany({
        where: TenantPrisma.where(tenantId, { position: { gt: column.position } }),
        data: { position: { decrement: 1 } },
      });

      return { success: true };
    });
  }

  async getBoard(tenantId: string, query: ListWorkflowBoardQueryDto) {
    await this.ensureDefaultColumns(tenantId);

    const columns = await this.prisma.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId, { isArchived: false }),
      orderBy: { position: 'asc' },
      select: {
        id: true,
        name: true,
        position: true,
        isArchived: true,
        mappedStatus: true,
      },
    });

    if (columns.length === 0) {
      return { columns: [], cardsByColumn: {} as Record<string, unknown[]> };
    }

    const search = query.search?.trim();
    const workOrders = await this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, {
        // Las OTs facturadas salen del workflow (siguen visibles en Documentos).
        invoicedAt: null,
        ...(search
          ? {
              OR: [
                { notes: { contains: search, mode: 'insensitive' } },
                { customerContactName: { contains: search, mode: 'insensitive' } },
                { customerContactPhone: { contains: search, mode: 'insensitive' } },
                { vehiclePlateText: { contains: search, mode: 'insensitive' } },
                { customer: { is: { name: { contains: search, mode: 'insensitive' } } } },
                { customer: { is: { phone: { contains: search, mode: 'insensitive' } } } },
                { vehicle: { is: { plate: { contains: search, mode: 'insensitive' } } } },
                { vehicle: { is: { brand: { contains: search, mode: 'insensitive' } } } },
                { vehicle: { is: { model: { contains: search, mode: 'insensitive' } } } },
                { tags: { hasSome: [search] } },
              ],
            }
          : {}),
      }),
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, plate: true, brand: true, model: true, vin: true } },
        consent: { select: { id: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const statusToColumn = new Map(
      columns
        .filter((column) => column.mappedStatus)
        .map((column) => [column.mappedStatus as WorkOrderStatus, column.id]),
    );
    const firstColumnId = columns[0]?.id ?? null;

    const cardsByColumn: Record<string, any[]> = {};
    for (const column of columns) {
      cardsByColumn[column.id] = [];
    }

    for (const order of workOrders) {
      const resolvedColumnId =
        order.workOrderColumnId ??
        statusToColumn.get(order.status) ??
        firstColumnId;

      if (!resolvedColumnId || !(resolvedColumnId in cardsByColumn)) continue;

      cardsByColumn[resolvedColumnId].push({
        id: order.id,
        internalNumber: order.internalNumber,
        status: order.status,
        workOrderColumnId: resolvedColumnId,
        priority: order.priority,
        tags: order.tags,
        tagColors: order.tagColors,
        km: order.km,
        consentGiven: Boolean(order.consent),
        notes: order.notes,
        customerContactName: order.customerContactName,
        customerContactPhone: order.customerContactPhone,
        vehiclePlateText: order.vehiclePlateText,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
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
      });
    }

    return { columns, cardsByColumn };
  }

  async moveWorkOrder(tenantId: string, dto: MoveWorkOrderWorkflowDto) {
    return this.prisma.$transaction(async (tx) => {
      const workOrder = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
        select: {
          id: true,
          workOrderColumnId: true,
          invoicedAt: true,
        },
      });
      if (!workOrder) throw new NotFoundException('Work order not found');
      if (workOrder.invoicedAt) {
        throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
      }

      const toColumn = await tx.workOrderColumn.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.toColumnId, isArchived: false }),
        select: {
          id: true,
          mappedStatus: true,
        },
      });
      if (!toColumn) throw new NotFoundException('Destination column not found');

      if (dto.fromColumnId && workOrder.workOrderColumnId !== dto.fromColumnId) {
        throw new ConflictException('Work order column changed. Refresh the board and try again.');
      }

      if (workOrder.workOrderColumnId === toColumn.id) {
        return { success: true, changed: false };
      }

      const data: { workOrderColumnId: string; status?: WorkOrderStatus } = {
        workOrderColumnId: toColumn.id,
      };
      if (toColumn.mappedStatus) {
        data.status = toColumn.mappedStatus;
      }

      const result = await tx.workOrder.updateMany({
        where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
        data,
      });

      if (result.count === 0) {
        throw new NotFoundException('Work order not found');
      }

      return { success: true, changed: true };
    });
  }

  private resolveInsertPosition(length: number, position?: number) {
    if (position === undefined || Number.isNaN(position)) return length;
    if (position < 0) return 0;
    if (position > length) return length;
    return position;
  }

  private async ensureDefaultColumns(tenantId: string) {
    const count = await this.prisma.workOrderColumn.count({
      where: TenantPrisma.where(tenantId),
    });

    if (count > 0) return;

    try {
      await this.prisma.workOrderColumn.createMany({
        data: DEFAULT_WORKFLOW_COLUMNS.map((column) =>
          TenantPrisma.createData(tenantId, {
            id: this.defaultColumnId(tenantId, column.mappedStatus),
            name: column.name,
            position: column.position,
            mappedStatus: column.mappedStatus,
          }),
        ),
      });
    } catch {
      // Another request may have created the defaults concurrently.
    }

    const createdColumns = await this.prisma.workOrderColumn.findMany({
      where: TenantPrisma.where(tenantId),
      select: { id: true, mappedStatus: true },
    });

    const statusToColumnId = new Map(
      createdColumns
        .filter((column) => column.mappedStatus)
        .map((column) => [column.mappedStatus as WorkOrderStatus, column.id]),
    );

    for (const [status, columnId] of statusToColumnId.entries()) {
      await this.prisma.workOrder.updateMany({
        where: TenantPrisma.where(tenantId, {
          status,
          workOrderColumnId: null,
        }),
        data: { workOrderColumnId: columnId },
      });
    }
  }

  private defaultColumnId(tenantId: string, status: WorkOrderStatus) {
    return `workflow:${tenantId}:${status}`;
  }
}
