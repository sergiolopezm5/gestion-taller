import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { StartOwnEntryDto } from '../time-entries/dto/start-own-entry.dto';
import { TimeEntriesService } from '../time-entries/time-entries.service';
import { CreateWorkOrderServiceLaborDto } from '../work-order-services/dto/create-work-order-service-labor.dto';
import { CreateWorkOrderServiceDto } from '../work-order-services/dto/create-work-order-service.dto';
import { WorkOrderServicesService } from '../work-order-services/work-order-services.service';
import { CreateWorkOrderPartDto } from '../work-order-parts/dto/create-work-order-part.dto';
import { WorkOrderPartsService } from '../work-order-parts/work-order-parts.service';
import { CreateWorkOrderDto } from '../work-orders/dto/create-work-order.dto';
import { isOpenWorkOrder } from '../work-orders/lib/work-order-status';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { AssistantActionType, AssistantActionV1 } from './lib/assistant.types';
import { canonicalUnit } from './lib/material-match';
import { normalizePlate } from './lib/spoken-plate';

/** Identidad con la que se aplica: la del JWT de quien confirma o aprueba, nunca el `authorRole` guardado. */
export interface ApplyContext {
  tenantId: string;
  userId: string;
  role: Role;
  draftId: string;
}

export interface ActionApplier {
  /** Aplica la acción con los servicios existentes y devuelve los ids creados. Lanza si falla. */
  apply(
    ctx: ApplyContext,
    action: AssistantActionV1,
  ): Promise<Record<string, unknown>>;
}

function optionalId(action: AssistantActionV1, field: string): string | null {
  const value = action.resolved[field];
  return typeof value === 'string' && value ? value : null;
}

function optionalText(action: AssistantActionV1, field: string): string | null {
  const value = action.resolved[field];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Tarifa resuelta ("45.00"), o undefined si no hay; una tarifa mal formada no se aplica. */
function resolvedRate(action: AssistantActionV1): string | undefined {
  const value = action.resolved.rateSnapshot;
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'string' || !/^\d{1,4}(\.\d{1,2})?$/.test(value))
    throw new BadRequestException('La tarifa de la mano de obra no es válida');
  return value;
}

/** Unidad comparable: la canónica si la hay (L = l = litros) o el texto tal cual; null si no hay. */
function unitKey(unit: string | null | undefined): string | null {
  const text = unit?.trim().toLowerCase();
  return text ? (canonicalUnit(text) ?? text) : null;
}

function requiredText(action: AssistantActionV1, field: string): string {
  const value = action.resolved[field];
  if (typeof value !== 'string' || !value.trim())
    throw new BadRequestException('Falta un dato de la acción');
  return value.trim();
}

function requiredId(action: AssistantActionV1, field: string): string {
  const value = action.resolved[field];
  if (typeof value !== 'string' || !value)
    throw new NotFoundException('Falta un dato de la acción');
  return value;
}

/**
 * Registro `type → applier`. Las acciones nuevas (T-0018b) se registran aquí; los tests
 * pueden registrar un applier ficticio con `register`. Las acciones registradas son las
 * "implementadas" a efectos de política y capacidades.
 */
/** Estado del servicio principal antes de que el asistente lo rellenara (para deshacerlo). */
interface FilledDefault {
  id: string;
  name: string;
  description: string | null;
  note: string | null;
  tags: string[];
  serviceTemplateId: string | null;
  estimatedMinutes: number;
}

