import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type TimeEntry } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';

type DbClient = PrismaService | Prisma.TransactionClient;

@Injectable()
export class WorkOrderTimeMetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async recalculateForWorkOrder(
    tenantId: string,
    workOrderId: string,
    tx?: Prisma.TransactionClient,
    referenceTime = new Date(),
  ) {
    const db = tx ?? this.prisma;
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });

    if (!workOrder) {
      throw new NotFoundException('Work order not found');
    }

    const [services, labors, timeEntries] = await Promise.all([
      db.workOrderService.findMany({
        where: TenantPrisma.where(tenantId, { workOrderId }),
        select: { id: true, estimatedMinutes: true },
      }),
      db.workOrderServiceLabor.findMany({
        where: TenantPrisma.where(tenantId, { workOrderId }),
        select: {
          serviceId: true,
          estimatedMinutes: true,
          billedMinutes: true,
        },
      }),
      db.timeEntry.findMany({
        where: TenantPrisma.where(tenantId, { workOrderId }),
        select: {
          workOrderServiceId: true,
          startedAt: true,
          finishedAt: true,
        },
      }),
    ]);

    const laborTotals = new Map<
      string | null,
      { estimatedMinutes: number; billedMinutes: number }
    >();
    for (const labor of labors) {
      const key = labor.serviceId ?? null;
      const current = laborTotals.get(key) ?? {
        estimatedMinutes: 0,
        billedMinutes: 0,
      };
      current.estimatedMinutes += labor.estimatedMinutes ?? 0;
      current.billedMinutes += labor.billedMinutes ?? 0;
      laborTotals.set(key, current);
    }

    const workedTotals = new Map<string | null, number>();
    for (const entry of timeEntries) {
      const key = entry.workOrderServiceId ?? null;
      const current = workedTotals.get(key) ?? 0;
      workedTotals.set(
        key,
        current + this.durationMinutes(entry, referenceTime),
      );
    }

    const workOrderMetrics = {
      // Cada servicio aporta lo mayor entre su estimación y la de sus M.O.: la M.O. que va por
      // defecto al principal (D-312) no tiene que perderse de la estimación de la OT. La M.O. de
      // «General de la OT» cuenta solo aquí.
      estimatedMinutes:
        services.reduce(
          (sum, service) =>
            sum +
            Math.max(
              service.estimatedMinutes,
              laborTotals.get(service.id)?.estimatedMinutes ?? 0,
            ),
          0,
        ) + (laborTotals.get(null)?.estimatedMinutes ?? 0),
      billedMinutes: Array.from(laborTotals.values()).reduce(
        (sum, item) => sum + item.billedMinutes,
        0,
      ),
      workedMinutes: Array.from(workedTotals.values()).reduce(
        (sum, item) => sum + item,
        0,
      ),
    };

    await db.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      data: workOrderMetrics,
    });

    await Promise.all(
      services.map((service) => {
        const laborMetrics = laborTotals.get(service.id) ?? {
          estimatedMinutes: 0,
          billedMinutes: 0,
        };

        return db.workOrderService.updateMany({
          where: TenantPrisma.where(tenantId, { id: service.id, workOrderId }),
          data: {
            billedMinutes: laborMetrics.billedMinutes,
            workedMinutes: workedTotals.get(service.id) ?? 0,
          },
        });
      }),
    );

    return workOrderMetrics;
  }

  private durationMinutes(
    entry: Pick<TimeEntry, 'startedAt' | 'finishedAt'>,
    referenceTime: Date,
  ) {
    const end = entry.finishedAt ?? referenceTime;
    const durationMs = end.getTime() - entry.startedAt.getTime();
    if (durationMs <= 0) {
      return 0;
    }

    return Math.floor(durationMs / 60_000);
  }
}
