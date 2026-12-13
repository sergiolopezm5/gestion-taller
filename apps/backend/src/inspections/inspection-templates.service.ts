import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateInspectionTemplateDto } from './dto/create-inspection-template.dto';
import { CreateInspectionTemplateItemDto } from './dto/create-inspection-template-item.dto';
import { CreateInspectionTemplateSectionDto } from './dto/create-inspection-template-section.dto';
import {
  ReorderEntitiesDto,
  ReorderEntityPositionDto,
} from './dto/reorder-entities.dto';
import { UpdateInspectionTemplateDto } from './dto/update-inspection-template.dto';
import { UpdateInspectionTemplateItemDto } from './dto/update-inspection-template-item.dto';
import { UpdateInspectionTemplateSectionDto } from './dto/update-inspection-template-section.dto';

@Injectable()
export class InspectionTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string, archived?: 'true' | 'false' | 'all') {
    return this.prisma.inspectionTemplate.findMany({
      where: TenantPrisma.where(tenantId, this.resolveArchivedFilter(archived)),
      select: {
        id: true,
        name: true,
        description: true,
        isArchived: true,
        archivedAt: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            sections: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getById(tenantId: string, id: string) {
    const template = await this.prisma.inspectionTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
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

    return template;
  }

  create(tenantId: string, dto: CreateInspectionTemplateDto) {
    return this.prisma.inspectionTemplate.create({
      data: TenantPrisma.createData(tenantId, {
        name: dto.name,
        description: dto.description ?? null,
      }),
    });
  }

  async update(tenantId: string, id: string, dto: UpdateInspectionTemplateDto) {
    const result = await this.prisma.inspectionTemplate.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inspection template not found');
    }

    return this.prisma.inspectionTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async archive(tenantId: string, id: string) {
    const result = await this.prisma.inspectionTemplate.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isArchived: true, archivedAt: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inspection template not found');
    }

    return { success: true };
  }

  async unarchive(tenantId: string, id: string) {
    const result = await this.prisma.inspectionTemplate.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isArchived: false, archivedAt: null },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inspection template not found');
    }

    return { success: true };
  }