@Injectable()
export class AssistantApplierRegistry {
  private readonly appliers = new Map<AssistantActionType, ActionApplier>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly timeEntries: TimeEntriesService,
    private readonly workOrderServices: WorkOrderServicesService,
    private readonly workOrderParts: WorkOrderPartsService,
    private readonly workOrders: WorkOrdersService,
  ) {
    this.register('CLOCK_START', {
      apply: async (ctx, action) => {
        const dto = Object.assign(new StartOwnEntryDto(), {
          workOrderId: requiredId(action, 'workOrderId'),
          workOrderServiceId: requiredId(action, 'workOrderServiceId'),
          workOrderServiceLaborId:
            typeof action.resolved.workOrderServiceLaborId === 'string'
              ? action.resolved.workOrderServiceLaborId
              : undefined,
          ...(optionalText(action, 'notes')
            ? { notes: optionalText(action, 'notes')! }
            : {}),
        });
        const entry = await this.timeEntries.startOwn(
          ctx.tenantId,
          ctx.userId,
          dto,
          ctx.role,
        );
        return { timeEntryId: entry.id };
      },
    });
    this.register('CLOCK_STOP', {
      apply: async (ctx, action) => {
        const timeEntryId = requiredId(action, 'timeEntryId');
        // Solo se para el fichaje del propio autor, aunque quien aplique sea de gestión.
        const own = await this.prisma.timeEntry.findFirst({
          where: TenantPrisma.where(ctx.tenantId, {
            id: timeEntryId,
            userId: ctx.userId,
          }),
          select: { id: true },
        });
        if (!own) throw new NotFoundException('Time entry not found');
        const entry = await this.timeEntries.stopEntry(
          ctx.tenantId,
          timeEntryId,
          ctx.userId,
          ctx.role,
        );
        return { timeEntryId: entry.id };
      },
    });
    this.registerWorkOrderAppliers();
  }

  /**
   * Revalida al aplicar que la OT sigue siendo del taller, está abierta y no está facturada
   * (lo que pudo cambiar desde el dictado). Los servicios llamados lo vuelven a comprobar.
   */
  private async assertOpenWorkOrder(
    tenantId: string,
    workOrderId: string,
  ): Promise<void> {
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { status: true, invoicedAt: true },
    });
    if (!wo) throw new NotFoundException('La OT ya no existe');
    if (wo.invoicedAt)
      throw new BadRequestException(
        'La OT está facturada y no se puede modificar',
      );
    if (!isOpenWorkOrder(wo))
      throw new BadRequestException('La OT ya no está abierta');
  }

  /** El trabajo sigue en esa OT del taller (en cualquier estado, como el modo manual). */
  private async assertServiceInWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
  ): Promise<void> {
    const service = await this.prisma.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      select: { id: true },
    });
    if (!service) throw new NotFoundException('El trabajo ya no existe');
  }

  private registerWorkOrderAppliers(): void {
    this.register('ADD_LABOR', {
      apply: async (ctx, action) => {
        const workOrderId = requiredId(action, 'workOrderId');
        const minutes = action.resolved.minutes;
        if (
          typeof minutes !== 'number' ||
          !Number.isInteger(minutes) ||
          minutes < 1
        )
          throw new BadRequestException(
            'Faltan los minutos de la mano de obra',
          );
        const rateSnapshot = resolvedRate(action);
        await this.assertOpenWorkOrder(ctx.tenantId, workOrderId);

        const existingId = optionalId(action, 'serviceId');
        let serviceId = existingId;
        let isNewService = false;
        // Si el principal estaba vacío, `createService` lo rellena en vez de crear otro (D-336):
        // se guarda su estado para deshacerlo si falla la M.O.
        let filledDefault: FilledDefault | null = null;
        if (serviceId) {
          await this.assertServiceInWorkOrder(
            ctx.tenantId,
            workOrderId,
            serviceId,
          );
        } else {
          const name = requiredText(action, 'newServiceName');
          const templateId = await this.activeTemplateId(
            ctx.tenantId,
            optionalId(action, 'serviceTemplateId'),
          );
          const defaultBefore = await this.prisma.workOrderService.findFirst({
            where: TenantPrisma.where(ctx.tenantId, {
              workOrderId,
              isDefault: true,
            }),
            select: {
              id: true,
              name: true,
              description: true,
              note: true,
              tags: true,
              serviceTemplateId: true,
              estimatedMinutes: true,
            },
          });
          const service = await this.workOrderServices.createService(
            ctx.tenantId,
            workOrderId,
            Object.assign(new CreateWorkOrderServiceDto(), {
              name,
              estimatedMinutes: minutes,
            }),
            templateId ? { serviceTemplateId: templateId } : {},
          );
          serviceId = service.id;
          isNewService = true;
          if (defaultBefore && defaultBefore.id === service.id)
            filledDefault = defaultBefore;
        }

        try {
          const labor = await this.workOrderServices.createLabor(
            ctx.tenantId,
            workOrderId,
            serviceId,
            Object.assign(new CreateWorkOrderServiceLaborDto(), {
              name:
                typeof action.resolved.name === 'string' &&
                action.resolved.name.trim()
                  ? action.resolved.name
                  : undefined,
              billedMinutes: minutes,
              // Los minutos estimados solo se fijan si el trabajo lo crea el asistente (D-103).
              ...(isNewService ? { estimatedMinutes: minutes } : {}),
              mechanicId: optionalId(action, 'mechanicId') ?? undefined,
              rateSnapshot,
              description: optionalText(action, 'note') ?? undefined,
            }),
          );
          return {
            workOrderServiceId: serviceId,
            workOrderServiceLaborId: labor.id,
            ...(isNewService ? { createdService: true } : {}),
          };
        } catch (error) {
          // No se deja un trabajo vacío huérfano: un reintento lo volvería a crear.
          if (isNewService)
            await this.dropService(ctx, workOrderId, serviceId, filledDefault);
          throw error;
        }
      },
    });

    this.register('ADD_MATERIAL', {
      apply: async (ctx, action) => {
        const workOrderId = requiredId(action, 'workOrderId');
        await this.assertOpenWorkOrder(ctx.tenantId, workOrderId);
        const serviceId = optionalId(action, 'serviceId');
        if (serviceId)
          await this.assertServiceInWorkOrder(
            ctx.tenantId,
            workOrderId,
            serviceId,
          );

        const quantity = action.resolved.quantity;
        if (
          typeof quantity !== 'string' ||
          !/^\d+(\.\d+)?$/.test(quantity) ||
          Number(quantity) <= 0
        )
          throw new BadRequestException('Falta la cantidad del material');

        const dto = new CreateWorkOrderPartDto();
        dto.quantity = quantity;
        if (serviceId) dto.serviceId = serviceId;
        const inventoryItemId = optionalId(action, 'inventoryItemId');
        if (inventoryItemId) {
          const item = await this.prisma.inventoryItem.findFirst({
            where: TenantPrisma.where(ctx.tenantId, { id: inventoryItemId }),
            select: { id: true, material: { select: { unit: true } } },
          });
          if (!item)
            throw new NotFoundException(
              'El material ya no está en el inventario',
            );
          // El servicio impone la unidad del catálogo: si cambió desde el dictado, la cantidad
          // convertida ya no vale y no se aplica a otra unidad.
          const resolvedUnit =
            typeof action.resolved.unit === 'string'
              ? action.resolved.unit
              : null;
          if (unitKey(item.material?.unit) !== unitKey(resolvedUnit))
            throw new BadRequestException(
              'La unidad del material cambió desde el dictado; vuelve a dictarlo',
            );
          dto.inventoryItemId = item.id;
          if (resolvedUnit) dto.unit = resolvedUnit;
        } else if (action.resolved.isPlaceholder === true) {
          dto.isPlaceholder = true;
          dto.placeholderLabel = requiredText(action, 'placeholderLabel');
          if (typeof action.resolved.unit === 'string')
            dto.unit = action.resolved.unit;
        } else {
          throw new BadRequestException('Falta elegir el material');
        }
        const part = await this.workOrderParts.create(
          ctx.tenantId,
          workOrderId,
          dto,
        );
        return { workOrderPartId: part.id };
      },
    });

    this.register('CREATE_WORK_ORDER', {
      apply: async (ctx, action) => {
        const vehicleId = optionalId(action, 'vehicleId');
        // Con vehículo, el cliente sale del vehículo del taller en este momento, no de lo
        // guardado. Sin vehículo, matrícula y contacto temporales, como el formulario manual.
        let owner: Partial<CreateWorkOrderDto>;
        // Aviso en las notas de la OT para que alguien confirme lo que quedó como temporal (SEC-29).
        let pendingNotice: string | null = null;
        if (vehicleId) {
          const vehicle = await this.prisma.vehicle.findFirst({
            where: TenantPrisma.where(ctx.tenantId, { id: vehicleId }),
            select: { id: true, customerId: true },
          });
          if (!vehicle) throw new NotFoundException('El vehículo ya no existe');
          owner = { vehicleId: vehicle.id, customerId: vehicle.customerId };
        } else {
          const plateText = optionalText(action, 'vehiclePlateText');
          if (!plateText || normalizePlate(plateText).length < 2)
            throw new BadRequestException(
              'Falta el vehículo o la matrícula de la OT',
            );
          pendingNotice =
            optionalText(action, 'customerContactName') ||
            optionalText(action, 'customerContactPhone')
              ? 'Creada por voz: matrícula y contacto por confirmar.'
              : 'Creada por voz: matrícula por confirmar.';
          owner = {
            vehiclePlateText: plateText,
            ...(optionalText(action, 'vehicleBrandText')
              ? { vehicleBrandText: optionalText(action, 'vehicleBrandText')! }
              : {}),
            ...(optionalText(action, 'vehicleModelText')
              ? { vehicleModelText: optionalText(action, 'vehicleModelText')! }
              : {}),
            ...(optionalText(action, 'customerContactName')
              ? {
                  customerContactName: optionalText(
                    action,
                    'customerContactName',
                  )!,
                }
              : {}),
            ...(optionalText(action, 'customerContactPhone')
              ? {
                  customerContactPhone: optionalText(
                    action,
                    'customerContactPhone',
                  )!,
                }
              : {}),
          };
        }
        // Sin trabajos es válido: `WorkOrdersService.create` crea el «Servicio» de 0 minutos.
        const services = Array.isArray(action.resolved.services)
          ? (action.resolved.services as Record<string, unknown>[])
          : [];
        const jobs = services.map((s) => {
          const name = typeof s.name === 'string' ? s.name.trim() : '';
          const minutes = s.estimatedMinutes;
          if (
            !name ||
            typeof minutes !== 'number' ||
            !Number.isInteger(minutes) ||
            minutes < 1
          )
            throw new BadRequestException(
              'Cada trabajo necesita minutos estimados mayores que cero',
            );
          return {
            name,
            estimatedMinutes: minutes,
            serviceTemplateId:
              typeof s.serviceTemplateId === 'string'
                ? s.serviceTemplateId
                : null,
          };
        });
        // La plantilla se vuelve a comprobar: pudo archivarse desde el dictado.
        const serviceTemplateIds = await Promise.all(
          jobs.map((j) =>
            this.activeTemplateId(ctx.tenantId, j.serviceTemplateId),
          ),
        );
        const dictatedNotes =
          typeof action.resolved.notes === 'string' && action.resolved.notes
            ? action.resolved.notes
            : undefined;
        const notes = pendingNotice
          ? [pendingNotice, dictatedNotes].filter(Boolean).join('\n')
          : dictatedNotes;
        const created = await this.workOrders.create(
          ctx.tenantId,
          Object.assign(new CreateWorkOrderDto(), {
            ...owner,
            ...(jobs.length > 0
              ? {
                  services: jobs.map(({ name, estimatedMinutes }) => ({
                    name,
                    estimatedMinutes,
                  })),
                }
              : {}),
            ...(notes ? { notes } : {}),
          }),
          ctx.userId,
          { serviceTemplateIds },
        );
        return { workOrderId: created.id };
      },
    });
  }

  /** Plantilla del taller aún sin archivar, o null (el trabajo se crea sin enlace). */
  private async activeTemplateId(
    tenantId: string,
    templateId: string | null,
  ): Promise<string | null> {
    if (!templateId) return null;
    const template = await this.prisma.serviceTemplate.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: templateId,
        isArchived: false,
      }),
      select: { id: true },
    });
    return template?.id ?? null;
  }

  private async dropService(
    ctx: ApplyContext,
    workOrderId: string,
    serviceId: string,
    filledDefault: FilledDefault | null = null,
  ): Promise<void> {
    try {
      if (filledDefault) {
        // El principal no se borra: se le devuelve el estado vacío que tenía.
        await this.workOrderServices.restoreDefaultService(
          ctx.tenantId,
          workOrderId,
          filledDefault,
        );
        return;
      }
      await this.workOrderServices.deleteService(
        ctx.tenantId,
        workOrderId,
        serviceId,
      );
    } catch {
      // Si no se puede limpiar, el motivo del fallo original es el que se muestra.
    }
  }

  register(type: AssistantActionType, applier: ActionApplier): void {
    this.appliers.set(type, applier);
  }

  unregister(type: AssistantActionType): void {
    this.appliers.delete(type);
  }

  get(type: AssistantActionType): ActionApplier | undefined {
    return this.appliers.get(type);
  }

  has(type: AssistantActionType): boolean {
    return this.appliers.has(type);
  }

  /** Tipos con applier registrado. */
  implementedTypes(): ReadonlySet<AssistantActionType> {
    return new Set(this.appliers.keys());
  }
}
