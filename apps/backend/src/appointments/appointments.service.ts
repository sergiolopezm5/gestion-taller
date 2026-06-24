import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { ScheduleService } from '../schedule/schedule.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { ConvertAppointmentToWorkOrderDto } from './dto/convert-to-work-order.dto';
import { AppointmentJobInputDto, CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';

type TxClient = Prisma.TransactionClient;
type NormalizedAppointmentJob = {
  name: string;
  description: string | null;
  durationMinutes: number;
  position: number;
};

const appointmentInclude = {
  customer: { select: { id: true, name: true } },
  vehicle: { select: { id: true, plate: true, brand: true, model: true } },
  workOrder: { select: { id: true, status: true } },
  resource: { select: { id: true, name: true, type: true } },
  jobs: { orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }] },
};

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduleService: ScheduleService,
    private readonly workOrdersService: WorkOrdersService,
    private readonly workOrderTimeMetrics: WorkOrderTimeMetricsService,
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
      include: appointmentInclude,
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
      const jobs = this.normalizeJobs(dto.jobs);
      const title = normalized.title || this.buildAppointmentTitle(jobs);
      const endAt = this.calculateEndAt(normalized.startAt, jobs);
      this.validateTimeRange(normalized.startAt, endAt);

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
          endAt,
          customerId: normalized.customerId,
          vehicleId: normalized.vehicleId,
          customerContactName: normalized.customerContactName,
          customerContactPhone: normalized.customerContactPhone,
          vehiclePlateText: normalized.vehiclePlateText,
          title,
          notes: normalized.notes,
          status: dto.status ?? AppointmentStatus.SCHEDULED,
          createdByUserId: userId,
          jobs: {
            create: jobs.map((job) =>
              TenantPrisma.createData(tenantId, {
                name: job.name,
                description: job.description,
                durationMinutes: job.durationMinutes,
                position: job.position,
              }),
            ),
          },
        }),
        include: appointmentInclude,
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
      const existingJobs = await tx.appointmentJob.findMany({
        where: TenantPrisma.where(tenantId, { appointmentId: existing.id }),
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      });
      const nextJobs = dto.jobs !== undefined ? this.normalizeJobs(dto.jobs) : null;
      const nextEndAt = nextJobs
        ? this.calculateEndAt(nextStartAt, nextJobs)
        : dto.endAt
          ? new Date(dto.endAt)
          : dto.startAt
            ? this.calculateEndAt(
                nextStartAt,
                existingJobs.length
                  ? existingJobs.map((job, index) => ({
                      name: job.name,
                      description: job.description,
                      durationMinutes: job.durationMinutes,
                      position: job.position ?? index,
                    }))
                  : [
                      {
                        name: existing.title,
                        description: existing.notes,
                        durationMinutes: this.diffMinutes(existing.startAt, existing.endAt),
                        position: 0,
                      },
                    ],
              )
            : existing.endAt;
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
      const nextTitle =
        dto.title !== undefined
          ? dto.title.trim()
          : nextJobs
            ? this.buildAppointmentTitle(nextJobs)
            : existing.title;
      if (!nextTitle) {
        throw new BadRequestException('title is required');
      }

      await this.validateOptionalRelations(tenantId, nextCustomerId, nextVehicleId, tx);
      this.validateTemporaryVehicleData(nextVehicleId, nextVehiclePlateText);

      const appointment = await tx.appointment.update({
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
        include: appointmentInclude,
      });

      if (nextJobs) {
        await tx.appointmentJob.deleteMany({
          where: TenantPrisma.where(tenantId, { appointmentId: existing.id }),
        });
        await tx.appointmentJob.createMany({
          data: nextJobs.map((job) =>
            TenantPrisma.createData(tenantId, {
              appointmentId: existing.id,
              name: job.name,
              description: job.description,
              durationMinutes: job.durationMinutes,
              position: job.position,
            }),
          ),
        });

        return tx.appointment.findFirst({
          where: TenantPrisma.where(tenantId, { id: existing.id }),
          include: appointmentInclude,
        });
      }

      return appointment;
    });
  }

  async remove(tenantId: string, id: string) {
    const result = await this.prisma.appointment.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });

    if (result.count === 0) throw new NotFoundException('Appointment not found');
    return { success: true };
  }

  async convertToWorkOrder(
    tenantId: string,
    appointmentId: string,
    dto: ConvertAppointmentToWorkOrderDto = {},
    capturedByUserId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({
        where: TenantPrisma.where(tenantId, { id: appointmentId }),
        include: { jobs: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] } },
      });
      if (!appointment) throw new NotFoundException('Appointment not found');
      if (appointment.workOrderId) {
        throw new BadRequestException('Appointment already converted to work order');
      }

      const workOrder = await this.workOrdersService.createFromAppointmentPartial(
        tenantId,
        {
          customerId: Object.prototype.hasOwnProperty.call(dto, 'customerId')
            ? (dto.customerId ?? null)
            : (appointment.customerId ?? null),
          vehicleId: Object.prototype.hasOwnProperty.call(dto, 'vehicleId')
            ? (dto.vehicleId ?? null)
            : (appointment.vehicleId ?? null),
          km: dto.km ?? null,
          fuelLevel: dto.fuelLevel ?? null,
          notes: this.buildWorkOrderNotesFromAppointment(appointment, dto.notes),
          consentSignature: dto.consentSignature,
        },
        tx,
        capturedByUserId,
      );

      const jobs = appointment.jobs.length
        ? appointment.jobs.map((job, index) => ({
            name: job.name,
            description: job.description,
            durationMinutes: job.durationMinutes,
            position: job.position ?? index,
          }))
        : [
            {
              name: appointment.title,
              description: appointment.notes,
              durationMinutes: this.diffMinutes(appointment.startAt, appointment.endAt),
              position: 0,
            },
          ];

      await tx.workOrderService.createMany({
        data: jobs.map((job) =>
          TenantPrisma.createData(tenantId, {
            workOrderId: workOrder.id,
            name: job.name,
            description: job.description?.trim() || null,
            note: null,
            status: 'DRAFT',
            tags: [],
            position: job.position,
            estimatedMinutes: job.durationMinutes,
          }),
        ),
      });

      await this.workOrderTimeMetrics.recalculateForWorkOrder(tenantId, workOrder.id, tx);

      return tx.appointment.update({
        where: { id: appointment.id },
        data: { workOrderId: workOrder.id },
        include: appointmentInclude,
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
      title: dto.title?.trim() || null,
      notes: dto.notes?.trim() || null,
    };
  }

  private normalizeJobs(jobs: AppointmentJobInputDto[]): NormalizedAppointmentJob[] {
    if (!Array.isArray(jobs) || jobs.length === 0) {
      throw new BadRequestException('At least one appointment job is required');
    }

    return jobs.map((job, index) => {
      const name = job.name?.trim();
      if (!name) {
        throw new BadRequestException('Appointment job name is required');
      }
      if (!Number.isInteger(job.durationMinutes) || job.durationMinutes <= 0) {
        throw new BadRequestException('Appointment job duration must be greater than 0');
      }

      return {
        name,
        description: job.description?.trim() || null,
        durationMinutes: job.durationMinutes,
        position: job.position ?? index,
      };
    });
  }

  private calculateEndAt(startAt: Date, jobs: Pick<NormalizedAppointmentJob, 'durationMinutes'>[]) {
    const totalMinutes = jobs.reduce((sum, job) => sum + job.durationMinutes, 0);
    return new Date(startAt.getTime() + totalMinutes * 60_000);
  }

  private buildAppointmentTitle(jobs: Pick<NormalizedAppointmentJob, 'name'>[]) {
    if (jobs.length === 1) return jobs[0].name;
    const preview = jobs
      .slice(0, 2)
      .map((job) => job.name)
      .join(', ');
    return `${jobs.length} servicios: ${preview}${jobs.length > 2 ? '...' : ''}`;
  }

  private diffMinutes(startAt: Date, endAt: Date) {
    return Math.max(1, Math.floor((endAt.getTime() - startAt.getTime()) / 60_000));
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
  }, receptionNotes?: string | null) {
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
    if (receptionNotes?.trim()) {
      lines.push(receptionNotes.trim());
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
