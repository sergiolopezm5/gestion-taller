import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, PushKind } from '@prisma/client';
import { normalizeTags } from '../common/utils/tags.util';
import {
  decimalMinZero,
  requireDecimal,
  toDecimal,
} from '../common/utils/decimal.util';
import {
  assertPercentRange,
  assertXorValues,
} from '../inventory/lib/inventory-stock.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { PushService } from '../push/push.service';
import { WorkOrderTagColorKey } from '../work-orders/dto/update-work-order-tags.dto';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { assertWorkOrderEditable } from '../work-orders/lib/work-order-edit-guard';
import { ApplyServiceTemplateDto } from './dto/apply-service-template.dto';
import { CreateWorkOrderLaborDto } from './dto/create-work-order-labor.dto';
import { CreateWorkOrderServiceLaborDto } from './dto/create-work-order-service-labor.dto';
import { CreateWorkOrderServiceDto } from './dto/create-work-order-service.dto';
import { UpdateWorkOrderLaborDto } from './dto/update-work-order-labor.dto';
import { ReorderWorkOrderServicesDto } from './dto/reorder-work-order-services.dto';
import { SaveServiceAsTemplateDto } from './dto/save-service-as-template.dto';
import { UpdateWorkOrderServiceLaborDto } from './dto/update-work-order-service-labor.dto';
import { UpdateWorkOrderServiceDto } from './dto/update-work-order-service.dto';
import {
  findDefaultService,
  isEmptyDefault,
  resolveLineServiceId,
} from './lib/default-service';

export type MoveLinesTo = 'default' | 'general';

/** Nombre de una M.O. que se crea sin nombre (API, asistente o la línea nueva de la interfaz). */
export const DEFAULT_LABOR_NAME = 'Mano de obra';

export const DEFAULT_SERVICE_NOT_DELETABLE_MESSAGE =
  'El servicio principal no se puede borrar';

