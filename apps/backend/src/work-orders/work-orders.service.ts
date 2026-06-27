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
  WorkOrderStatus,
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
        OR: [
          { workOrderId: id },
          { lines: { some: { workOrderId: id } } },
        ],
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
              const normalizedPending = pendingQuantity.lessThan(new Prisma.Decimal(0))
                ? new Prisma.Decimal(0)
                : pendingQuantity;

              let lineStatus: 'PENDING' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED' = 'PENDING';
              if (request.status === 'CANCELLED' || line.status === 'CANCELLED') {
                lineStatus = 'CANCELLED';
              } else if (receivedQuantity.greaterThanOrEqualTo(requestedQuantity)) {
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
              const receivedQuantity =
                receivedFromReceiptLines.greaterThan(line.receivedQuantity)
                  ? receivedFromReceiptLines
                  : line.receivedQuantity;
              const pendingQuantity = orderedQuantity.minus(receivedQuantity);
              const normalizedPending = pendingQuantity.lessThan(new Prisma.Decimal(0))
                ? new Prisma.Decimal(0)
                : pendingQuantity;

              let lineStatus: 'PENDING' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED' = 'PENDING';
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

  async create(tenantId: string, dto: CreateWorkOrderDto, capturedByUserId?: string) {
    return this.prisma.$transaction((tx) =>
      this.createPartial(tenantId, dto, tx, capturedByUserId),
    );
  }

  private async createPartial(
    tenantId: string,
    payload: {
      customerId?: string | null;
      vehicleId?: string | null;
      notes?: string | null;
      km?: number | null;
      fuelLevel?: number | null;
      consentGiven?: boolean;
      consentSignature?: WorkOrderConsentSignatureDto;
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

    const workOrder = await db.workOrder.create({
      data: TenantPrisma.createData(tenantId, {
        internalNumber,
        customerId,
        vehicleId,
        km: payload.km ?? null,
        fuelLevel: payload.fuelLevel ?? null,
        notes: payload.notes?.trim() || null,
        consentGiven: false,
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

    return db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrder.id }),
      include: {
        customer: true,
        vehicle: true,
        consent: true,
      },
    }).then((created) => {
      if (!created) throw new NotFoundException('Work order not found');
      return this.withRealConsentStatus(created);
    });
  }

  async createFromAppointmentPartial(
    tenantId: string,
    payload: {
      customerId?: string | null;
      vehicleId?: string | null;
      notes?: string | null;
      km?: number | null;
      fuelLevel?: number | null;
      consentGiven?: boolean;
      consentSignature?: WorkOrderConsentSignatureDto;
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

      const invoiceNumber = await this.sequence.next(
        tx,
        tenantId,
        DocumentType.INVOICE,
      );

      await tx.workOrder.updateMany({
        where: TenantPrisma.where(tenantId, { id }),
        data: {
          invoicedAt: new Date(),
          invoiceNumber,
          invoicedByUserId: invoicedByUserId ?? null,
        },
      });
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
        invoicedAt: true,
      },
    });

    if (!existing) throw new NotFoundException('Work order not found');
    if (existing.invoicedAt) {
      throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
    }

    const nextCustomerId = Object.prototype.hasOwnProperty.call(dto, 'customerId')
      ? (dto.customerId ?? null)
      : existing.customerId;
    const nextVehicleId = Object.prototype.hasOwnProperty.call(dto, 'vehicleId')
      ? (dto.vehicleId ?? null)
      : existing.vehicleId;

    if (nextCustomerId) {
      const customer = await this.prisma.customer.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextCustomerId }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    if (nextVehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextVehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (nextCustomerId && vehicle.customerId !== nextCustomerId) {
        throw new BadRequestException('Vehicle does not belong to the selected customer');
      }
    }

    const data: Prisma.WorkOrderUncheckedUpdateManyInput = {};

    if (Object.prototype.hasOwnProperty.call(dto, 'customerId')) {
      data.customerId = dto.customerId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'vehicleId')) {
      data.vehicleId = dto.vehicleId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'km')) {
      data.km = dto.km ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'fuelLevel')) {
      data.fuelLevel = dto.fuelLevel ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'notes')) {
      data.notes = dto.notes?.trim() || null;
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

  async updateStatus(tenantId: string, id: string, status: WorkOrderStatus) {
    await assertWorkOrderEditable(this.prisma, tenantId, id);

    const mappedColumn = await this.prisma.workOrderColumn.findFirst({
      where: TenantPrisma.where(tenantId, {
        mappedStatus: status,
        isArchived: false,
      }),
      select: { id: true },
      orderBy: { position: 'asc' },
    });

    // updateMany para asegurar tenant-safe sin leak
    const result = await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        status,
        ...(mappedColumn ? { workOrderColumnId: mappedColumn.id } : {}),
      },
    });

    if (result.count === 0) throw new NotFoundException('Work order not found');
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
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {} as Record<string, WorkOrderTagColorKey>;

    const result: Record<string, WorkOrderTagColorKey> = {};
    for (const [key, raw] of Object.entries(value)) {
      if (typeof raw !== 'string') continue;
      if (Object.values(WorkOrderTagColorKey).includes(raw as WorkOrderTagColorKey)) {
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

    const match = /^data:(image\/png);base64,([a-zA-Z0-9+/=\s]+)$/.exec(dataUrl);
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
      consentTextSnapshot: dto.consentTextSnapshot?.trim() || DEFAULT_CONSENT_TEXT,
    };
  }

  private withRealConsentStatus<T extends { consent?: unknown | null; consentGiven: boolean }>(
    workOrder: T,
  ) {
    return {
      ...workOrder,
      consentGiven: Boolean(workOrder.consent),
    };
  }
}