  async remove(tenantId: string, id: string) {
    const result = await this.prisma.inspectionTemplate.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });

    if (result.count === 0) {
      throw new NotFoundException('Inspection template not found');
    }

    return { success: true };
  }

  async createSection(
    tenantId: string,
    templateId: string,
    dto: CreateInspectionTemplateSectionDto,
  ) {
    await this.ensureTemplateExists(tenantId, templateId);

    const nextPosition =
      dto.position ??
      (await this.prisma.inspectionTemplateSection.count({
        where: TenantPrisma.where(tenantId, { templateId }),
      }));

    return this.prisma.inspectionTemplateSection.create({
      data: TenantPrisma.createData(tenantId, {
        templateId,
        title: dto.title,
        description: dto.description ?? null,
        position: nextPosition,
      }),
    });
  }

  async updateSection(
    tenantId: string,
    templateId: string,
    sectionId: string,
    dto: UpdateInspectionTemplateSectionDto,
  ) {
    await this.ensureSectionBelongsToTemplate(tenantId, templateId, sectionId);

    const result = await this.prisma.inspectionTemplateSection.updateMany({
      where: TenantPrisma.where(tenantId, { id: sectionId, templateId }),
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inspection template section not found');
    }

    return this.prisma.inspectionTemplateSection.findFirst({
      where: TenantPrisma.where(tenantId, { id: sectionId, templateId }),
    });
  }

  async deleteSection(tenantId: string, templateId: string, sectionId: string) {
    await this.ensureSectionBelongsToTemplate(tenantId, templateId, sectionId);

    await this.prisma.inspectionTemplateSection.deleteMany({
      where: TenantPrisma.where(tenantId, { id: sectionId, templateId }),
    });

    return { success: true };
  }

  async reorderSections(
    tenantId: string,
    templateId: string,
    items: ReorderEntitiesDto['items'],
  ) {
    await this.ensureTemplateExists(tenantId, templateId);
    const normalized = this.normalizeReorderItems(items);

    const existing = await this.prisma.inspectionTemplateSection.findMany({
      where: TenantPrisma.where(tenantId, { templateId }),
      select: { id: true },
    });

    this.validateReorderPayload(
      existing,
      normalized,
      'Inspection template section',
    );

    await this.prisma.$transaction(
      normalized.map((item) =>
        this.prisma.inspectionTemplateSection.updateMany({
          where: TenantPrisma.where(tenantId, { id: item.id, templateId }),
          data: { position: item.position },
        }),
      ),
    );

    return { success: true };
  }

  async createItem(
    tenantId: string,
    sectionId: string,
    dto: CreateInspectionTemplateItemDto,
  ) {
    await this.ensureSectionExists(tenantId, sectionId);

    const nextPosition =
      dto.position ??
      (await this.prisma.inspectionTemplateItem.count({
        where: TenantPrisma.where(tenantId, { sectionId }),
      }));

    return this.prisma.inspectionTemplateItem.create({
      data: TenantPrisma.createData(tenantId, {
        sectionId,
        title: dto.title,
        description: dto.description ?? null,
        position: nextPosition,
      }),
    });
  }

  async updateItem(
    tenantId: string,
    itemId: string,
    dto: UpdateInspectionTemplateItemDto,
  ) {
    await this.ensureItemExists(tenantId, itemId);

    const result = await this.prisma.inspectionTemplateItem.updateMany({
      where: TenantPrisma.where(tenantId, { id: itemId }),
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inspection template item not found');
    }

    return this.prisma.inspectionTemplateItem.findFirst({
      where: TenantPrisma.where(tenantId, { id: itemId }),
    });
  }

  async deleteItem(tenantId: string, itemId: string) {
    await this.ensureItemExists(tenantId, itemId);

    await this.prisma.inspectionTemplateItem.deleteMany({
      where: TenantPrisma.where(tenantId, { id: itemId }),
    });

    return { success: true };
  }

  async reorderItems(
    tenantId: string,
    sectionId: string,
    items: ReorderEntitiesDto['items'],
  ) {
    await this.ensureSectionExists(tenantId, sectionId);
    const normalized = this.normalizeReorderItems(items);

    const existing = await this.prisma.inspectionTemplateItem.findMany({
      where: TenantPrisma.where(tenantId, { sectionId }),
      select: { id: true },
    });

    this.validateReorderPayload(
      existing,
      normalized,
      'Inspection template item',
    );

    await this.prisma.$transaction(
      normalized.map((item) =>
        this.prisma.inspectionTemplateItem.updateMany({
          where: TenantPrisma.where(tenantId, { id: item.id, sectionId }),
          data: { position: item.position },
        }),
      ),
    );

    return { success: true };
  }

  private resolveArchivedFilter(archived?: 'true' | 'false' | 'all') {
    if (archived === 'all') return {};
    if (archived === 'true') return { isArchived: true };
    return { isArchived: false };
  }

  private async ensureTemplateExists(tenantId: string, id: string) {
    const template = await this.prisma.inspectionTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });

    if (!template) {
      throw new NotFoundException('Inspection template not found');
    }

    return template;
  }

  private async ensureSectionExists(tenantId: string, id: string) {
    const section = await this.prisma.inspectionTemplateSection.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, templateId: true },
    });

    if (!section) {
      throw new NotFoundException('Inspection template section not found');
    }

    return section;
  }

  private async ensureSectionBelongsToTemplate(
    tenantId: string,
    templateId: string,
    sectionId: string,
  ) {
    const section = await this.prisma.inspectionTemplateSection.findFirst({
      where: TenantPrisma.where(tenantId, { id: sectionId, templateId }),
      select: { id: true },
    });

    if (!section) {
      throw new NotFoundException('Inspection template section not found');
    }
  }

  private async ensureItemExists(tenantId: string, itemId: string) {
    const item = await this.prisma.inspectionTemplateItem.findFirst({
      where: TenantPrisma.where(tenantId, { id: itemId }),
      select: { id: true },
    });

    if (!item) {
      throw new NotFoundException('Inspection template item not found');
    }
  }

  private normalizeReorderItems(items: ReorderEntitiesDto['items']) {
    const normalized = items.map((item) => ({
      id: item.id.trim(),
      position: item.position,
    }));

    const uniqueIds = new Set(normalized.map((item) => item.id));
    if (uniqueIds.size !== normalized.length) {
      throw new ConflictException('Reorder payload contains duplicate ids');
    }

    const uniquePositions = new Set(normalized.map((item) => item.position));
    if (uniquePositions.size !== normalized.length) {
      throw new ConflictException(
        'Reorder payload contains duplicate positions',
      );
    }

    if (normalized.some((item) => !item.id)) {
      throw new ConflictException('Reorder payload contains empty ids');
    }

    return normalized;
  }

  private validateReorderPayload(
    existing: Array<{ id: string }>,
    normalized: Array<Pick<ReorderEntityPositionDto, 'id' | 'position'>>,
    label: string,
  ) {
    if (existing.length !== normalized.length) {
      throw new ConflictException(
        'Reorder payload must include all ids exactly once',
      );
    }

    const existingIds = new Set(existing.map((item) => item.id));
    for (const item of normalized) {
      if (!existingIds.has(item.id)) {
        throw new NotFoundException(`${label} not found: ${item.id}`);
      }
    }
  }
}
