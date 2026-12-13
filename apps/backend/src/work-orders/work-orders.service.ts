import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DocumentType,
  Prisma,
  WorkOrderConsentCaptureMethod,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkOrderStatusChangeSource,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import {
  UpdateWorkOrderTagsDto,
  WorkOrderTagAction,
  WorkOrderTagColorKey,
} from './dto/update-work-order-tags.dto';
import { UpdateWorkOrderDto } from './dto/update-work-order.dto';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { WorkOrderConsentSignatureDto } from './dto/work-order-consent-signature.dto';
import {
  assertWorkOrderEditable,
  WORK_ORDER_INVOICED_MESSAGE,
} from './lib/work-order-edit-guard';
import { deleteWorkOrderTx } from './lib/delete-work-order';
import { WorkOrderStatusService } from './work-order-status.service';
import { WorkOrderTimeMetricsService } from './work-order-time-metrics.service';
import { ShelvesService } from '../shelves/shelves.service';
import { closeWorkOrderSlots } from '../work-slots/close-work-order-slots';
import { normalizeTempText } from '../common/utils/temporary-vehicle.util';

const DEFAULT_CONSENT_TEXT =
  'El cliente autoriza al taller a realizar los trabajos de diagnosis, mantenimiento o reparación indicados en la orden de trabajo.';

const MAX_SIGNATURE_BYTES = 512 * 1024;

const workOrderConsentSummarySelect = {
  id: true,
  signerName: true,
  signedAt: true,
  captureMethod: true,
  capturedByUserId: true,
} satisfies Prisma.WorkOrderConsentSelect;

@Injectable()
export class WorkOrdersService {
  constructor(
    private prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
    private readonly statusService: WorkOrderStatusService,
    private readonly shelves: ShelvesService,
    private readonly workOrderTimeMetrics: WorkOrderTimeMetricsService,
  ) {}

