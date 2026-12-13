import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  StagingKitStatus,
  WorkOrderServiceLaborStatus,
} from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WORK_ORDER_INVOICED_MESSAGE } from '../work-orders/lib/work-order-edit-guard';
import { FINISHED_WORK_ORDER_STATUSES } from '../work-orders/lib/work-order-status';
import {
  AssignShelfDto,
  CreateShelfDto,
  ShelfPickupNoteDto,
  UpdateShelfAssignmentDto,
  UpdateShelfDto,
} from './dto/shelves.dto';

const MANAGER_ROLES: Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.ADMINISTRATION,
  Role.RECEPTIONIST,
];

/**
 * Estanterías (huecos) donde se prepara el kit de recambios de cada OT.
 * Se configuran una vez en Ajustes y se asignan desde la OT o desde "Hoy".
 */
@Injectable()
export class ShelvesService {
  private readonly logger = new Logger(ShelvesService.name);

  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string, availableOnly: boolean) {
    return this.prisma.stagingSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        ...(availableOnly
          ? {
              isActive: true,
              assignments: { none: { tenantId, releasedAt: null } },
            }
          : {}),
      }),
      include: {
        assignments: {
          where: { tenantId, releasedAt: null },
          take: 1,
          include: {
            workOrder: {
              select: {
                id: true,
                internalNumber: true,
                vehiclePlateText: true,
                vehicleBrandText: true,
                vehicleModelText: true,
                vehicle: { select: { plate: true, brand: true, model: true } },
              },
            },
          },
        },
      },
      orderBy: { code: 'asc' },
    });
  }

  async create(tenantId: string, dto: CreateShelfDto) {
    const code = this.normalizeCode(dto.code);
    try {
      return await this.prisma.stagingSlot.create({
        data: TenantPrisma.createData(tenantId, { code }),
      });
    } catch (error) {
      this.rethrowUniqueConflict(error, `Ya existe una estantería "${code}"`);
    }
  }

  async update(tenantId: string, slotId: string, dto: UpdateShelfDto) {
    const slot = await this.prisma.stagingSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id: slotId }),
      select: { id: true },
    });
    if (!slot) throw new NotFoundException('Estantería no encontrada');
    if (dto.isActive === false) {
      const occupied = await this.prisma.workOrderStagingAssignment.count({
        where: TenantPrisma.where(tenantId, {
          stagingSlotId: slotId,
          releasedAt: null,
        }),
      });
      if (occupied > 0) {
        throw new ConflictException(
          'La estantería está ocupada. Libérala antes de desactivarla.',
        );
      }
    }
    const code =
      dto.code !== undefined ? this.normalizeCode(dto.code) : undefined;
    try {
      await this.prisma.stagingSlot.updateMany({
        where: TenantPrisma.where(tenantId, { id: slotId }),
        data: {
          ...(code !== undefined ? { code } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      this.rethrowUniqueConflict(error, `Ya existe una estantería "${code}"`);
    }
    return this.prisma.stagingSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id: slotId }),
    });
  }

  remove(tenantId: string, slotId: string) {
    return this.update(tenantId, slotId, { isActive: false });
  }

  getActiveAssignment(tenantId: string, workOrderId: string) {
    return this.prisma.workOrderStagingAssignment.findFirst({
      where: TenantPrisma.where(tenantId, { workOrderId, releasedAt: null }),
      include: { stagingSlot: true },
    });
  }

  async assign(tenantId: string, workOrderId: string, dto: AssignShelfDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const [workOrder, slot] = await Promise.all([
          tx.workOrder.findFirst({
            where: TenantPrisma.where(tenantId, { id: workOrderId }),
            select: { id: true, status: true, invoicedAt: true },
          }),
          tx.stagingSlot.findFirst({
            where: TenantPrisma.where(tenantId, {
              id: dto.stagingSlotId,
              isActive: true,
            }),
            select: { id: true },
          }),
        ]);
        if (!workOrder)
          throw new NotFoundException('Orden de trabajo no encontrada');
        if (!slot) throw new NotFoundException('Estantería no disponible');
        if (
          workOrder.invoicedAt ||
          FINISHED_WORK_ORDER_STATUSES.includes(workOrder.status)
        ) {
          throw new ConflictException(
            'Una orden terminada no puede ocupar una estantería',
          );
        }
        // ¿La ocupa otra OT? Solo se le quita si el usuario lo ha confirmado.
        const occupant = await tx.workOrderStagingAssignment.findFirst({
          where: TenantPrisma.where(tenantId, {
            stagingSlotId: dto.stagingSlotId,
            releasedAt: null,
            workOrderId: { not: workOrderId },
          }),
          select: {
            id: true,
            stagingSlot: { select: { code: true } },
            workOrder: { select: { internalNumber: true } },
          },
        });
        if (occupant) {
          if (!dto.force) {
            throw new ConflictException(
              `La estantería ${occupant.stagingSlot.code} está asignada a la OT ${occupant.workOrder.internalNumber}`,
            );
          }
          await tx.workOrderStagingAssignment.updateMany({
            where: TenantPrisma.where(tenantId, {
              id: occupant.id,
              releasedAt: null,
            }),
            data: { releasedAt: new Date() },
          });
        }
        // Reasignar: libera la estantería anterior de la OT si la tenía.
        await tx.workOrderStagingAssignment.updateMany({
          where: TenantPrisma.where(tenantId, {
            workOrderId,
            releasedAt: null,
          }),
          data: { releasedAt: new Date() },
        });
        return tx.workOrderStagingAssignment.create({
          data: TenantPrisma.createData(tenantId, {
            workOrderId,
            stagingSlotId: dto.stagingSlotId,
            kitStatus: dto.kitStatus ?? StagingKitStatus.PENDING,
          }),
          include: { stagingSlot: true },
        });
      });
    } catch (error) {
      this.rethrowUniqueConflict(
        error,
        'La estantería ya está ocupada por otra orden',
      );
    }
  }

  /**
   * Al crear una OT: le asigna la primera estantería libre (orden natural del
   * código). Si no hay ninguna libre, no hace nada. Nunca lanza: la creación de
   * la OT no debe fallar por esto.
   */
  async assignFirstFree(tenantId: string, workOrderId: string) {
    try {
      const current = await this.getActiveAssignment(tenantId, workOrderId);
      if (current) return current;
      const free = await this.prisma.stagingSlot.findMany({
        where: {
          tenantId,
          isActive: true,
          assignments: { none: { tenantId, releasedAt: null } },
        },
        select: { id: true, code: true },
      });
      free.sort((a, b) =>
        a.code.localeCompare(b.code, 'es', { numeric: true }),
      );
      for (const slot of free.slice(0, 5)) {
        try {
          return await this.prisma.workOrderStagingAssignment.create({
            data: TenantPrisma.createData(tenantId, {
              workOrderId,
              stagingSlotId: slot.id,
              kitStatus: StagingKitStatus.PENDING,
            }),
            include: { stagingSlot: true },
          });
        } catch (error) {
          // Otra OT la ha cogido a la vez: probar con la siguiente.
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          ) {
            continue;
          }
          throw error;
        }
      }
      return null;
    } catch (error) {
      this.logger.warn(
        `No se pudo asignar estantería automática a la OT ${workOrderId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  async updateAssignment(
    tenantId: string,
    workOrderId: string,
    dto: UpdateShelfAssignmentDto,
  ) {
    const assignment = await this.requireAssignment(tenantId, workOrderId);
    await this.prisma.workOrderStagingAssignment.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: assignment.id,
        releasedAt: null,
      }),
      data: {
        ...(dto.kitStatus !== undefined ? { kitStatus: dto.kitStatus } : {}),
        ...(dto.needsReview !== undefined
          ? { needsReview: dto.needsReview }
          : {}),
      },
    });
    return this.getActiveAssignment(tenantId, workOrderId);
  }

  async release(tenantId: string, workOrderId: string) {
    const assignment = await this.requireAssignment(tenantId, workOrderId);
    const releasedAt = new Date();
    await this.prisma.workOrderStagingAssignment.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: assignment.id,
        releasedAt: null,
      }),
      data: { releasedAt },
    });
    return { id: assignment.id, releasedAt };
  }

  async addPickupNote(
    tenantId: string,
    actor: CurrentUser,
    workOrderId: string,
    dto: ShelfPickupNoteDto,
  ) {
    const assignment = await this.requireAssignment(tenantId, workOrderId);
    if (actor.role === Role.MECHANIC) {
      const ownLabor = await this.prisma.workOrderServiceLabor.count({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          mechanicId: actor.userId,
          status: {
            in: [
              WorkOrderServiceLaborStatus.PENDING,
              WorkOrderServiceLaborStatus.IN_PROGRESS,
            ],
          },
        }),
      });
      if (ownLabor === 0) {
        throw new ForbiddenException(
          'Solo puedes anotar recogidas de órdenes que tienes asignadas',
        );
      }
    } else if (!MANAGER_ROLES.includes(actor.role)) {
      throw new ForbiddenException('No puedes anotar esta recogida');
    }
    await this.prisma.workOrderStagingAssignment.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: assignment.id,
        releasedAt: null,
      }),
      data: {
        pickupNote: dto.note.trim(),
        pickupNotedAt: new Date(),
        pickupByUserId: actor.userId,
      },
    });
    return this.getActiveAssignment(tenantId, workOrderId);
  }

  private async requireAssignment(tenantId: string, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true, invoicedAt: true },
    });
    if (!workOrder)
      throw new NotFoundException('Orden de trabajo no encontrada');
    if (workOrder.invoicedAt) {
      throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
    }
    const assignment = await this.getActiveAssignment(tenantId, workOrderId);
    if (!assignment) {
      throw new NotFoundException('La orden no tiene estantería asignada');
    }
    return assignment;
  }

  private normalizeCode(code: string) {
    const normalized = code.trim().toUpperCase();
    if (!normalized) throw new BadRequestException('El código es obligatorio');
    return normalized;
  }

  private rethrowUniqueConflict(error: unknown, message: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