@Injectable()
export class WorkOrderServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workOrderTimeMetrics: WorkOrderTimeMetricsService,
    // Opcional: los specs que construyen el servicio a mano no lo pasan (sin él no hay avisos).
    @Optional() private readonly push?: PushService,
  ) {}

  /** Aviso al mecánico al que se asigna una mano de obra (solo si cambia y no es null). */
  private notifyLaborAssignment(
    tenantId: string,
    workOrderId: string,
    before: string | null,
    after: string | null | undefined,
  ) {
    if (!after || after === before) return;
    this.push?.enqueue({
      tenantId,
      kind: PushKind.MECHANIC_ASSIGNMENT,
      recipientUserIds: [after],
      target: { workOrderId },
    });
  }

  async listServices(tenantId: string, workOrderId: string) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    return this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /**
   * `options` es interno (no está en el DTO ni en el endpoint): lo usa el asistente de voz para
   * enlazar la plantilla sin copiar sus labores ni sus piezas (eso es "aplicar plantilla").
   */
  async createService(
    tenantId: string,
    workOrderId: string,
    dto: CreateWorkOrderServiceDto,
    options: { serviceTemplateId?: string } = {},
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);

    return this.prisma.$transaction(async (tx) => {
      const principal = await findDefaultService(tx, tenantId, workOrderId);

      // Principal sin usar: se rellena en vez de crear un segundo servicio (D-336).
      if (
        principal &&
        (await isEmptyDefault(tx, tenantId, workOrderId, principal))
      ) {
        await tx.workOrderService.updateMany({
          where: TenantPrisma.where(tenantId, {
            id: principal.id,
            workOrderId,
          }),
          data: {
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            note: dto.note?.trim() || null,
            tags: normalizeTags(dto.tags),
            estimatedMinutes: dto.estimatedMinutes ?? 0,
            ...(options.serviceTemplateId
              ? { serviceTemplateId: options.serviceTemplateId }
              : {}),
          },
        });
        await this.workOrderTimeMetrics.recalculateForWorkOrder(
          tenantId,
          workOrderId,
          tx,
        );
        return tx.workOrderService.findFirstOrThrow({
          where: TenantPrisma.where(tenantId, {
            id: principal.id,
            workOrderId,
          }),
        });
      }

      const nextPosition =
        dto.position ??
        (await tx.workOrderService.count({
          where: TenantPrisma.where(tenantId, { workOrderId }),
        }));

      const service = await tx.workOrderService.create({
        data: TenantPrisma.createData(tenantId, {
          workOrderId,
          name: dto.name.trim(),
          // Una OT sin servicios (no debería ocurrir tras T-0054) nace con su principal.
          isDefault: !principal,
          description: dto.description?.trim() || null,
          note: dto.note?.trim() || null,
          position: nextPosition,
          tags: normalizeTags(dto.tags),
          estimatedMinutes: dto.estimatedMinutes ?? 0,
          ...(options.serviceTemplateId
            ? { serviceTemplateId: options.serviceTemplateId }
            : {}),
        }),
      });

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        workOrderId,
        tx,
      );
      return service;
    });
  }

  /**
   * Devuelve al principal el estado vacío que tenía antes de que un alta (asistente) lo rellenara.
   * Existe porque el principal no se puede borrar: es el «deshacer» de `createService`.
   */
  async restoreDefaultService(
    tenantId: string,
    workOrderId: string,
    snapshot: {
      id: string;
      name: string;
      description: string | null;
      note: string | null;
      tags: string[];
      serviceTemplateId: string | null;
      estimatedMinutes: number;
    },
  ) {
    await this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, workOrderId);
      await tx.workOrderService.updateMany({
        where: TenantPrisma.where(tenantId, {
          id: snapshot.id,
          workOrderId,
          isDefault: true,
        }),
        data: {
          name: snapshot.name,
          description: snapshot.description,
          note: snapshot.note,
          tags: snapshot.tags,
          serviceTemplateId: snapshot.serviceTemplateId,
          estimatedMinutes: snapshot.estimatedMinutes,
        },
      });
      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        workOrderId,
        tx,
      );
    });
  }

  async applyTemplate(
    tenantId: string,
    workOrderId: string,
    dto: ApplyServiceTemplateDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const txDb = tx as any;
      await assertWorkOrderEditable(tx, tenantId, workOrderId);

      const template = await txDb.serviceTemplate.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.templateId }),
        include: {
          labors: { orderBy: [{ createdAt: 'asc' }] },
          parts: { orderBy: [{ createdAt: 'asc' }] },
        },
      });

      if (!template) {
        throw new NotFoundException('Service template not found');
      }

      if (template.isArchived) {
        throw new BadRequestException('Archived template cannot be applied');
      }

      const estimatedMinutes = template.labors.reduce(
        (sum, labor) => sum + (labor.estimatedMinutes ?? 0),
        0,
      );
      const principal = await findDefaultService(tx, tenantId, workOrderId);

      // Principal sin usar: la plantilla lo rellena en vez de crear un segundo servicio (D-336).
      let createdService: { id: string };
      if (
        principal &&
        (await isEmptyDefault(tx, tenantId, workOrderId, principal))
      ) {
        await tx.workOrderService.updateMany({
          where: TenantPrisma.where(tenantId, {
            id: principal.id,
            workOrderId,
          }),
          data: {
            name: template.name,
            description: template.description,
            status: 'DRAFT',
            serviceTemplateId: template.id,
            estimatedMinutes,
          },
        });
        createdService = { id: principal.id };
      } else {
        const position = await tx.workOrderService.count({
          where: TenantPrisma.where(tenantId, { workOrderId }),
        });
        createdService = await tx.workOrderService.create({
          data: TenantPrisma.createData(tenantId, {
            workOrderId,
            name: template.name,
            isDefault: !principal,
            description: template.description,
            note: null,
            status: 'DRAFT',
            serviceTemplateId: template.id,
            tags: [],
            position,
            estimatedMinutes,
          }),
        });
      }

      for (const [index, labor] of template.labors.entries()) {
        const laborPricing = this.resolveLaborPricing({
          billedMinutes: labor.billedMinutes,
          rateSnapshot: labor.rateSnapshot,
          discountPercent: labor.discountPercent,
          discountAmount:
            labor.discountPercent !== null ? null : labor.discountAmount,
        });
        await tx.workOrderServiceLabor.create({
          data: TenantPrisma.createData(tenantId, {
            workOrderId,
            serviceId: createdService.id,
            position: index,
            mechanicId: null,
            name: labor.name,
            description: labor.description,
            status: 'PENDING',
            tags: [],
            tagColors: {},
            estimatedMinutes: labor.estimatedMinutes,
            billedMinutes: labor.billedMinutes,
            rateSnapshot: labor.rateSnapshot,
            discountPercent: laborPricing.discountPercent,
            discountAmount: laborPricing.discountAmount,
            subtotalSnapshot: laborPricing.subtotal,
          }),
        });
      }

      const allowNegativeStock = await this.getAllowNegativeStock(tenantId, tx);

      for (const [index, part] of template.parts.entries()) {
        const partPricing = this.resolveTemplatePartPricing({
          quantity: part.quantity,
          unitPriceSnapshot: part.unitPriceSnapshot,
          discountAmount: part.discountAmount,
        });
        const baseData = {
          workOrderId,
          serviceId: createdService.id,
          laborId: null,
          position: index,
          quantity: part.quantity,
          unitPriceSnapshot: part.unitPriceSnapshot,
          discountAmount: partPricing.discountAmount,
          subtotalSnapshot: partPricing.subtotal,
          saleUnitPriceSnapshot: part.unitPriceSnapshot,
          saleDiscountPercent: partPricing.discountPercent,
          saleDiscountAmount: partPricing.discountAmount,
          tags: [],
          tagColors: {},
        };

        if (part.isPlaceholder || !part.inventoryItemId) {
          await tx.workOrderPart.create({
            data: TenantPrisma.createData(tenantId, {
              ...baseData,
              isPlaceholder: true,
              placeholderLabel: part.placeholderLabel ?? part.nameSnapshot,
              placeholderCategory: part.placeholderCategory,
              placeholderRequired: part.placeholderRequired,
              inventoryItemId: null,
              inventoryMovementId: null,
              stockEffect: 'NONE',
              nameSnapshot: part.nameSnapshot,
              referenceSnapshot: part.referenceSnapshot,
              unit: part.unit,
            }),
          });
          continue;
        }

        const inventoryItem = await tx.inventoryItem.findFirst({
          where: TenantPrisma.where(tenantId, { id: part.inventoryItemId }),
          include: {
            material: {
              select: { id: true, sku: true, name: true, unit: true },
            },
          },
        });

        if (!inventoryItem) {
          throw new NotFoundException('Inventory item not found');
        }

        const quantity = requireDecimal(part.quantity, 'quantity');
        const currentOnHand = requireDecimal(inventoryItem.onHand, 'onHand');
        const nextOnHand = currentOnHand.minus(quantity);

        if (!allowNegativeStock && nextOnHand.lessThan(0)) {
          throw new BadRequestException(
            'Not enough stock to apply this template',
          );
        }

        await tx.inventoryItem.update({
          where: { id: inventoryItem.id },
          data: { onHand: nextOnHand },
        });

        const movement = await tx.inventoryMovement.create({
          data: TenantPrisma.createData(tenantId, {
            materialId: inventoryItem.materialId,
            inventoryItemId: inventoryItem.id,
            reason: 'WORKORDER_CONSUME',
            deltaOnHand: quantity.negated(),
            deltaReserved: new Prisma.Decimal(0),
            note: `WO ${workOrderId} apply template ${template.id}`,
          }),
        });

        await tx.workOrderPart.create({
          data: TenantPrisma.createData(tenantId, {
            ...baseData,
            isPlaceholder: false,
            placeholderLabel: null,
            placeholderCategory: null,
            placeholderRequired: true,
            inventoryItemId: inventoryItem.id,
            inventoryMovementId: movement.id,
            stockEffect: 'CONSUME',
            nameSnapshot: inventoryItem.material.name,
            referenceSnapshot: inventoryItem.material.sku ?? null,
            unit: inventoryItem.material.unit ?? null,
          }),
        });
      }

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        workOrderId,
        tx,
      );
      return { serviceId: createdService.id };
    });
  }

  async saveAsTemplate(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    dto: SaveServiceAsTemplateDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const txDb = tx as any;
      await this.ensureServiceBelongsToWorkOrder(
        tenantId,
        workOrderId,
        serviceId,
        tx,
      );

      const workOrderService = await tx.workOrderService.findFirst({
        where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
        select: { id: true, name: true, description: true },
      });

      if (!workOrderService) {
        throw new NotFoundException('Work order service not found');
      }

      const [labors, parts] = await Promise.all([
        tx.workOrderServiceLabor.findMany({
          where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        }),
        tx.workOrderPart.findMany({
          where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        }),
      ]);

      const template = await txDb.serviceTemplate.create({
        data: TenantPrisma.createData(tenantId, {
          name: dto.name?.trim() || workOrderService.name,
          description:
            dto.description !== undefined
              ? dto.description?.trim() || null
              : workOrderService.description,
          isArchived: false,
          archivedAt: null,
        }),
      });

      if (labors.length > 0) {
        await txDb.serviceTemplateLabor.createMany({
          data: labors.map((labor) =>
            TenantPrisma.createData(tenantId, {
              templateId: template.id,
              name: labor.name,
              description: labor.description,
              estimatedMinutes: labor.estimatedMinutes,
              billedMinutes: labor.billedMinutes,
              rateSnapshot: labor.rateSnapshot,
              discountPercent: labor.discountPercent,
              discountAmount: labor.discountAmount,
            }),
          ),
        });
      }

      if (parts.length > 0) {
        await txDb.serviceTemplatePart.createMany({
          data: (parts as any[]).map((part) => {
            const manualAsPlaceholder =
              !part.isPlaceholder && !part.inventoryItemId;
            return TenantPrisma.createData(tenantId, {
              templateId: template.id,
              isPlaceholder: part.isPlaceholder || manualAsPlaceholder,
              inventoryItemId:
                part.isPlaceholder || manualAsPlaceholder
                  ? null
                  : part.inventoryItemId,
              placeholderLabel:
                part.isPlaceholder || manualAsPlaceholder
                  ? (part.placeholderLabel ?? part.nameSnapshot)
                  : null,
              placeholderCategory:
                part.isPlaceholder && !manualAsPlaceholder
                  ? part.placeholderCategory
                  : null,
              placeholderRequired:
                part.isPlaceholder && !manualAsPlaceholder
                  ? part.placeholderRequired
                  : true,
              nameSnapshot: part.nameSnapshot,
              referenceSnapshot: part.referenceSnapshot,
              quantity: part.quantity,
              unit: part.unit,
              unitPriceSnapshot: part.unitPriceSnapshot,
              discountAmount: part.discountAmount,
            });
          }),
        });
      }

      return { templateId: template.id };
    });
  }

  async updateService(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    dto: UpdateWorkOrderServiceDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    const current = await this.prisma.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      select: { id: true, isDefault: true },
    });
    if (!current) throw new NotFoundException('Work order service not found');
    if (
      dto.name !== undefined &&
      dto.name.trim() === '' &&
      !current.isDefault
    ) {
      throw new BadRequestException(
        'Solo el servicio principal puede quedarse sin nombre',
      );
    }

    await this.prisma.workOrderService.updateMany({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.note !== undefined ? { note: dto.note?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.tags !== undefined ? { tags: normalizeTags(dto.tags) } : {}),
        ...(dto.estimatedMinutes !== undefined
          ? { estimatedMinutes: dto.estimatedMinutes }
          : {}),
      },
    });

    if (dto.estimatedMinutes !== undefined) {
      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        workOrderId,
      );
    }

    return this.prisma.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
    });
  }

  /**
   * Borra un servicio sin perder sus líneas: M.O. y material (las piezas siguen a su M.O.) pasan al
   * principal (`default`) o a «General de la OT» (`general`, solo con 2 o más servicios restantes);
   * los fichajes van siempre al principal. Si tras borrar queda un único servicio, lo de General
   * pasa también a él. El principal no se puede borrar.
   */
  async deleteService(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    moveLinesTo: MoveLinesTo = 'default',
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, workOrderId);

      const service = await tx.workOrderService.findFirst({
        where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
        select: { id: true, isDefault: true },
      });
      if (!service) throw new NotFoundException('Work order service not found');

      const principal = await findDefaultService(tx, tenantId, workOrderId);
      if (!principal || service.isDefault || principal.id === service.id) {
        throw new ConflictException(DEFAULT_SERVICE_NOT_DELETABLE_MESSAGE);
      }

      const remaining =
        (await tx.workOrderService.count({
          where: TenantPrisma.where(tenantId, { workOrderId }),
        })) - 1;
      // Con un único servicio restante no hay «General»: todo va al principal.
      const targetId =
        moveLinesTo === 'general' && remaining >= 2 ? null : principal.id;

      await this.moveLines(tx, tenantId, workOrderId, { serviceId }, targetId);
      await tx.timeEntry.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          workOrderServiceId: serviceId,
        }),
        data: { workOrderServiceId: principal.id },
      });

      const result = await tx.workOrderService.deleteMany({
        where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      });
      if (result.count === 0)
        throw new NotFoundException('Work order service not found');

      if (remaining === 1) {
        await this.moveLines(
          tx,
          tenantId,
          workOrderId,
          { serviceId: null },
          principal.id,
        );
      }

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        workOrderId,
        tx,
      );
      return { success: true };
    });
  }

  /** Mueve M.O. y material de un ámbito a otro, colocándolos al final del destino. */
  private async moveLines(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    from: { serviceId: string | null },
    toServiceId: string | null,
  ) {
    if (from.serviceId === toServiceId) return;

    const labors = await tx.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        serviceId: from.serviceId,
      }),
      select: { id: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    let laborPosition = await this.countLaborsInScope(
      tenantId,
      workOrderId,
      toServiceId,
      tx,
    );
    for (const labor of labors) {
      await tx.workOrderServiceLabor.updateMany({
        where: TenantPrisma.where(tenantId, { id: labor.id, workOrderId }),
        data: { serviceId: toServiceId, position: laborPosition++ },
      });
    }

    const parts = await tx.workOrderPart.findMany({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        serviceId: from.serviceId,
      }),
      select: { id: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    let partPosition = await tx.workOrderPart.count({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        serviceId: toServiceId,
      }),
    });
    for (const part of parts) {
      await tx.workOrderPart.updateMany({
        where: TenantPrisma.where(tenantId, { id: part.id, workOrderId }),
        data: { serviceId: toServiceId, position: partPosition++ },
      });
    }
  }

  async reorderServices(
    tenantId: string,
    workOrderId: string,
    orderedIds: ReorderWorkOrderServicesDto['orderedIds'],
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    const cleanIds = Array.from(
      new Set(orderedIds.map((value) => value.trim()).filter(Boolean)),
    );

    const existing = await this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      select: { id: true, position: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });

    if (existing.length === 0) return { success: true };
    if (cleanIds.length !== existing.length) {
      throw new ConflictException(
        'Ordered ids must include all services exactly once',
      );
    }

    const existingIds = new Set(existing.map((item) => item.id));
    for (const id of cleanIds) {
      if (!existingIds.has(id)) {
        throw new NotFoundException(`Work order service not found: ${id}`);
      }
    }

    await this.prisma.$transaction(
      cleanIds.map((id, index) =>
        this.prisma.workOrderService.updateMany({
          where: TenantPrisma.where(tenantId, { id, workOrderId }),
          data: { position: index },
        }),
      ),
    );

    return { success: true };
  }

  async listLabors(tenantId: string, workOrderId: string, serviceId: string) {
    await this.ensureServiceBelongsToWorkOrder(
      tenantId,
      workOrderId,
      serviceId,
    );

    return this.prisma.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
      include: this.laborInclude(),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async listWorkOrderLabors(tenantId: string, workOrderId: string) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    return this.prisma.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      include: this.laborInclude(),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createLabor(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    dto: CreateWorkOrderServiceLaborDto,
  ) {
    return this.createWorkOrderLabor(tenantId, workOrderId, {
      ...dto,
      serviceId,
    });
  }

  async createWorkOrderLabor(
    tenantId: string,
    workOrderId: string,
    dto: CreateWorkOrderLaborDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    if (dto.mechanicId) {
      await this.ensureMechanicExistsInTenant(tenantId, dto.mechanicId);
    }

    return this.prisma
      .$transaction(async (tx) => {
        // Sin servicio: con 1 servicio va al principal; con 2 o más queda en «General de la OT».
        const serviceId = await resolveLineServiceId(
          tx,
          tenantId,
          workOrderId,
          dto.serviceId,
        );
        const nextPosition =
          dto.position ??
          (await this.countLaborsInScope(tenantId, workOrderId, serviceId, tx));

        const tags = normalizeTags(dto.tags);
        const tagColors = this.normalizeTagColorsMap(dto.tagColors, tags);
        const laborPricing = this.resolveLaborPricing({
          billedMinutes: dto.billedMinutes,
          rateSnapshot: dto.rateSnapshot,
          discountPercent: dto.discountPercent,
          discountAmount: dto.discountAmount,
        });

        return tx.workOrderServiceLabor.create({
          data: TenantPrisma.createData(tenantId, {
            workOrderId,
            serviceId,
            position: nextPosition,
            mechanicId: dto.mechanicId ?? null,
            // Sin nombre: «Mano de obra», que el taller puede cambiar después.
            name: dto.name?.trim() || DEFAULT_LABOR_NAME,
            description: dto.description?.trim() || null,
            status: dto.status ?? 'PENDING',
            tags,
            tagColors,
            estimatedMinutes: dto.estimatedMinutes ?? null,
            billedMinutes: dto.billedMinutes ?? null,
            rateSnapshot: toDecimal(dto.rateSnapshot),
            discountPercent: laborPricing.discountPercent,
            discountAmount: laborPricing.discountAmount,
            subtotalSnapshot: laborPricing.subtotal,
          }),
          include: this.laborInclude(),
        });
      })
      .then(async (labor) => {
        this.notifyLaborAssignment(
          tenantId,
          workOrderId,
          null,
          labor.mechanicId,
        );
        await this.workOrderTimeMetrics.recalculateForWorkOrder(
          tenantId,
          workOrderId,
        );
        return labor;
      });
  }

  async updateLabor(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
    dto: UpdateWorkOrderServiceLaborDto,
  ) {
    await this.ensureLaborBelongsToServiceAndWorkOrder(
      tenantId,
      workOrderId,
      serviceId,
      laborId,
    );
    return this.updateWorkOrderLabor(tenantId, workOrderId, laborId, {
      ...dto,
      serviceId,
    });
  }

  async updateWorkOrderLabor(
    tenantId: string,
    workOrderId: string,
    laborId: string,
    dto: UpdateWorkOrderLaborDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    const currentLabor = await this.ensureLaborBelongsToWorkOrder(
      tenantId,
      workOrderId,
      laborId,
    );

    // `serviceId` nulo con un único servicio no deja la línea en «General»: va al principal.
    const nextServiceId =
      dto.serviceId !== undefined
        ? await resolveLineServiceId(
            this.prisma,
            tenantId,
            workOrderId,
            dto.serviceId,
          )
        : currentLabor.serviceId;
    if (dto.mechanicId) {
      await this.ensureMechanicExistsInTenant(tenantId, dto.mechanicId);
    }

    const nextTags =
      dto.tags !== undefined ? normalizeTags(dto.tags) : undefined;
    const resolvedTags = nextTags ?? currentLabor.tags ?? [];
    const nextTagColors =
      dto.tagColors !== undefined || dto.tags !== undefined
        ? this.normalizeTagColorsMap(
            dto.tagColors !== undefined
              ? dto.tagColors
              : this.normalizeTagColorsMap(
                  currentLabor.tagColors,
                  currentLabor.tags ?? [],
                ),
            resolvedTags,
          )
        : undefined;

    const hasScopeChange = nextServiceId !== currentLabor.serviceId;
    const nextPosition = hasScopeChange
      ? await this.countLaborsInScope(tenantId, workOrderId, nextServiceId)
      : (dto.position ?? currentLabor.position);

    const shouldRecalculateSubtotal =
      dto.billedMinutes !== undefined ||
      dto.rateSnapshot !== undefined ||
      dto.discountPercent !== undefined ||
      dto.discountAmount !== undefined;
    const nextBilledMinutes =
      dto.billedMinutes !== undefined
        ? dto.billedMinutes
        : currentLabor.billedMinutes;
    const nextRateSnapshot =
      dto.rateSnapshot !== undefined
        ? dto.rateSnapshot
        : currentLabor.rateSnapshot;
    const nextDiscountPercent =
      dto.discountPercent !== undefined
        ? dto.discountPercent
        : dto.discountAmount !== undefined
          ? null
          : currentLabor.discountPercent;
    const nextDiscountAmount =
      dto.discountAmount !== undefined
        ? dto.discountAmount
        : dto.discountPercent !== undefined
          ? null
          : currentLabor.discountPercent !== null
            ? null
            : currentLabor.discountAmount;
    const laborPricing = shouldRecalculateSubtotal
      ? this.resolveLaborPricing({
          billedMinutes: nextBilledMinutes,
          rateSnapshot: nextRateSnapshot,
          discountPercent: nextDiscountPercent,
          discountAmount: nextDiscountAmount,
        })
      : null;

    const laborUpdate = {
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId }),
      data: {
        ...(dto.serviceId !== undefined ? { serviceId: nextServiceId } : {}),
        ...(dto.mechanicId !== undefined
          ? { mechanicId: dto.mechanicId || null }
          : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.position !== undefined || hasScopeChange
          ? { position: nextPosition }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(nextTags !== undefined ? { tags: nextTags } : {}),
        ...(nextTagColors !== undefined ? { tagColors: nextTagColors } : {}),
        ...(dto.estimatedMinutes !== undefined
          ? { estimatedMinutes: dto.estimatedMinutes ?? null }
          : {}),
        ...(dto.billedMinutes !== undefined
          ? { billedMinutes: dto.billedMinutes ?? null }
          : {}),
        ...(dto.rateSnapshot !== undefined
          ? { rateSnapshot: toDecimal(dto.rateSnapshot) }
          : {}),
        ...(laborPricing
          ? {
              discountPercent: laborPricing.discountPercent,
              discountAmount: laborPricing.discountAmount,
            }
          : {}),
        ...(shouldRecalculateSubtotal
          ? {
              subtotalSnapshot: laborPricing?.subtotal ?? null,
            }
          : {}),
      },
    };

    if (hasScopeChange) {
      // El material ligado a la M.O. la sigue: si no, quedaría en un servicio distinto al suyo.
      await this.prisma.$transaction(async (tx) => {
        await tx.workOrderServiceLabor.updateMany(laborUpdate);
        const linked = await tx.workOrderPart.findMany({
          where: TenantPrisma.where(tenantId, { workOrderId, laborId }),
          select: { id: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        });
        let partPosition = await tx.workOrderPart.count({
          where: TenantPrisma.where(tenantId, {
            workOrderId,
            serviceId: nextServiceId,
          }),
        });
        for (const part of linked) {
          await tx.workOrderPart.updateMany({
            where: TenantPrisma.where(tenantId, { id: part.id, workOrderId }),
            data: { serviceId: nextServiceId, position: partPosition++ },
          });
        }
      });
    } else {
      await this.prisma.workOrderServiceLabor.updateMany(laborUpdate);
    }

    if (dto.mechanicId !== undefined)
      this.notifyLaborAssignment(
        tenantId,
        workOrderId,
        currentLabor.mechanicId,
        dto.mechanicId || null,
      );
    await this.workOrderTimeMetrics.recalculateForWorkOrder(
      tenantId,
      workOrderId,
    );

    return this.prisma.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId }),
      include: this.laborInclude(),
    });
  }

  async deleteLabor(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
  ) {
    await this.ensureLaborBelongsToServiceAndWorkOrder(
      tenantId,
      workOrderId,
      serviceId,
      laborId,
    );
    return this.deleteWorkOrderLabor(tenantId, workOrderId, laborId);
  }

  async deleteWorkOrderLabor(
    tenantId: string,
    workOrderId: string,
    laborId: string,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    await this.ensureLaborBelongsToWorkOrder(tenantId, workOrderId, laborId);

    const partsCount = await this.prisma.workOrderPart.count({
      where: TenantPrisma.where(tenantId, { workOrderId, laborId }),
    });

    if (partsCount > 0) {
      throw new ConflictException('Cannot delete labor with associated parts');
    }

    const result = await this.prisma.workOrderServiceLabor.deleteMany({
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId }),
    });

    if (result.count === 0) {
      throw new NotFoundException('Work order service labor not found');
    }

    await this.workOrderTimeMetrics.recalculateForWorkOrder(
      tenantId,
      workOrderId,
    );
    return { success: true };
  }

  async reorderLabors(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    orderedIds: string[],
  ) {
    return this.reorderWorkOrderLabors(
      tenantId,
      workOrderId,
      serviceId,
      orderedIds,
    );
  }

  async reorderWorkOrderLabors(
    tenantId: string,
    workOrderId: string,
    serviceId: string | null,
    orderedIds: string[],
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    if (serviceId) {
      await this.ensureServiceBelongsToWorkOrder(
        tenantId,
        workOrderId,
        serviceId,
      );
    } else {
      await this.ensureWorkOrderExists(tenantId, workOrderId);
    }
    const cleanIds = Array.from(
      new Set(orderedIds.map((value) => value.trim()).filter(Boolean)),
    );

    const existing = await this.prisma.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
      select: { id: true, position: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });

    if (existing.length === 0) return { success: true };
    if (cleanIds.length !== existing.length) {
      throw new ConflictException(
        'Ordered ids must include all service labors exactly once',
      );
    }

    const existingIds = new Set(existing.map((item) => item.id));
    for (const id of cleanIds) {
      if (!existingIds.has(id)) {
        throw new NotFoundException(
          `Work order service labor not found: ${id}`,
        );
      }
    }

    await this.prisma.$transaction(
      cleanIds.map((id, index) =>
        this.prisma.workOrderServiceLabor.updateMany({
          where: TenantPrisma.where(tenantId, { id, workOrderId, serviceId }),
          data: { position: index },
        }),
      ),
    );

    return { success: true };
  }

  private async ensureWorkOrderExists(
    tenantId: string,
    workOrderId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });

    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }

  private async ensureServiceBelongsToWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    await this.ensureWorkOrderExists(tenantId, workOrderId, tx);

    const service = await db.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      select: { id: true },
    });

    if (!service) throw new NotFoundException('Work order service not found');
    return service;
  }

  private async ensureLaborBelongsToServiceAndWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    await this.ensureServiceBelongsToWorkOrder(
      tenantId,
      workOrderId,
      serviceId,
      tx,
    );

    const labor = await db.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: laborId,
        workOrderId,
        serviceId,
      }),
      select: { id: true },
    });

    if (!labor)
      throw new NotFoundException('Work order service labor not found');
    return labor;
  }

  private async ensureLaborBelongsToWorkOrder(
    tenantId: string,
    workOrderId: string,
    laborId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    await this.ensureWorkOrderExists(tenantId, workOrderId, tx);

    const labor = await db.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: laborId,
        workOrderId,
      }),
      select: {
        id: true,
        serviceId: true,
        mechanicId: true,
        position: true,
        tags: true,
        tagColors: true,
        billedMinutes: true,
        rateSnapshot: true,
        discountPercent: true,
        discountAmount: true,
      },
    });

    if (!labor)
      throw new NotFoundException('Work order service labor not found');
    return labor;
  }

  private async ensureMechanicExistsInTenant(
    tenantId: string,
    mechanicId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const user = await db.user.findFirst({
      where: TenantPrisma.where(tenantId, { id: mechanicId }),
      select: { id: true },
    });

    if (!user) throw new NotFoundException('Mechanic not found');
    return user;
  }

  private async getAllowNegativeStock(
    tenantId: string,
    tx: Prisma.TransactionClient,
  ) {
    const settings = await tx.tenantSettings.findUnique({
      where: { tenantId },
      select: { allowNegativeStock: true },
    });

    return settings?.allowNegativeStock ?? false;
  }

  private laborInclude() {
    return {
      service: {
        select: {
          id: true,
          name: true,
          isDefault: true,
          position: true,
          status: true,
        },
      },
    };
  }

  private async countLaborsInScope(
    tenantId: string,
    workOrderId: string,
    serviceId: string | null,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    return db.workOrderServiceLabor.count({
      where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
    });
  }

  private resolveLaborPricing({
    billedMinutes,
    rateSnapshot,
    discountPercent,
    discountAmount,
  }: {
    billedMinutes: number | null | undefined;
    rateSnapshot: Prisma.Decimal | string | number | null | undefined;
    discountPercent: Prisma.Decimal | string | number | null | undefined;
    discountAmount: Prisma.Decimal | string | number | null | undefined;
  }) {
    assertPercentRange(discountPercent, 'discountPercent');
    assertXorValues(
      discountPercent,
      discountAmount,
      'discountPercent',
      'discountAmount',
    );

    const rate = toDecimal(rateSnapshot);
    if (!rate || billedMinutes === null || billedMinutes === undefined) {
      return {
        discountPercent: toDecimal(discountPercent),
        discountAmount: toDecimal(discountAmount) ?? new Prisma.Decimal(0),
        subtotal: null,
      };
    }

    const hours = new Prisma.Decimal(billedMinutes).div(60);
    const base = hours.mul(rate);
    let percent = toDecimal(discountPercent);

    if (!percent && discountAmount !== null && discountAmount !== undefined) {
      const legacyAmount = toDecimal(discountAmount) ?? new Prisma.Decimal(0);
      percent = base.greaterThan(0)
        ? Prisma.Decimal.min(
            new Prisma.Decimal(100),
            Prisma.Decimal.max(
              new Prisma.Decimal(0),
              legacyAmount.div(base).mul(100),
            ),
          ).toDecimalPlaces(2)
        : null;
    }

    const resolvedPercent = percent ?? new Prisma.Decimal(0);
    const resolvedAmount = base
      .mul(resolvedPercent)
      .div(100)
      .toDecimalPlaces(2);

    return {
      discountPercent: percent,
      discountAmount: resolvedAmount,
      subtotal: decimalMinZero(base.minus(resolvedAmount)),
    };
  }

  private resolveTemplatePartPricing({
    quantity,
    unitPriceSnapshot,
    discountAmount,
  }: {
    quantity: Prisma.Decimal | string | number;
    unitPriceSnapshot: Prisma.Decimal | string | number | null | undefined;
    discountAmount: Prisma.Decimal | string | number | null | undefined;
  }) {
    const unitPrice = toDecimal(unitPriceSnapshot);
    const legacyAmount = toDecimal(discountAmount) ?? new Prisma.Decimal(0);
    if (!unitPrice) {
      return {
        discountPercent: null,
        discountAmount: legacyAmount,
        subtotal: null,
      };
    }

    const base = requireDecimal(quantity, 'quantity').mul(unitPrice);
    const discountPercent = base.greaterThan(0)
      ? Prisma.Decimal.min(
          new Prisma.Decimal(100),
          legacyAmount.div(base).mul(100),
        ).toDecimalPlaces(2)
      : null;
    const resolvedAmount = base
      .mul(discountPercent ?? new Prisma.Decimal(0))
      .div(100)
      .toDecimalPlaces(2);

    return {
      discountPercent,
      discountAmount: resolvedAmount,
      subtotal: decimalMinZero(base.minus(resolvedAmount)),
    };
  }

  private normalizeTagColorsMap(
    value?: Prisma.JsonValue | Record<string, string> | null,
    tags: string[] = [],
  ) {
    const source =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const validColors = new Set(Object.values(WorkOrderTagColorKey));
    const allowedTags = new Set(tags);
    const result: Record<string, WorkOrderTagColorKey> = {};

    for (const [tag, rawColor] of Object.entries(source)) {
      if (!allowedTags.has(tag)) continue;
      if (typeof rawColor !== 'string') continue;
      const color = rawColor.toLowerCase();
      if (validColors.has(color as WorkOrderTagColorKey)) {
        result[tag] = color as WorkOrderTagColorKey;
      }
    }
    return result;
  }
}
