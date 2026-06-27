import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InspectionRating,
  Prisma,
  WorkOrderInspectionStatus,
} from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { ApplyInspectionTemplateDto } from './dto/apply-inspection-template.dto';
import { UpdateWorkOrderInspectionDto } from './dto/update-work-order-inspection.dto';
import { UpdateWorkOrderInspectionItemDto } from './dto/update-work-order-inspection-item.dto';
import { assertWorkOrderEditable } from '../work-orders/lib/work-order-edit-guard';

@Injectable()
export class WorkOrderInspectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, workOrderId: string) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    const inspections = await this.prisma.workOrderInspection.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      include: this.inspectionInclude(),
      orderBy: [{ createdAt: 'desc' }],
    });

    return inspections.map((inspection) => this.mapInspection(inspection));
  }

  async applyTemplate(
    tenantId: string,
    workOrderId: string,
    dto: ApplyInspectionTemplateDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    const template = await this.getTemplateOrThrow(tenantId, dto.templateId);

    const inspection = await this.prisma.$transaction(async (tx) => {
      return this.ensureInspectionSnapshot(tx, tenantId, workOrderId, template);
    });

    return this.getById(tenantId, workOrderId, inspection.id);
  }

  async applyTemplateToService(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    dto: ApplyInspectionTemplateDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureServiceBelongsToWorkOrder(
      tenantId,
      workOrderId,
      serviceId,
    );
    const template = await this.getTemplateOrThrow(tenantId, dto.templateId);

    const inspection = await this.prisma.$transaction(async (tx) => {
      const ensuredInspection = await this.ensureInspectionSnapshot(
        tx,
        tenantId,
        workOrderId,
        template,
      );

      await tx.workOrderServiceInspectionLink.createMany({
        data: [
          TenantPrisma.createData(tenantId, {
            serviceId,
            inspectionId: ensuredInspection.id,
          }),
        ],
        skipDuplicates: true,
      });

      return ensuredInspection;
    });

    return this.getById(tenantId, workOrderId, inspection.id);
  }

  async unlinkServiceInspection(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    inspectionId: string,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureServiceBelongsToWorkOrder(
      tenantId,
      workOrderId,
      serviceId,
    );
    await this.ensureInspectionBelongsToWorkOrder(
      tenantId,
      workOrderId,
      inspectionId,
    );

    const result = await this.prisma.workOrderServiceInspectionLink.deleteMany({
      where: TenantPrisma.where(tenantId, {
        serviceId,
        inspectionId,
      }),
    });

    if (result.count === 0) {
      throw new NotFoundException('Work order inspection link not found');
    }

    return { success: true };
  }

  async remove(tenantId: string, workOrderId: string, inspectionId: string) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureInspectionBelongsToWorkOrder(
      tenantId,
      workOrderId,
      inspectionId,
    );

    await this.prisma.workOrderInspection.deleteMany({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
    });

    return { success: true };
  }

  async update(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    dto: UpdateWorkOrderInspectionDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureInspectionBelongsToWorkOrder(
      tenantId,
      workOrderId,
      inspectionId,
    );

    const result = await this.prisma.workOrderInspection.updateMany({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      data: {
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.internalNote !== undefined
          ? { internalNote: dto.internalNote }
          : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Work order inspection not found');
    }

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async updateItem(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    itemId: string,
    dto: UpdateWorkOrderInspectionItemDto,
    currentUser: CurrentUser,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.prisma.$transaction(async (tx) => {
      const item = await this.getInspectionItemOrThrow(
        tx,
        tenantId,
        workOrderId,
        inspectionId,
        itemId,
      );

      const ratingChanged = dto.rating !== undefined;
      const isFirstCompletion =
        ratingChanged && item.rating === null && dto.rating !== null;
      const isRatingCleared = ratingChanged && dto.rating === null;

      const result = await tx.workOrderInspectionItem.updateMany({
        where: TenantPrisma.where(tenantId, { id: itemId }),
        data: {
          ...(ratingChanged ? { rating: dto.rating } : {}),
          ...(isFirstCompletion
            ? {
                completedAt: new Date(),
                completedById: currentUser.userId,
              }
            : {}),
          ...(isRatingCleared
            ? {
                completedAt: null,
                completedById: null,
              }
            : {}),
          ...(dto.note !== undefined ? { note: dto.note } : {}),
          ...(dto.internalNote !== undefined
            ? { internalNote: dto.internalNote }
            : {}),
        },
      });

      if (result.count === 0) {
        throw new NotFoundException('Work order inspection item not found');
      }

      if (ratingChanged) {
        await this.synchronizeInspectionCompletionStatus(
          tx,
          tenantId,
          workOrderId,
          inspectionId,
          currentUser,
        );
      }
    });

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async resetItem(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    itemId: string,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.prisma.$transaction(async (tx) => {
      await this.getInspectionItemOrThrow(
        tx,
        tenantId,
        workOrderId,
        inspectionId,
        itemId,
      );

      await tx.workOrderInspectionItem.updateMany({
        where: TenantPrisma.where(tenantId, { id: itemId }),
        data: {
          rating: null,
          completedAt: null,
          completedById: null,
        },
      });

      await tx.workOrderInspection.updateMany({
        where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
        data: {
          status: WorkOrderInspectionStatus.IN_PROGRESS,
          completedAt: null,
          completedById: null,
        },
      });
    });

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async complete(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    currentUser: CurrentUser,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureInspectionBelongsToWorkOrder(
      tenantId,
      workOrderId,
      inspectionId,
    );

    await this.prisma.workOrderInspection.updateMany({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      data: {
        status: WorkOrderInspectionStatus.COMPLETED,
        completedAt: new Date(),
        completedById: currentUser.userId,
      },
    });

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async uncomplete(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureInspectionBelongsToWorkOrder(
      tenantId,
      workOrderId,
      inspectionId,
    );

    await this.prisma.workOrderInspection.updateMany({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      data: {
        status: WorkOrderInspectionStatus.IN_PROGRESS,
        completedAt: null,
        completedById: null,
      },
    });

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async getSummary(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
  ) {
    await this.ensureInspectionBelongsToWorkOrder(
      tenantId,
      workOrderId,
      inspectionId,
    );

    const items = await this.prisma.workOrderInspectionItem.findMany({
      where: TenantPrisma.where(tenantId, {
        inspectionSection: {
          inspectionId,
        },
      }),
      select: { rating: true },
    });

    return this.summarizeItems(items);
  }

  private async getById(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
  ) {
    const inspection = await this.prisma.workOrderInspection.findFirst({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      include: this.inspectionInclude(),
    });

    if (!inspection) {
      throw new NotFoundException('Work order inspection not found');
    }

    return this.mapInspection(inspection);
  }

  private inspectionInclude() {
    return {
      completedBy: {
        select: {
          id: true,
          email: true,
        },
      },
      serviceLinks: {
        include: {
          service: {
            select: {
              id: true,
              name: true,
              position: true,
            },
          },
        },
        orderBy: [
          { service: { position: 'asc' as const } },
          { createdAt: 'asc' as const },
        ],
      },
      sections: {
        orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
        include: {
          items: {
            orderBy: [
              { position: 'asc' as const },
              { createdAt: 'asc' as const },
            ],
            include: {
              completedBy: {
                select: {
                  id: true,
                  email: true,
                },
              },
            },
          },
        },
      },
    };
  }

  private mapInspection(inspection: any) {
    const items = inspection.sections.flatMap((section) => section.items);
    const summary = this.summarizeItems(items);

    return {
      ...inspection,
      completedBy: inspection.completedBy
        ? {
            id: inspection.completedBy.id,
            name: inspection.completedBy.email,
          }
        : null,
      sections: inspection.sections.map((section) => ({
        ...section,
        items: section.items.map((item) => ({
          ...item,
          completedBy: item.completedBy
            ? {
                id: item.completedBy.id,
                name: item.completedBy.email,
              }
            : null,
        })),
      })),
      linkedServices: inspection.serviceLinks.map((link) => ({
        id: link.service.id,
        name: link.service.name,
      })),
      ...summary,
    };
  }

  private summarizeItems(items: Array<{ rating: InspectionRating | null }>) {
    const counts: Record<InspectionRating, number> = {
      OK: 0,
      NEED_ATTENTION: 0,
      URGENT: 0,
      NOT_INSPECTED: 0,
      NA: 0,
    };

    let missingCount = 0;

    for (const item of items) {
      if (item.rating === null) {
        missingCount += 1;
        continue;
      }

      counts[item.rating] += 1;
    }

    const totalItems = items.length;

    return {
      counts,
      missingCount,
      isAllRated: totalItems > 0 && missingCount === 0,
      totalItems,
    };
  }

  private async ensureWorkOrderExists(tenantId: string, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });

    if (!workOrder) {
      throw new NotFoundException('Work order not found');
    }
  }

  private async ensureServiceBelongsToWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const service = await db.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      select: { id: true },
    });

    if (!service) {
      throw new NotFoundException('Work order service not found');
    }
  }

  private async ensureInspectionBelongsToWorkOrder(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
  ) {
    const inspection = await this.prisma.workOrderInspection.findFirst({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      select: { id: true },
    });

    if (!inspection) {
      throw new NotFoundException('Work order inspection not found');
    }
  }

  private async ensureItemBelongsToInspection(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    itemId: string,
  ) {
    const item = await this.prisma.workOrderInspectionItem.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: itemId,
        inspectionSection: {
          inspectionId,
          inspection: {
            workOrderId,
          },
        },
      }),
      select: { id: true },
    });

    if (!item) {
      throw new NotFoundException('Work order inspection item not found');
    }
  }

  private async getInspectionItemOrThrow(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    itemId: string,
  ) {
    const item = await tx.workOrderInspectionItem.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: itemId,
        inspectionSection: {
          inspectionId,
          inspection: {
            workOrderId,
          },
        },
      }),
      select: {
        id: true,
        rating: true,
      },
    });

    if (!item) {
      throw new NotFoundException('Work order inspection item not found');
    }

    return item;
  }

  private async synchronizeInspectionCompletionStatus(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    currentUser: CurrentUser,
  ) {
    const inspection = await tx.workOrderInspection.findFirst({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      select: { status: true },
    });

    const totalItems = await tx.workOrderInspectionItem.count({
      where: TenantPrisma.where(tenantId, {
        inspectionSection: { inspectionId },
      }),
    });

    const missingItems = await tx.workOrderInspectionItem.count({
      where: TenantPrisma.where(tenantId, {
        rating: null,
        inspectionSection: { inspectionId },
      }),
    });

    if (!inspection) {
      throw new NotFoundException('Work order inspection not found');
    }

    if (totalItems > 0 && missingItems === 0) {
      if (inspection.status !== WorkOrderInspectionStatus.COMPLETED) {
        await tx.workOrderInspection.updateMany({
          where: TenantPrisma.where(tenantId, {
            id: inspectionId,
            workOrderId,
          }),
          data: {
            status: WorkOrderInspectionStatus.COMPLETED,
            completedAt: new Date(),
            completedById: currentUser.userId,
          },
        });
      }
      return;
    }

    await tx.workOrderInspection.updateMany({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      data: {
        status: WorkOrderInspectionStatus.IN_PROGRESS,
        completedAt: null,
        completedById: null,
      },
    });
  }

  private async getTemplateOrThrow(tenantId: string, templateId: string) {
    const template = await this.prisma.inspectionTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id: templateId }),
      include: {
        sections: {
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          include: {
            items: {
              orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
            },
          },
        },
      },
    });

    if (!template) {
      throw new NotFoundException('Inspection template not found');
    }

    if (template.isArchived) {
      throw new BadRequestException(
        'Archived inspection templates cannot be applied',
      );
    }

    return template;
  }

  private async ensureInspectionSnapshot(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    template: Awaited<
      ReturnType<WorkOrderInspectionsService['getTemplateOrThrow']>
    >,
  ) {
    const existing = await tx.workOrderInspection.findFirst({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        templateId: template.id,
      }),
      select: { id: true },
    });

    if (existing) {
      return existing;
    }

    const createdInspection = await tx.workOrderInspection.create({
      data: TenantPrisma.createData(tenantId, {
        workOrderId,
        templateId: template.id,
        nameSnapshot: template.name,
        descriptionSnapshot: template.description,
      }),
    });

    for (const section of template.sections) {
      const createdSection = await tx.workOrderInspectionSection.create({
        data: TenantPrisma.createData(tenantId, {
          inspectionId: createdInspection.id,
          titleSnapshot: section.title,
          descriptionSnapshot: section.description,
          position: section.position,
        }),
      });

      for (const item of section.items) {
        await tx.workOrderInspectionItem.create({
          data: TenantPrisma.createData(tenantId, {
            inspectionSectionId: createdSection.id,
            titleSnapshot: item.title,
            descriptionSnapshot: item.description,
            position: item.position,
            rating: null,
          }),
        });
      }
    }

    return createdInspection;
  }
}