  private getDb(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  async list(
    tenantId: string,
    status?: WorkOrderStatus,
    searchRaw?: string,
    invoiced?: string,
  ) {
    const search = searchRaw?.trim();
    const invoicedFilter =
      invoiced === 'true'
        ? { invoicedAt: { not: null } }
        : invoiced === 'false'
          ? { invoicedAt: null }
          : {};
    const workOrders = await this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, {
        ...(status ? { status } : {}),
        ...invoicedFilter,
        ...(search
          ? {
              OR: [
                { notes: { contains: search, mode: 'insensitive' } },
                { internalNumber: { contains: search, mode: 'insensitive' } },
                {
                  customerContactName: {
                    contains: search,
                    mode: 'insensitive',
                  },
                },
                {
                  customerContactPhone: {
                    contains: search,
                    mode: 'insensitive',
                  },
                },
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
            }
          : {}),
      }),
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true } },
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
        consent: { select: workOrderConsentSummarySelect },
      },
    });

    return workOrders.map((workOrder) => this.withRealConsentStatus(workOrder));
  }

  async getById(tenantId: string, id: string) {
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        customer: true,
        vehicle: true,
        consent: true,
      },
    });

    if (!wo) throw new NotFoundException('Work order not found');
    return this.withRealConsentStatus(wo);
  }

  async getProcurementSummary(tenantId: string, id: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, internalNumber: true },
    });
    if (!workOrder) {
      throw new NotFoundException('Work order not found');
    }

    const purchaseOrders = await this.prisma.purchaseOrder.findMany({
      where: TenantPrisma.where(tenantId, {
        OR: [{ workOrderId: id }, { lines: { some: { workOrderId: id } } }],
      }),
      include: {
        supplier: { select: { id: true, name: true } },
        lines: {
          include: {
            goodsReceiptLines: {
              include: {
                goodsReceipt: {
                  select: {
                    id: true,
                    internalNumber: true,
                    receivedAt: true,
                  },
                },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { orderedAt: 'desc' },
    });

    const purchaseRequests = await this.prisma.purchaseRequest.findMany({
      where: TenantPrisma.where(tenantId, {
        OR: [{ workOrderId: id }, { lines: { some: { workOrderId: id } } }],
      }),
      include: {
        lines: {
          include: {
            purchaseOrderLinks: {
              include: {
                purchaseOrderLine: {
                  include: {
                    purchaseOrder: {
                      select: {
                        id: true,
                        internalNumber: true,
                        status: true,
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      workOrderId: id,
      workOrderInternalNumber: workOrder.internalNumber,
      purchaseRequests: purchaseRequests
        .map((request) => {
          const lines = request.lines
            .filter(
              (line) =>
                line.workOrderId === id ||
                (!line.workOrderId && request.workOrderId === id),
            )
            .map((line) => {
              const requestedQuantity = line.quantity;
              const orderedQuantity = line.orderedQuantity;
              const receivedQuantity = line.receivedQuantity;
              const pendingQuantity = requestedQuantity.minus(receivedQuantity);
              const normalizedPending = pendingQuantity.lessThan(
                new Prisma.Decimal(0),
              )
                ? new Prisma.Decimal(0)
                : pendingQuantity;

              let lineStatus: 'PENDING' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED' =
                'PENDING';
              if (
                request.status === 'CANCELLED' ||
                line.status === 'CANCELLED'
              ) {
                lineStatus = 'CANCELLED';
              } else if (
                receivedQuantity.greaterThanOrEqualTo(requestedQuantity)
              ) {
                lineStatus = 'RECEIVED';
              } else if (receivedQuantity.greaterThan(new Prisma.Decimal(0))) {
                lineStatus = 'PARTIAL';
              }

              const linkedOrdersMap = new Map<
                string,
                {
                  id: string;
                  internalNumber: string;
                  status: string;
                }
              >();
              for (const link of line.purchaseOrderLinks) {
                const order = link.purchaseOrderLine.purchaseOrder;
                if (!linkedOrdersMap.has(order.id)) {
                  linkedOrdersMap.set(order.id, {
                    id: order.id,
                    internalNumber: order.internalNumber,
                    status: order.status,
                  });
                }
              }

              return {
                id: line.id,
                materialId: line.materialId,
                estimatedReference: line.estimatedReference,
                description: line.description,
                requestedQuantity,
                orderedQuantity,
                receivedQuantity,
                pendingQuantity: normalizedPending,
                status: lineStatus,
                linkedPurchaseOrders: Array.from(linkedOrdersMap.values()),
              };
            });

          if (!lines.length) return null;

          return {
            id: request.id,
            internalNumber: request.internalNumber,
            status: request.status,
            requestedAt: request.requestedAt,
            createdAt: request.createdAt,
            notes: request.notes,
            lines,
          };
        })
        .filter((request) => request !== null),
      purchaseOrders: purchaseOrders
        .map((order) => {
          const lines = order.lines
            .filter(
              (line) =>
                line.workOrderId === id ||
                (!line.workOrderId && order.workOrderId === id),
            )
            .map((line) => {
              const orderedQuantity = line.quantity;
              const receivedFromReceiptLines = line.goodsReceiptLines.reduce(
                (acc, receiptLine) => acc.plus(receiptLine.quantity),
                new Prisma.Decimal(0),
              );
              const receivedQuantity = receivedFromReceiptLines.greaterThan(
                line.receivedQuantity,
              )
                ? receivedFromReceiptLines
                : line.receivedQuantity;
              const pendingQuantity = orderedQuantity.minus(receivedQuantity);
              const normalizedPending = pendingQuantity.lessThan(
                new Prisma.Decimal(0),
              )
                ? new Prisma.Decimal(0)
                : pendingQuantity;

              let lineStatus: 'PENDING' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED' =
                'PENDING';
              if (order.status === 'CANCELLED') lineStatus = 'CANCELLED';
              else if (receivedQuantity.greaterThanOrEqualTo(orderedQuantity))
                lineStatus = 'RECEIVED';
              else if (receivedQuantity.greaterThan(new Prisma.Decimal(0)))
                lineStatus = 'PARTIAL';

              return {
                id: line.id,
                materialId: line.materialId,
                estimatedReferenceSnapshot: line.estimatedReferenceSnapshot,
                supplierReferenceSnapshot: line.supplierReferenceSnapshot,
                nameSnapshot: line.nameSnapshot,
                orderedQuantity,
                receivedQuantity,
                pendingQuantity: normalizedPending,
                status: lineStatus,
                receipts: line.goodsReceiptLines.map((receiptLine) => ({
                  goodsReceiptId: receiptLine.goodsReceiptId,
                  internalNumber: receiptLine.goodsReceipt.internalNumber,
                  receivedAt: receiptLine.goodsReceipt.receivedAt,
                  quantity: receiptLine.quantity,
                })),
              };
            });

          if (!lines.length) return null;

          return {
            id: order.id,
            supplierId: order.supplierId,
            supplier: order.supplier,
            internalNumber: order.internalNumber,
            supplierOrderNumber: order.supplierOrderNumber,
            status: order.status,
            orderedAt: order.orderedAt,
            notes: order.notes,
            lines,
          };
        })
        .filter((order) => order !== null),
    };
  }

  /**
   * `options` es interno (no está en el DTO ni en el endpoint): lo usa el asistente de voz para
   * enlazar la plantilla de cada trabajo (por posición, ya comprobada) sin copiar sus labores
   * ni sus piezas (eso es "aplicar plantilla"). Mismo patrón que `createService` (D-117).
   */
  async create(
    tenantId: string,
    dto: CreateWorkOrderDto,
    capturedByUserId?: string,
    options: { serviceTemplateIds?: (string | null)[] } = {},
  ) {
    const workOrder = await this.prisma.$transaction(async (tx) => {
      const services = dto.services?.length
        ? dto.services.map((service, position) => {
            const name = service.name.trim();
            if (!name) {
              throw new BadRequestException('Service name is required');
            }
            if (
              !Number.isInteger(service.estimatedMinutes) ||
              service.estimatedMinutes <= 0
            ) {
              throw new BadRequestException(
                'Service estimated minutes must be greater than 0',
              );
            }
            return {
              name,
              description: service.description?.trim() || null,
              estimatedMinutes: service.estimatedMinutes,
              position,
            };
          })
        : [
            {
              // Servicio principal sin nombre (D-312): el taller no tiene que nombrarlo.
              name: '',
              description: null,
              estimatedMinutes: 0,
              position: 0,
            },
          ];
      const estimatedMinutes = services.reduce(
        (total, service) => total + service.estimatedMinutes,
        0,
      );
      const workOrder = await this.createPartial(
        tenantId,
        { ...dto, estimatedMinutes },
        tx,
        capturedByUserId,
      );

      await tx.workOrderService.createMany({
        data: services.map((service) =>
          TenantPrisma.createData(tenantId, {
            workOrderId: workOrder.id,
            name: service.name,
            // El primero es el servicio principal de la OT.
            isDefault: service.position === 0,
            description: service.description,
            note: null,
            status: 'DRAFT',
            tags: [],
            position: service.position,
            estimatedMinutes: service.estimatedMinutes,
            ...(options.serviceTemplateIds?.[service.position]
              ? {
                  serviceTemplateId:
                    options.serviceTemplateIds[service.position],
                }
              : {}),
          }),
        ),
      });

      return workOrder;
    });
    // Fuera de la transacción: un conflicto con otra OT no debe anular la creación.
    await this.assignFreeShelf(tenantId, workOrder.id);
    return workOrder;
  }

  /** Asigna la primera estantería libre a una OT recién creada (si hay alguna). */
  assignFreeShelf(tenantId: string, workOrderId: string) {
    return this.shelves.assignFirstFree(tenantId, workOrderId);
  }

  private async createPartial(
    tenantId: string,
    payload: {
      title?: string | null;
      customerId?: string | null;
      vehicleId?: string | null;
      customerContactName?: string | null;
      customerContactPhone?: string | null;
      vehiclePlateText?: string | null;
      vehicleBrandText?: string | null;
      vehicleModelText?: string | null;
      notes?: string | null;
      km?: number | null;
      fuelLevel?: number | null;
      estimatedMinutes?: number;
      consentGiven?: boolean;
      consentSignature?: WorkOrderConsentSignatureDto;
      promisedAt?: Date | string | null;
      priority?: WorkOrderPriority;
      /** Por defecto la OT se abre con el vehículo ya en el taller. */
      checkedIn?: boolean;
    },
    tx?: Prisma.TransactionClient,
    capturedByUserId?: string,
  ) {
    const db = this.getDb(tx);
    let customerId = payload.customerId ?? null;
    let vehicleId = payload.vehicleId ?? null;

    if (customerId) {
      const customer = await db.customer.findFirst({
        where: TenantPrisma.where(tenantId, { id: customerId }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    if (
      vehicleId &&
      (normalizeTempText(payload.vehicleBrandText) ||
        normalizeTempText(payload.vehicleModelText))
    ) {
      throw new BadRequestException(
        'No se pueden indicar marca o modelo temporales con un vehículo registrado',
      );
    }

    if (vehicleId) {
      const vehicle = await db.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: vehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (customerId && vehicle.customerId !== customerId) {
        throw new NotFoundException('Vehicle not found for this customer');
      }
      customerId = customerId ?? vehicle.customerId;
      vehicleId = vehicle.id;
    }

    const internalNumber = await this.sequence.next(
      db,
      tenantId,
      DocumentType.WORK_ORDER,
    );
    const statusColumns = await this.statusService.ensureStatusColumns(
      tenantId,
      db,
    );
    const now = new Date();

    const workOrder = await db.workOrder.create({
      data: TenantPrisma.createData(tenantId, {
        internalNumber,
        title: payload.title?.trim() || null,
        customerId,
        vehicleId,
        customerContactName: customerId
          ? null
          : payload.customerContactName?.trim() || null,
        customerContactPhone: customerId
          ? null
          : payload.customerContactPhone?.trim() || null,
        vehiclePlateText: vehicleId
          ? null
          : payload.vehiclePlateText?.trim().toUpperCase() || null,
        vehicleBrandText: vehicleId
          ? null
          : normalizeTempText(payload.vehicleBrandText),
        vehicleModelText: vehicleId
          ? null
          : normalizeTempText(payload.vehicleModelText),
        km: payload.km ?? null,
        fuelLevel: payload.fuelLevel ?? null,
        notes: payload.notes?.trim() || null,
        estimatedMinutes: payload.estimatedMinutes ?? 0,
        consentGiven: false,
        status: WorkOrderStatus.RECEIVED,
        workOrderColumnId: statusColumns.get(WorkOrderStatus.RECEIVED) ?? null,
        statusChangedAt: now,
        checkedInAt: payload.checkedIn === false ? null : now,
        promisedAt: payload.promisedAt ? new Date(payload.promisedAt) : null,
        priority: payload.priority ?? WorkOrderPriority.NORMAL,
      }),
    });

    await db.workOrderStatusHistory.create({
      data: TenantPrisma.createData(tenantId, {
        workOrderId: workOrder.id,
        fromStatus: null,
        toStatus: WorkOrderStatus.RECEIVED,
        source: WorkOrderStatusChangeSource.MANUAL,
        userId: capturedByUserId ?? null,
        createdAt: now,
      }),
    });

    if (payload.consentSignature) {
      await this.upsertConsentRecord(
        db,
        tenantId,
        workOrder.id,
        payload.consentSignature,
        capturedByUserId,
      );
    }

    return db.workOrder
      .findFirst({
        where: TenantPrisma.where(tenantId, { id: workOrder.id }),
        include: {
          customer: true,
          vehicle: true,
          consent: true,
        },
      })
      .then((created) => {
        if (!created) throw new NotFoundException('Work order not found');
        return this.withRealConsentStatus(created);
      });
  }

  async createFromAppointmentPartial(
    tenantId: string,
    payload: {
      title?: string | null;
      customerId?: string | null;
      vehicleId?: string | null;
      customerContactName?: string | null;
      customerContactPhone?: string | null;
      vehiclePlateText?: string | null;
      vehicleBrandText?: string | null;
      vehicleModelText?: string | null;
      notes?: string | null;
      km?: number | null;
      fuelLevel?: number | null;
      consentGiven?: boolean;
      consentSignature?: WorkOrderConsentSignatureDto;
      promisedAt?: Date | string | null;
    },
    tx?: Prisma.TransactionClient,
    capturedByUserId?: string,
  ) {
    return this.createPartial(tenantId, payload, tx, capturedByUserId);
  }

  async captureConsent(
    tenantId: string,
    id: string,
    dto: WorkOrderConsentSignatureDto,
    capturedByUserId?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, id);
      await this.upsertConsentRecord(tx, tenantId, id, dto, capturedByUserId);
    });

    return this.getById(tenantId, id);
  }

  async invoice(tenantId: string, id: string, invoicedByUserId?: string) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        select: { id: true, invoicedAt: true },
      });
      if (!existing) throw new NotFoundException('Work order not found');
      if (existing.invoicedAt) {
        throw new ConflictException('La orden ya está facturada');
      }

      const now = new Date();

      // Una OT facturada no admite fichajes en marcha ni estantería ocupada.
      await tx.timeEntry.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId: id,
          finishedAt: null,
        }),
        data: { finishedAt: now },
      });
      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        id,
        tx,
        now,
      );
      await tx.workOrderStagingAssignment.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId: id,
          releasedAt: null,
        }),
        data: { releasedAt: now },
      });
      // Sin trabajo pendiente: las visitas de la agenda se cierran como al terminarla.
      await closeWorkOrderSlots(tx, tenantId, id, now);

      const invoiceNumber = await this.sequence.next(
        tx,
        tenantId,
        DocumentType.INVOICE,
      );

      // Atómico frente a dos facturaciones a la vez: solo gana una y la otra
      // deshace la transacción (también el número de factura consumido).
      const invoiced = await tx.workOrder.updateMany({
        where: TenantPrisma.where(tenantId, { id, invoicedAt: null }),
        data: {
          invoicedAt: now,
          invoiceNumber,
          invoicedByUserId: invoicedByUserId ?? null,
        },
      });
      if (invoiced.count !== 1) {
        throw new ConflictException('La orden ya está facturada');
      }
    });

    return this.getById(tenantId, id);
  }

  async update(tenantId: string, id: string, dto: UpdateWorkOrderDto) {
    const existing = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: {
        id: true,
        customerId: true,
        vehicleId: true,
        customerContactName: true,
        customerContactPhone: true,
        vehiclePlateText: true,
        vehicleBrandText: true,
        vehicleModelText: true,
        invoicedAt: true,
      },
    });

    if (!existing) throw new NotFoundException('Work order not found');
    if (existing.invoicedAt) {
      throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
    }

    const hasCustomerId = Object.prototype.hasOwnProperty.call(
      dto,
      'customerId',
    );
    const hasVehicleId = Object.prototype.hasOwnProperty.call(dto, 'vehicleId');
    const nextCustomerId = hasCustomerId
      ? (dto.customerId ?? null)
      : existing.customerId;
    const nextVehicleId = hasVehicleId
      ? (dto.vehicleId ?? null)
      : existing.vehicleId;

    if (
      existing.customerId &&
      hasCustomerId &&
      nextCustomerId !== existing.customerId
    ) {
      throw new ConflictException(
        'El cliente definitivo de la orden no se puede modificar',
      );
    }
    if (
      existing.vehicleId &&
      hasVehicleId &&
      nextVehicleId !== existing.vehicleId
    ) {
      throw new ConflictException(
        'El vehículo definitivo de la orden no se puede modificar',
      );
    }
    if (
      existing.customerId &&
      ((dto.customerContactName?.trim() ?? '') ||
        (dto.customerContactPhone?.trim() ?? ''))
    ) {
      throw new ConflictException('La orden ya tiene un cliente definitivo');
    }
    const dtoBrand = normalizeTempText(dto.vehicleBrandText);
    const dtoModel = normalizeTempText(dto.vehicleModelText);
    if (
      existing.vehicleId &&
      ((dto.vehiclePlateText?.trim() ?? '') || dtoBrand || dtoModel)
    ) {
      throw new ConflictException('La orden ya tiene un vehículo definitivo');
    }
    if (hasVehicleId && dto.vehicleId && (dtoBrand || dtoModel)) {
      throw new BadRequestException(
        'No se pueden indicar marca o modelo temporales con un vehículo registrado',
      );
    }

    if (nextCustomerId) {
      const customer = await this.prisma.customer.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextCustomerId }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    let resolvedCustomerId = nextCustomerId;
    if (nextVehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextVehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (resolvedCustomerId && vehicle.customerId !== resolvedCustomerId) {
        throw new BadRequestException(
          'Vehicle does not belong to the selected customer',
        );
      }
      resolvedCustomerId = vehicle.customerId;
    }

    const data: Prisma.WorkOrderUncheckedUpdateManyInput = {};

    if (hasCustomerId) {
      data.customerId = resolvedCustomerId;
      if (resolvedCustomerId) {
        data.customerContactName = null;
        data.customerContactPhone = null;
      }
    }
    if (hasVehicleId) {
      data.vehicleId = dto.vehicleId ?? null;
      if (dto.vehicleId) {
        data.customerId = resolvedCustomerId;
        data.customerContactName = null;
        data.customerContactPhone = null;
        data.vehiclePlateText = null;
        data.vehicleBrandText = null;
        data.vehicleModelText = null;
      }
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'customerContactName')) {
      data.customerContactName = resolvedCustomerId
        ? null
        : dto.customerContactName?.trim() || null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'customerContactPhone')) {
      data.customerContactPhone = resolvedCustomerId
        ? null
        : dto.customerContactPhone?.trim() || null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'vehiclePlateText')) {
      data.vehiclePlateText = nextVehicleId
        ? null
        : dto.vehiclePlateText?.trim().toUpperCase() || null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'vehicleBrandText')) {
      data.vehicleBrandText = nextVehicleId ? null : dtoBrand;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'vehicleModelText')) {
      data.vehicleModelText = nextVehicleId ? null : dtoModel;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'km')) {
      data.km = dto.km ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'fuelLevel')) {
      data.fuelLevel = dto.fuelLevel ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'title')) {
      data.title = dto.title?.trim() || null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'notes')) {
      data.notes = dto.notes?.trim() || null;
    }
    if (dto.priority !== undefined) {
      data.priority = dto.priority;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'promisedAt')) {
      data.promisedAt = dto.promisedAt ? new Date(dto.promisedAt) : null;
    }

    if (Object.keys(data).length === 0) {
      return this.getById(tenantId, id);
    }

    await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data,
    });

    return this.getById(tenantId, id);
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const workOrder = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        select: { id: true, internalNumber: true, invoicedAt: true },
      });
      if (!workOrder) throw new NotFoundException('Work order not found');
      if (workOrder.invoicedAt) {
        throw new ConflictException('No se puede eliminar una orden facturada');
      }

      const procurementCounts = await Promise.all([
        tx.purchaseRequest.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.purchaseRequestLine.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.purchaseOrder.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.purchaseOrderLine.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.goodsReceipt.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.goodsReceiptLine.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.supplierInvoice.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.supplierInvoiceLine.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.supplierReturn.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
        tx.supplierReturnLine.count({
          where: TenantPrisma.where(tenantId, { workOrderId: id }),
        }),
      ]);
      if (procurementCounts.some((count) => count > 0)) {
        throw new ConflictException(
          'No se puede eliminar una orden con documentos de compra vinculados',
        );
      }

      await deleteWorkOrderTx(tx, tenantId, workOrder);
      return { success: true };
    });
  }

  async updateStatus(
    tenantId: string,
    id: string,
    status: WorkOrderStatus,
    options: {
      userId?: string;
      reason?: string | null;
      force?: boolean;
      expectedFromStatus?: WorkOrderStatus;
      source?: 'MANUAL' | 'BOARD';
    } = {},
  ) {
    await this.statusService.changeStatus({
      tenantId,
      workOrderId: id,
      toStatus: status,
      source:
        options.source === 'BOARD'
          ? WorkOrderStatusChangeSource.BOARD
          : WorkOrderStatusChangeSource.MANUAL,
      userId: options.userId,
      reason: options.reason,
      force: options.force,
      expectedFromStatus: options.expectedFromStatus,
    });

    return this.getById(tenantId, id);
  }

  getStatusHistory(tenantId: string, id: string) {
    return this.statusService.getHistory(tenantId, id);
  }

  /** Registra la entrada del vehículo en el taller. */
  async checkIn(tenantId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, id);
      await tx.workOrder.updateMany({
        where: TenantPrisma.where(tenantId, { id, checkedInAt: null }),
        data: { checkedInAt: new Date(), checkedOutAt: null },
      });
    });
    return this.getById(tenantId, id);
  }

  /** Entrega del vehículo: pasa la OT a Entregada (registra la salida). */
  async checkOut(tenantId: string, id: string, userId?: string) {
    await this.statusService.changeStatus({
      tenantId,
      workOrderId: id,
      toStatus: WorkOrderStatus.DELIVERED,
      source: WorkOrderStatusChangeSource.MANUAL,
      userId,
    });
    return this.getById(tenantId, id);
  }

  async updateTags(tenantId: string, id: string, dto: UpdateWorkOrderTagsDto) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, tags: true, tagColors: true, invoicedAt: true },
    });

    if (!workOrder) throw new NotFoundException('Work order not found');
    if (workOrder.invoicedAt) {
      throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
    }

    const tag = dto.tag.trim();
    if (!tag) {
      throw new BadRequestException('Tag is required');
    }

    let nextTags = [...workOrder.tags];
    const nextTagColors = this.normalizeTagColorsMap(workOrder.tagColors);

    if (dto.action === WorkOrderTagAction.ADD) {
      if (!nextTags.includes(tag)) {
        nextTags = [...nextTags, tag];
      }
      nextTagColors[tag] = dto.colorKey ?? WorkOrderTagColorKey.SLATE;
    }

    if (dto.action === WorkOrderTagAction.REMOVE) {
      nextTags = nextTags.filter((currentTag) => currentTag !== tag);
      delete nextTagColors[tag];
    }

    await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        tags: nextTags,
        tagColors: nextTagColors,
      },
    });

    return { id: workOrder.id, tags: nextTags, tagColors: nextTagColors };
  }

  private normalizeTagColorsMap(value: Prisma.JsonValue | null | undefined) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return {} as Record<string, WorkOrderTagColorKey>;

    const result: Record<string, WorkOrderTagColorKey> = {};
    for (const [key, raw] of Object.entries(value)) {
      if (typeof raw !== 'string') continue;
      if (
        Object.values(WorkOrderTagColorKey).includes(
          raw as WorkOrderTagColorKey,
        )
      ) {
        result[key] = raw as WorkOrderTagColorKey;
      }
    }
    return result;
  }

  private async upsertConsentRecord(
    db: Prisma.TransactionClient | PrismaService,
    tenantId: string,
    workOrderId: string,
    dto: WorkOrderConsentSignatureDto,
    capturedByUserId?: string,
  ) {
    const normalized = this.normalizeConsentSignature(dto);

    await db.workOrderConsent.upsert({
      where: { workOrderId },
      create: TenantPrisma.createData(tenantId, {
        workOrderId,
        signatureImageDataUrl: normalized.signatureImageDataUrl,
        signatureMimeType: normalized.signatureMimeType,
        signerName: normalized.signerName,
        signedAt: normalized.signedAt,
        capturedByUserId: capturedByUserId ?? null,
        captureMethod: normalized.captureMethod,
        deviceMetadata: normalized.deviceMetadata,
        consentTextSnapshot: normalized.consentTextSnapshot,
      }),
      update: {
        signatureImageDataUrl: normalized.signatureImageDataUrl,
        signatureMimeType: normalized.signatureMimeType,
        signerName: normalized.signerName,
        signedAt: normalized.signedAt,
        capturedByUserId: capturedByUserId ?? null,
        captureMethod: normalized.captureMethod,
        deviceMetadata: normalized.deviceMetadata,
        consentTextSnapshot: normalized.consentTextSnapshot,
      },
    });

    await db.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      data: { consentGiven: true },
    });
  }

  private normalizeConsentSignature(dto: WorkOrderConsentSignatureDto) {
    const dataUrl = dto.signatureImageDataUrl?.trim();
    if (!dataUrl) {
      throw new BadRequestException('Signature image is required');
    }

    const match = /^data:(image\/png);base64,([a-zA-Z0-9+/=\s]+)$/.exec(
      dataUrl,
    );
    if (!match) {
      throw new BadRequestException('Signature image must be a PNG data URL');
    }

    const base64Payload = match[2].replace(/\s/g, '');
    let bytes: Buffer;
    try {
      bytes = Buffer.from(base64Payload, 'base64');
    } catch {
      throw new BadRequestException('Signature image is not valid base64');
    }

    if (bytes.length === 0) {
      throw new BadRequestException('Signature image is empty');
    }
    if (bytes.length > MAX_SIGNATURE_BYTES) {
      throw new BadRequestException('Signature image is too large');
    }

    const signedAt = dto.signedAt ? new Date(dto.signedAt) : new Date();
    if (Number.isNaN(signedAt.getTime())) {
      throw new BadRequestException('signedAt is invalid');
    }

    return {
      signatureImageDataUrl: dataUrl,
      signatureMimeType: match[1],
      signerName: dto.signerName?.trim() || null,
      signedAt,
      captureMethod: dto.captureMethod ?? WorkOrderConsentCaptureMethod.CANVAS,
      deviceMetadata: dto.deviceMetadata
        ? (dto.deviceMetadata as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      consentTextSnapshot:
        dto.consentTextSnapshot?.trim() || DEFAULT_CONSENT_TEXT,
    };
  }

  private withRealConsentStatus<
    T extends { consent?: unknown | null; consentGiven: boolean },
  >(workOrder: T) {
    return {
      ...workOrder,
      consentGiven: Boolean(workOrder.consent),
    };
  }
}
