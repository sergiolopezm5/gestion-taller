import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { ScheduleService } from '../schedule/schedule.service';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';

type TxClient = Prisma.TransactionClient;

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduleService: ScheduleService,
    private readonly workOrdersService: WorkOrdersService,
  ) {}

  async list(tenantId: string, query: ListAppointmentsQueryDto) {
    const rangeStart = this.rangeStartUtc(query.from);
    const rangeEndExclusive = this.rangeEndExclusiveUtc(query.to);

    return this.prisma.appointment.findMany({
      where: TenantPrisma.where(tenantId, {
        AND: [
          { startAt: { lt: rangeEndExclusive } },
          { endAt: { gt: rangeStart } },
        ],
      }),
      include: {
        customer: { select: { id: true, name: true } },
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        workOrder: { select: { id: true, status: true } },
        resource: { select: { id: true, name: true, type: true } },
      },
      orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async create(tenantId: string, userId: string, dto: CreateAppointmentDto) {
    return this.prisma.$transaction(async (tx) => {
      const resource = await this.scheduleService.resolveCapacityResource(
        tenantId,
        dto.resourceId,
        tx,
      );

      const normalized = this.normalizePayload(dto);
      if (!normalized.title) {
        throw new BadRequestException('title is required');
      }
      this.validateTimeRange(normalized.startAt, normalized.endAt);

      await this.validateOptionalRelations(
        tenantId,
        normalized.customerId,
        normalized.vehicleId,
        tx,
      );
      this.validateTemporaryVehicleData(normalized.vehicleId, normalized.vehiclePlateText);

      return tx.appointment.create({
        data: TenantPrisma.createData(tenantId, {
          resourceId: resource.id,
          startAt: normalized.startAt,
          endAt: normalized.endAt,
          customerId: normalized.customerId,
          vehicleId: normalized.vehicleId,
          customerContactName: normalized.customerContactName,
          customerContactPhone: normalized.customerContactPhone,
          vehiclePlateText: normalized.vehiclePlateText,
          title: normalized.title,
          notes: normalized.notes,
          status: dto.status ?? AppointmentStatus.SCHEDULED,
          createdByUserId: userId,
        }),
        include: {
          customer: { select: { id: true, name: true } },
          vehicle: { select: { id: true, plate: true, brand: true, model: true } },
          workOrder: { select: { id: true, status: true } },
          resource: { select: { id: true, name: true, type: true } },
        },
      });
    });
  }

  async update(tenantId: string, id: string, dto: UpdateAppointmentDto) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
      });
      if (!existing) throw new NotFoundException('Appointment not found');

      const nextResource = await this.scheduleService.resolveCapacityResource(
        tenantId,
        dto.resourceId ?? existing.resourceId,
        tx,
      );

      const nextStartAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
      const nextEndAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
      this.validateTimeRange(nextStartAt, nextEndAt);

      const nextCustomerId = Object.prototype.hasOwnProperty.call(dto, 'customerId')
        ? (dto.customerId ?? null)
        : existing.customerId;
      const nextVehicleId = Object.prototype.hasOwnProperty.call(dto, 'vehicleId')
        ? (dto.vehicleId ?? null)
        : existing.vehicleId;
      const nextCustomerContactName = Object.prototype.hasOwnProperty.call(
        dto,
        'customerContactName',
      )
        ? (dto.customerContactName?.trim() || null)
        : existing.customerContactName;
      const nextCustomerContactPhone = Object.prototype.hasOwnProperty.call(
        dto,
        'customerContactPhone',
      )
        ? (dto.customerContactPhone?.trim() || null)
        : existing.customerContactPhone;
      const nextVehiclePlateText = Object.prototype.hasOwnProperty.call(dto, 'vehiclePlateText')
        ? (dto.vehiclePlateText?.trim().toUpperCase() || null)
        : existing.vehiclePlateText;
      const nextTitle = dto.title !== undefined ? dto.title.trim() : existing.title;
      if (!nextTitle) {
        throw new BadRequestException('title is required');
      }

      await this.validateOptionalRelations(tenantId, nextCustomerId, nextVehicleId, tx);
      this.validateTemporaryVehicleData(nextVehicleId, nextVehiclePlateText);

      return tx.appointment.update({
        where: { id: existing.id },
        data: {
          resourceId: nextResource.id,
          startAt: nextStartAt,
          endAt: nextEndAt,
          customerId: nextCustomerId,
          vehicleId: nextVehicleId,
          customerContactName: nextCustomerContactName,
          customerContactPhone: nextCustomerContactPhone,
          vehiclePlateText: nextVehiclePlateText,
          title: nextTitle,
          notes: dto.notes !== undefined ? (dto.notes?.trim() || null) : undefined,
          status: dto.status,
        },
        include: {
          customer: { select: { id: true, name: true } },
          vehicle: { select: { id: true, plate: true, brand: true, model: true } },
          workOrder: { select: { id: true, status: true } },
          resource: { select: { id: true, name: true, type: true } },
        },
      });
    });
  }

  async remove(tenantId: string, id: string) {
    const result = await this.prisma.appointment.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });

    if (result.count === 0) throw new NotFoundException('Appointment not found');
    return { success: true };
  }

  async convertToWorkOrder(tenantId: string, appointmentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({
        where: TenantPrisma.where(tenantId, { id: appointmentId }),
      });
      if (!appointment) throw new NotFoundException('Appointment not found');
      if (appointment.workOrderId) {
        throw new BadRequestException('Appointment already converted to work order');
      }

      const workOrder = await this.workOrdersService.createFromAppointmentPartial(
        tenantId,
        {
          customerId: appointment.customerId ?? null,
          vehicleId: appointment.vehicleId ?? null,
          notes: this.buildWorkOrderNotesFromAppointment(appointment),
        },
        tx,
      );

      return tx.appointment.update({
        where: { id: appointment.id },
        data: { workOrderId: workOrder.id },
        include: {
          customer: { select: { id: true, name: true } },
          vehicle: { select: { id: true, plate: true, brand: true, model: true } },
          workOrder: { select: { id: true, status: true } },
          resource: { select: { id: true, name: true, type: true } },
        },
      });
    });
  }

  private normalizePayload(dto: CreateAppointmentDto) {
    return {
      startAt: new Date(dto.startAt),
      endAt: new Date(dto.endAt),
      customerId: dto.customerId ?? null,
      vehicleId: dto.vehicleId ?? null,
      customerContactName: dto.customerContactName?.trim() || null,
      customerContactPhone: dto.customerContactPhone?.trim() || null,
      vehiclePlateText: dto.vehiclePlateText?.trim().toUpperCase() || null,
      title: dto.title.trim(),
      notes: dto.notes?.trim() || null,
    };
  }

  private validateTimeRange(startAt: Date, endAt: Date) {
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new BadRequestException('Invalid startAt/endAt');
    }
    if (startAt.getTime() >= endAt.getTime()) {
      throw new BadRequestException('endAt must be later than startAt');
    }
  }

  private validateTemporaryVehicleData(
    vehicleId: string | null | undefined,
    vehiclePlateText: string | null | undefined,
  ) {
    if (!vehicleId && !vehiclePlateText) {
      throw new BadRequestException(
        'vehiclePlateText is required when no vehicleId is provided',
      );
    }
  }

  private async validateOptionalRelations(
    tenantId: string,
    customerId: string | null | undefined,
    vehicleId: string | null | undefined,
    tx: TxClient,
  ) {
    if (customerId) {
      const customer = await tx.customer.findFirst({
        where: TenantPrisma.where(tenantId, { id: customerId }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    if (vehicleId) {
      const vehicle = await tx.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: vehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (customerId && vehicle.customerId !== customerId) {
        throw new BadRequestException('Vehicle does not belong to the selected customer');
      }
    }
  }

  private buildWorkOrderNotesFromAppointment(appointment: {
    title: string;
    notes?: string | null;
    customerContactName?: string | null;
    customerContactPhone?: string | null;
    vehiclePlateText?: string | null;
  }) {
    const lines = [`[Cita] ${appointment.title.trim()}`];

    if (appointment.vehiclePlateText?.trim()) {
      lines.push(`Matrícula temporal: ${appointment.vehiclePlateText.trim()}`);
    }
    if (appointment.customerContactName?.trim()) {
      lines.push(`Contacto cliente: ${appointment.customerContactName.trim()}`);
    }
    if (appointment.customerContactPhone?.trim()) {
      lines.push(`Teléfono cliente: ${appointment.customerContactPhone.trim()}`);
    }
    if (appointment.notes?.trim()) {
      lines.push(appointment.notes.trim());
    }

    return lines.join('\n');
  }

  private rangeStartUtc(dateOnly: string) {
    return new Date(`${dateOnly}T00:00:00.000Z`);
  }

  private rangeEndExclusiveUtc(dateOnly: string) {
    const base = new Date(`${dateOnly}T00:00:00.000Z`);
    return new Date(base.getTime() + 24 * 60 * 60 * 1000);
  }
}
