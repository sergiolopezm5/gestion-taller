import {
  BadRequestException,
  ConflictException,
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
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    const template = await this.prisma.inspectionTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.templateId }),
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
      throw new BadRequestException('Archived inspection templates cannot be applied');
    }

    const duplicate = await this.prisma.workOrderInspection.findFirst({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        templateId: template.id,
      }),
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        'This inspection template has already been applied to the work order',
      );
    }

    const inspection = await this.prisma.$transaction(async (tx) => {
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
    });

    return this.getById(tenantId, workOrderId, inspection.id);
  }

  async remove(tenantId: string, workOrderId: string, inspectionId: string) {
    await this.ensureInspectionBelongsToWorkOrder(tenantId, workOrderId, inspectionId);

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
    await this.ensureInspectionBelongsToWorkOrder(tenantId, workOrderId, inspectionId);

    const result = await this.prisma.workOrderInspection.updateMany({
      where: TenantPrisma.where(tenantId, { id: inspectionId, workOrderId }),
      data: {
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.internalNote !== undefined ? { internalNote: dto.internalNote } : {}),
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
  ) {
    await this.ensureItemBelongsToInspection(tenantId, workOrderId, inspectionId, itemId);

    const result = await this.prisma.workOrderInspectionItem.updateMany({
      where: TenantPrisma.where(tenantId, { id: itemId }),
      data: {
        ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.internalNote !== undefined ? { internalNote: dto.internalNote } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Work order inspection item not found');
    }

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async resetItem(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    itemId: string,
  ) {
    await this.ensureItemBelongsToInspection(tenantId, workOrderId, inspectionId, itemId);

    await this.prisma.workOrderInspectionItem.updateMany({
      where: TenantPrisma.where(tenantId, { id: itemId }),
      data: { rating: null },
    });

    return this.getById(tenantId, workOrderId, inspectionId);
  }

  async complete(
    tenantId: string,
    workOrderId: string,
    inspectionId: string,
    currentUser: CurrentUser,
  ) {
    await this.ensureInspectionBelongsToWorkOrder(tenantId, workOrderId, inspectionId);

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

  async uncomplete(tenantId: string, workOrderId: string, inspectionId: string) {
    await this.ensureInspectionBelongsToWorkOrder(tenantId, workOrderId, inspectionId);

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

  async getSummary(tenantId: string, workOrderId: string, inspectionId: string) {
    await this.ensureInspectionBelongsToWorkOrder(tenantId, workOrderId, inspectionId);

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

  private async getById(tenantId: string, workOrderId: string, inspectionId: string) {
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
      sections: {
        orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
        include: {
          items: {
            orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
          },
        },
      },
    };
  }

  private mapInspection(
    inspection: Prisma.WorkOrderInspectionGetPayload<{
      include: {
        completedBy: {
          select: {
            id: true;
            email: true;
          };
        };
        sections: {
          include: {
            items: true;
          };
        };
      };
    }>,
  ) {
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
}
