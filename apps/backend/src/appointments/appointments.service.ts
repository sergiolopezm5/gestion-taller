import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  EstimateSource,
  Prisma,
  WorkOrderStatus,
  WorkSlotStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { normalizeTempText } from '../common/utils/temporary-vehicle.util';
import { CapacityService } from '../capacity/capacity.service';
import { todayInZone, utcRangeForLocalDate } from '../common/time/zoned-time';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { WorkSlotInputDto } from '../work-slots/dto/work-slots.dto';
import {
  toWorkSlotView,
  WORK_SLOT_INCLUDE,
  WorkSlotsService,
} from '../work-slots/work-slots.service';
import { syncAppointmentWindow } from '../work-slots/appointment-window';
import {
  appointmentTiming,
  assertDayOnlyInput,
  scheduledDateString,
} from '../work-slots/slot-timing';
import {
  buildJobsLabel,
  coverJobs,
  generalVisits,
} from '../work-slots/job-coverage';
import { loadOwnerJobs } from '../work-slots/owner-jobs';
import { ConvertAppointmentToWorkOrderDto } from './dto/convert-to-work-order.dto';
import {
  AppointmentJobInputDto,
  CreateAppointmentDto,
  SplitAppointmentJobsDto,
} from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';

type TxClient = Prisma.TransactionClient;
type NormalizedAppointmentJob = {
  id: string | null;
  name: string;
  description: string | null;
  durationMinutes: number;
  position: number;
  requiresBay: boolean;
  estimateSource: EstimateSource;
  estimateConfidence: string | null;
  estimateId: string | null;
};

const TEMP_WITH_VEHICLE_MESSAGE =
  'No se pueden indicar marca o modelo temporales con un vehículo registrado';

const appointmentInclude = {
  customer: { select: { id: true, name: true, phone: true } },
  vehicle: { select: { id: true, plate: true, brand: true, model: true } },
  workOrder: { select: { id: true, internalNumber: true, status: true } },
  jobs: {
    orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  slots: {
    include: WORK_SLOT_INCLUDE,
    orderBy: [
      { startAt: { sort: 'asc' as const, nulls: 'last' as const } },
      { createdAt: 'asc' as const },
    ],
  },
} satisfies Prisma.AppointmentInclude;

type AppointmentWithRelations = Prisma.AppointmentGetPayload<{
  include: typeof appointmentInclude;
}>;

/** Estados en los que la cita todavía espera al vehículo. */
const OPEN_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
];

function toAppointmentView(appointment: AppointmentWithRelations) {
  const { slots, ...rest } = appointment;
  return {
    ...rest,
    /** Día de una cita sin hora ('AAAA-MM-DD'); null si tiene hora. */
    scheduledDate: scheduledDateString(rest),
    /** TIMED (con hora), DAY_ONLY (solo el día; `startAt` son las 00:00 locales) o UNSCHEDULED (sin organizar). */
    timing: appointmentTiming(rest, slots),
    slots: slots.map(toWorkSlotView),
  };
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workOrdersService: WorkOrdersService,
    private readonly workOrderTimeMetrics: WorkOrderTimeMetricsService,
    private readonly workSlots: WorkSlotsService,
    private readonly capacity: CapacityService,
  ) {}

  async list(tenantId: string, query: ListAppointmentsQueryDto) {
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const start = utcRangeForLocalDate(query.from, timeZone).start;
    const end = utcRangeForLocalDate(query.to, timeZone).end;
    const appointments = await this.prisma.appointment.findMany({
      where: TenantPrisma.where(tenantId, {
        startAt: { lt: end },
        endAt: { gt: start },
      }),
      include: appointmentInclude,
      orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
    });
    return appointments.map(toAppointmentView);
  }

  async get(tenantId: string, id: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: appointmentInclude,
    });
    if (!appointment) throw new NotFoundException('Cita no encontrada');
    return toAppointmentView(appointment);
  }

  async create(
    tenantId: string,
    userId: string,
    dto: CreateAppointmentDto,
    /** Uso interno (importación de calendarios); no llega desde la API. */
    internal: { importKey?: string; allowMissingVehicle?: boolean } = {},
  ) {
    const createdSlotIds: string[] = [];
    const id = await this.prisma.$transaction(
      async (tx) => {
        const normalized = this.normalizePayload(dto);
        const jobs = this.normalizeJobs(dto.jobs);
        const title = normalized.title || this.buildAppointmentTitle(jobs);

        if (
          normalized.vehicleId &&
          (normalized.vehicleBrandText || normalized.vehicleModelText)
        ) {
          throw new BadRequestException(TEMP_WITH_VEHICLE_MESSAGE);
        }

        // Cita de continuación: hereda cliente y vehículo de la OT.
        let customerId = normalized.customerId;
        let vehicleId = normalized.vehicleId;
        if (dto.workOrderId) {
          const workOrder = await tx.workOrder.findFirst({
            where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
            select: {
              id: true,
              invoicedAt: true,
              status: true,
              customerId: true,
              vehicleId: true,
              vehiclePlateText: true,
              vehicleBrandText: true,
              vehicleModelText: true,
            },
          });
          if (!workOrder)
            throw new NotFoundException('Orden de trabajo no encontrada');
          if (
            workOrder.invoicedAt ||
            workOrder.status === WorkOrderStatus.CANCELLED ||
            workOrder.status === WorkOrderStatus.DELIVERED
          ) {
            throw new ConflictException(
              'La orden está cerrada: no se le pueden añadir citas',
            );
          }
          customerId = customerId ?? workOrder.customerId;
          vehicleId = vehicleId ?? workOrder.vehicleId;
          normalized.vehiclePlateText =
            normalized.vehiclePlateText ?? workOrder.vehiclePlateText;
          normalized.vehicleBrandText =
            normalized.vehicleBrandText ?? workOrder.vehicleBrandText;
          normalized.vehicleModelText =
            normalized.vehicleModelText ?? workOrder.vehicleModelText;
        }

        await this.validateOptionalRelations(
          tenantId,
          customerId,
          vehicleId,
          tx,
        );
        if (!internal.allowMissingVehicle) {
          this.validateTemporaryVehicleData(
            vehicleId,
            normalized.vehiclePlateText,
          );
        }

        const totalMinutes = jobs.reduce(
          (sum, job) => sum + job.durationMinutes,
          0,
        );
        const slotInputs: WorkSlotInputDto[] = dto.slots?.length
          ? dto.slots
          : [
              {
                label: title,
                durationMinutes: totalMinutes,
                startAt: dto.startAt ?? null,
                scheduledDate: dto.scheduledDate ?? null,
              },
            ];
        for (const input of slotInputs) assertDayOnlyInput(input);
        const main = slotInputs[0];
        if (!main.startAt && !main.scheduledDate && !main.autoPlace) {
          throw new BadRequestException(
            'Indica fecha y hora (o solo el día) del slot principal, o deja que se coloque solo',
          );
        }

        const sourceCalendarEvent = dto.sourceCalendarEventId
          ? await this.resolveSourceCalendarEvent(
              tenantId,
              dto.sourceCalendarEventId,
              tx,
            )
          : null;

        const placeholder = main.startAt ? new Date(main.startAt) : new Date();
        const appointment = await tx.appointment.create({
          data: TenantPrisma.createData(tenantId, {
            sourceCalendarEventId: sourceCalendarEvent?.id ?? null,
            workOrderId: dto.workOrderId ?? null,
            startAt: placeholder,
            endAt: new Date(
              placeholder.getTime() + main.durationMinutes * 60_000,
            ),
            customerId,
            vehicleId,
            customerContactName: customerId
              ? null
              : normalized.customerContactName,
            customerContactPhone: customerId
              ? null
              : normalized.customerContactPhone,
            vehiclePlateText: vehicleId ? null : normalized.vehiclePlateText,
            vehicleBrandText: vehicleId ? null : normalized.vehicleBrandText,
            vehicleModelText: vehicleId ? null : normalized.vehicleModelText,
            title,
            notes: normalized.notes,
            // "Confirmada" ya no se usa: toda cita por llegar está pendiente.
            status:
              dto.status && dto.status !== AppointmentStatus.CONFIRMED
                ? dto.status
                : AppointmentStatus.SCHEDULED,
            createdByUserId: userId,
            importKey: internal.importKey ?? null,
            jobs: {
              create: jobs.map((job) =>
                TenantPrisma.createData(tenantId, {
                  name: job.name,
                  description: job.description,
                  durationMinutes: job.durationMinutes,
                  position: job.position,
                  requiresBay: job.requiresBay,
                  estimateSource: job.estimateSource,
                  estimateConfidence: job.estimateConfidence,
                }),
              ),
            },
          }),
          select: { id: true },
        });
        await this.linkAcceptedEstimates(tx, tenantId, appointment.id, jobs);

        // Las visitas con fecha primero; las automáticas se colocan detrás, una tras otra.
        const datedEnds: number[] = [];
        let notBefore = new Date();
        const ordered = [...slotInputs.entries()].sort(
          ([, a], [, b]) =>
            Number(Boolean(b.startAt)) - Number(Boolean(a.startAt)),
        );
        for (const [index, slot] of ordered) {
          if (!slot.startAt && slot.autoPlace && datedEnds.length > 0) {
            notBefore = new Date(Math.max(notBefore.getTime(), ...datedEnds));
          }
          const created = await this.workSlots.createInTx(
            tx,
            tenantId,
            userId,
            {
              ...slot,
              appointmentId: appointment.id,
              workOrderId: dto.workOrderId ?? null,
            },
            { notBefore },
          );
          createdSlotIds.push(created.id);
          if (created.endAt) {
            if (slot.startAt) datedEnds.push(created.endAt.getTime());
            else notBefore = created.endAt;
          }
          if (index === 0 && !created.startAt && !created.scheduledDate) {
            throw new ConflictException(
              'No hay ningún hueco libre para la primera visita en las próximas semanas. Elige la fecha a mano.',
            );
          }
        }
        await this.workSlots.syncAppointmentWindow(
          tx,
          tenantId,
          appointment.id,
        );

        if (sourceCalendarEvent) {
          await tx.agendaEvent.update({
            where: { id: sourceCalendarEvent.id },
            data: { eventType: 'WORK' },
          });
        }
        return appointment.id;
      },
      { timeout: 20_000 },
    );
    return this.withConflicts(tenantId, id, createdSlotIds);
  }

  /** La cita con los avisos (solapes, fuera de horario…) de las visitas indicadas. */
  private async withConflicts(tenantId: string, id: string, slotIds: string[]) {
    const [appointment, conflicts] = await Promise.all([
      this.get(tenantId, id),
      this.workSlots.conflictsFor(tenantId, slotIds),
    ]);
    return {
      ...appointment,
      conflicts: Object.fromEntries(conflicts),
      warnings: [...conflicts.values()]
        .flat()
        .filter((c) => !c.info)
        .map((c) => c.message),
    };
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateAppointmentDto,
    userId: string | null = null,
  ) {
    let touchedSlotIds: string[] = [];
    await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.appointment.findFirst({
          where: TenantPrisma.where(tenantId, { id }),
        });
        if (!existing) throw new NotFoundException('Cita no encontrada');
        if (dto.slots && existing.status === AppointmentStatus.COMPLETED) {
          throw new ConflictException(
            'El vehículo ya se ha recibido: gestiona las visitas desde la orden de trabajo',
          );
        }
        if (
          dto.slots &&
          (existing.status === AppointmentStatus.CANCELLED ||
            existing.status === AppointmentStatus.NO_SHOW)
        ) {
          throw new ConflictException(
            'La cita está anulada: reactívala antes de cambiar sus visitas',
          );
        }

        const nextJobs =
          dto.jobs !== undefined ? this.normalizeJobs(dto.jobs) : null;
        const has = (key: keyof UpdateAppointmentDto) =>
          Object.prototype.hasOwnProperty.call(dto, key);
        const nextCustomerId = has('customerId')
          ? (dto.customerId ?? null)
          : existing.customerId;
        const nextVehicleId = has('vehicleId')
          ? (dto.vehicleId ?? null)
          : existing.vehicleId;
        const nextContactName = has('customerContactName')
          ? dto.customerContactName?.trim() || null
          : existing.customerContactName;
        const nextContactPhone = has('customerContactPhone')
          ? dto.customerContactPhone?.trim() || null
          : existing.customerContactPhone;
        const nextPlate = has('vehiclePlateText')
          ? dto.vehiclePlateText?.trim().toUpperCase() || null
          : existing.vehiclePlateText;
        const nextBrand = has('vehicleBrandText')
          ? normalizeTempText(dto.vehicleBrandText)
          : existing.vehicleBrandText;
        const nextModel = has('vehicleModelText')
          ? normalizeTempText(dto.vehicleModelText)
          : existing.vehicleModelText;
        if (
          nextVehicleId &&
          (normalizeTempText(dto.vehicleBrandText) ||
            normalizeTempText(dto.vehicleModelText))
        ) {
          throw new BadRequestException(TEMP_WITH_VEHICLE_MESSAGE);
        }
        const nextTitle =
          dto.title !== undefined
            ? dto.title.trim()
            : nextJobs
              ? this.buildAppointmentTitle(nextJobs)
              : existing.title;
        if (!nextTitle)
          throw new BadRequestException('El título es obligatorio');

        await this.validateOptionalRelations(
          tenantId,
          nextCustomerId,
          nextVehicleId,
          tx,
        );
        this.validateTemporaryVehicleData(nextVehicleId, nextPlate);

        await tx.appointment.update({
          where: { id: existing.id },
          data: {
            customerId: nextCustomerId,
            vehicleId: nextVehicleId,
            customerContactName: nextCustomerId ? null : nextContactName,
            customerContactPhone: nextCustomerId ? null : nextContactPhone,
            vehiclePlateText: nextVehicleId ? null : nextPlate,
            vehicleBrandText: nextVehicleId ? null : nextBrand,
            vehicleModelText: nextVehicleId ? null : nextModel,
            title: nextTitle,
            notes:
              dto.notes !== undefined ? dto.notes?.trim() || null : undefined,
          },
        });

        if (nextJobs) {
          // Los que ya existían se actualizan (conservan su visita); los demás se crean o se borran.
          const current = await tx.appointmentJob.findMany({
            where: TenantPrisma.where(tenantId, { appointmentId: existing.id }),
            select: { id: true },
          });
          const currentIds = new Set(current.map((job) => job.id));
          const keptIds = new Set(
            nextJobs
              .map((job) => job.id)
              .filter((jobId): jobId is string =>
                Boolean(jobId && currentIds.has(jobId)),
              ),
          );
          await tx.appointmentJob.deleteMany({
            where: TenantPrisma.where(tenantId, {
              appointmentId: existing.id,
              id: { notIn: [...keptIds] },
            }),
          });
          for (const job of nextJobs) {
            const data = {
              name: job.name,
              description: job.description,
              requiresBay: job.requiresBay,
              estimateSource: job.estimateSource,
              estimateConfidence: job.estimateConfidence,
              durationMinutes: job.durationMinutes,
              position: job.position,
            };
            if (job.id && keptIds.has(job.id)) {
              await tx.appointmentJob.update({ where: { id: job.id }, data });
            } else {
              await tx.appointmentJob.create({
                data: TenantPrisma.createData(tenantId, {
                  appointmentId: existing.id,
                  ...data,
                }),
              });
            }
          }
          await this.linkAcceptedEstimates(tx, tenantId, existing.id, nextJobs);
        }

        if (dto.slots) {
          // Una cita creada sin fecha ("En otra visita") puede seguir sin fecha.
          const hadDated = await tx.workSlot.count({
            where: TenantPrisma.where(tenantId, {
              appointmentId: existing.id,
              OR: [
                { startAt: { not: null } },
                { scheduledDate: { not: null } },
              ],
              status: { not: WorkSlotStatus.CANCELLED },
            }),
          });
          touchedSlotIds = await this.workSlots.syncOwnerSlots(
            tx,
            tenantId,
            { appointmentId: existing.id, workOrderId: existing.workOrderId },
            dto.slots,
            { userId, requireDated: !existing.workOrderId && hadDated > 0 },
          );
        }
      },
      { timeout: 20_000 },
    );
    return this.withConflicts(tenantId, id, touchedSlotIds);
  }

  /** Confirmar, cancelar, no presentado o volver a pendiente. */
  async setStatus(tenantId: string, id: string, status: AppointmentStatus) {
    const appointment = await this.prisma.appointment.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, status: true },
    });
    if (!appointment) throw new NotFoundException('Cita no encontrada');
    if (status === AppointmentStatus.COMPLETED) {
      throw new BadRequestException(
        'Para completar la cita usa "Recibir vehículo"',
      );
    }
    if (status === AppointmentStatus.CONFIRMED) {
      throw new BadRequestException('El estado "Confirmada" ya no se usa');
    }
    if (appointment.status === AppointmentStatus.COMPLETED) {
      throw new ConflictException(
        'El vehículo ya se ha recibido: gestiona el trabajo desde la orden',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.appointment.update({ where: { id }, data: { status } });
      if (
        status === AppointmentStatus.CANCELLED ||
        status === AppointmentStatus.NO_SHOW
      ) {
        // Libera la agenda.
        await tx.workSlot.updateMany({
          where: TenantPrisma.where(tenantId, {
            appointmentId: id,
            status: {
              in: [WorkSlotStatus.PLANNED, WorkSlotStatus.UNSCHEDULED],
            },
          }),
          data: { status: WorkSlotStatus.CANCELLED },
        });
      } else if (!OPEN_APPOINTMENT_STATUSES.includes(appointment.status)) {
        // Reactivar una cita cancelada: sus slots vuelven a ocupar agenda.
        await tx.workSlot.updateMany({
          where: TenantPrisma.where(tenantId, {
            appointmentId: id,
            status: WorkSlotStatus.CANCELLED,
            OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
          }),
          data: { status: WorkSlotStatus.PLANNED },
        });
        await tx.workSlot.updateMany({
          where: TenantPrisma.where(tenantId, {
            appointmentId: id,
            status: WorkSlotStatus.CANCELLED,
            startAt: null,
            scheduledDate: null,
          }),
          data: { status: WorkSlotStatus.UNSCHEDULED },
        });
      }
    });
    return this.get(tenantId, id);
  }

  async remove(tenantId: string, id: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!appointment) throw new NotFoundException('Cita no encontrada');
    await this.prisma.$transaction(async (tx) => {
      // Los slots que ya pertenecen a una OT se conservan en la OT.
      await tx.workSlot.updateMany({
        where: TenantPrisma.where(tenantId, {
          appointmentId: id,
          workOrderId: { not: null },
        }),
        data: { appointmentId: null },
      });
      await tx.appointment.deleteMany({
        where: TenantPrisma.where(tenantId, { id }),
      });
    });
    return { success: true };
  }

  /**
   * Recibir el vehículo: crea la OT (o registra la entrada en la OT de la que
   * es continuación), le pasa los trabajos y los slots y completa la cita.
   */
  async receiveVehicle(
    tenantId: string,
    appointmentId: string,
    dto: ConvertAppointmentToWorkOrderDto = {},
    capturedByUserId?: string,
  ) {
    const createdWorkOrderId = await this.prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({
        where: TenantPrisma.where(tenantId, { id: appointmentId }),
        include: {
          jobs: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
        },
      });
      if (!appointment) throw new NotFoundException('Cita no encontrada');
      if (
        appointment.status === AppointmentStatus.CANCELLED ||
        appointment.status === AppointmentStatus.NO_SHOW
      ) {
        throw new ConflictException('La cita está cancelada');
      }
      if (appointment.status === AppointmentStatus.COMPLETED) {
        throw new ConflictException(
          'El vehículo de esta cita ya se ha recibido',
        );
      }

      let workOrderId = appointment.workOrderId;
      let created = false;
      if (workOrderId) {
        // Continuación de una OT: el vehículo vuelve al taller.
        await tx.workOrder.updateMany({
          where: TenantPrisma.where(tenantId, { id: workOrderId }),
          data: {
            checkedInAt: new Date(),
            checkedOutAt: null,
            ...(dto.km !== undefined && dto.km !== null ? { km: dto.km } : {}),
            ...(dto.fuelLevel !== undefined && dto.fuelLevel !== null
              ? { fuelLevel: dto.fuelLevel }
              : {}),
            ...(dto.priority ? { priority: dto.priority } : {}),
            ...(dto.promisedAt !== undefined
              ? { promisedAt: dto.promisedAt ? new Date(dto.promisedAt) : null }
              : {}),
          },
        });
      } else {
        const workOrder =
          await this.workOrdersService.createFromAppointmentPartial(
            tenantId,
            {
              // Sin campo: el título de la cita. Con campo vacío: sin título (se verá la matrícula).
              title: Object.prototype.hasOwnProperty.call(dto, 'title')
                ? dto.title?.trim() || null
                : appointment.title.trim() || null,
              customerId: Object.prototype.hasOwnProperty.call(
                dto,
                'customerId',
              )
                ? (dto.customerId ?? null)
                : (appointment.customerId ?? null),
              vehicleId: Object.prototype.hasOwnProperty.call(dto, 'vehicleId')
                ? (dto.vehicleId ?? null)
                : (appointment.vehicleId ?? null),
              customerContactName: appointment.customerId
                ? null
                : appointment.customerContactName,
              customerContactPhone: appointment.customerId
                ? null
                : appointment.customerContactPhone,
              vehiclePlateText: appointment.vehicleId
                ? null
                : appointment.vehiclePlateText,
              // Con vehículo definitivo (de la cita o elegido al recibir) no hay datos temporales.
              vehicleBrandText:
                appointment.vehicleId || dto.vehicleId
                  ? null
                  : appointment.vehicleBrandText,
              vehicleModelText:
                appointment.vehicleId || dto.vehicleId
                  ? null
                  : appointment.vehicleModelText,
              km: dto.km ?? null,
              fuelLevel: dto.fuelLevel ?? null,
              notes: this.buildWorkOrderNotesFromAppointment(
                appointment,
                dto.notes,
              ),
              consentSignature: dto.consentSignature,
              promisedAt: dto.promisedAt ?? null,
            },
            tx,
            capturedByUserId,
          );
        workOrderId = workOrder.id;
        created = true;
        if (dto.priority) {
          await tx.workOrder.updateMany({
            where: TenantPrisma.where(tenantId, { id: workOrderId }),
            data: { priority: dto.priority },
          });
        }

        // Cada trabajo pasa a servicio de la OT y conserva la visita en la que estaba planificado.
        const jobs = appointment.jobs.length
          ? appointment.jobs.map((job, index) => ({
              name: job.name,
              description: job.description,
              durationMinutes: job.durationMinutes,
              position: job.position ?? index,
              workSlotId: job.workSlotId,
            }))
          : [
              {
                name: appointment.title,
                description: appointment.notes,
                durationMinutes: this.diffMinutes(
                  appointment.startAt,
                  appointment.endAt,
                ),
                position: 0,
                workSlotId: null as string | null,
              },
            ];
        // El primer trabajo (menor posición) es el servicio principal de la OT.
        const principalPosition = Math.min(...jobs.map((job) => job.position));
        const principalIndex = jobs.findIndex(
          (job) => job.position === principalPosition,
        );
        await tx.workOrderService.createMany({
          data: jobs.map((job, index) =>
            TenantPrisma.createData(tenantId, {
              workOrderId,
              name: job.name,
              isDefault: index === principalIndex,
              description: job.description?.trim() || null,
              note: null,
              status: 'DRAFT',
              tags: [],
              position: job.position,
              estimatedMinutes: job.durationMinutes,
              workSlotId: job.workSlotId,
            }),
          ),
        });
        await this.workOrderTimeMetrics.recalculateForWorkOrder(
          tenantId,
          workOrderId,
          tx,
        );
      }

      await tx.workSlot.updateMany({
        where: TenantPrisma.where(tenantId, { appointmentId: appointment.id }),
        data: { workOrderId },
      });
      await tx.appointment.update({
        where: { id: appointment.id },
        data: { workOrderId, status: AppointmentStatus.COMPLETED },
      });
      return created ? workOrderId : null;
    });
    // Fuera de la transacción: la estantería no debe impedir recibir el vehículo.
    if (createdWorkOrderId) {
      await this.workOrdersService.assignFreeShelf(
        tenantId,
        createdWorkOrderId,
      );
    }
    return this.get(tenantId, appointmentId);
  }

  /**
   * "En otra visita": los trabajos indicados pasan a una cita nueva (mismo
   * cliente y vehículo), sin fecha, para que el coche vuelva otro día. Se
   * llevan sus visitas sin fecha; si los cubría la visita general, esta se
   * acorta y la cita nueva tiene su propia visita sin fecha.
   */
  async splitJobs(
    tenantId: string,
    id: string,
    dto: SplitAppointmentJobsDto,
    userId: string,
  ) {
    const newId = await this.prisma.$transaction(
      async (tx) => {
        const appointment = await tx.appointment.findFirst({
          where: TenantPrisma.where(tenantId, { id }),
        });
        if (!appointment) throw new NotFoundException('Cita no encontrada');
        if (!OPEN_APPOINTMENT_STATUSES.includes(appointment.status)) {
          throw new ConflictException(
            'Solo se pueden separar trabajos de una cita pendiente',
          );
        }
        const loaded = await loadOwnerJobs(tx, tenantId, {
          kind: 'APPOINTMENT',
          id,
        });
        if (!loaded) throw new NotFoundException('Cita no encontrada');
        const ids = [...new Set(dto.jobIds)];
        const timeZone = await this.capacity.getTimeZone(tenantId);
        const today = todayInZone(timeZone);
        const dayStart = utcRangeForLocalDate(today, timeZone).start;
        const covered = coverJobs(loaded.jobs, loaded.visits, dayStart, {
          doneVisitCoversLaterJobs: true,
          todayDate: today,
        });
        const moving = covered.filter((job) => job.id && ids.includes(job.id));
        if (moving.length !== ids.length)
          throw new BadRequestException(
            'Algún trabajo no pertenece a esta cita',
          );
        if (moving.length === loaded.jobs.length) {
          throw new BadRequestException(
            'La cita se quedaría sin trabajos: muévela entera',
          );
        }
        const staying = covered.filter(
          (job) => !job.id || !ids.includes(job.id),
        );

        const now = new Date();
        const minutes = moving.reduce(
          (sum, job) => sum + (job.remainingMinutes ?? 0),
          0,
        );
        const created = await tx.appointment.create({
          data: TenantPrisma.createData(tenantId, {
            workOrderId: appointment.workOrderId,
            startAt: now,
            endAt: new Date(now.getTime() + Math.max(15, minutes) * 60_000),
            customerId: appointment.customerId,
            vehicleId: appointment.vehicleId,
            customerContactName: appointment.customerContactName,
            customerContactPhone: appointment.customerContactPhone,
            vehiclePlateText: appointment.vehiclePlateText,
            vehicleBrandText: appointment.vehicleBrandText,
            vehicleModelText: appointment.vehicleModelText,
            title: this.buildAppointmentTitle(moving),
            notes: null,
            status: AppointmentStatus.SCHEDULED,
            createdByUserId: userId,
          }),
          select: { id: true },
        });
        await tx.appointmentJob.updateMany({
          where: TenantPrisma.where(tenantId, {
            appointmentId: id,
            id: { in: ids },
          }),
          data: { appointmentId: created.id },
        });
        for (const [index, job] of moving.entries()) {
          await tx.appointmentJob.update({
            where: { id: job.id! },
            data: { position: index },
          });
        }
        for (const [index, job] of staying
          .filter((item) => item.id)
          .entries()) {
          await tx.appointmentJob.update({
            where: { id: job.id! },
            data: { position: index },
          });
        }

        // Visitas: las enlazadas que solo cubren trabajos que se van, se van con ellos.
        const general = generalVisits(loaded.jobs, loaded.visits);
        const linkedVisitIds = new Set(
          moving
            .filter((job) => job.visit && !job.viaGeneral)
            .map((job) => job.visit!.id),
        );
        for (const visitId of linkedVisitIds) {
          const sharesWithStaying = staying.some(
            (job) => job.visit?.id === visitId && !job.viaGeneral,
          );
          const visit = loaded.visits.find((item) => item.id === visitId)!;
          if (
            !sharesWithStaying &&
            (visit.status === WorkSlotStatus.UNSCHEDULED ||
              visit.status === WorkSlotStatus.PLANNED)
          ) {
            await tx.workSlot.update({
              where: { id: visitId },
              data: { appointmentId: created.id },
            });
          }
        }
        // Los que cubría la visita general: la cita nueva tiene su propia visita sin fecha.
        const fromGeneral = moving.filter(
          (job) => job.viaGeneral || !job.visit,
        );
        if (fromGeneral.length > 0) {
          const durationMinutes = Math.max(
            15,
            fromGeneral.reduce(
              (sum, job) => sum + (job.remainingMinutes ?? 0),
              0,
            ),
          );
          const slot = await tx.workSlot.create({
            data: TenantPrisma.createData(tenantId, {
              appointmentId: created.id,
              workOrderId: appointment.workOrderId,
              label: buildJobsLabel(fromGeneral.map((job) => job.name)),
              durationMinutes,
              status: WorkSlotStatus.UNSCHEDULED,
              createdByUserId: userId,
            }),
          });
          await tx.appointmentJob.updateMany({
            where: TenantPrisma.where(tenantId, {
              id: { in: fromGeneral.map((job) => job.id!) },
            }),
            data: { workSlotId: slot.id },
          });
          const source = general.length === 1 ? general[0] : null;
          if (
            source &&
            (source.status === WorkSlotStatus.PLANNED ||
              source.status === WorkSlotStatus.UNSCHEDULED)
          ) {
            const remaining = staying.filter(
              (job) => job.viaGeneral && job.visit?.id === source.id,
            );
            const nextMinutes = remaining.every(
              (job) => job.remainingMinutes != null,
            )
              ? remaining.reduce(
                  (sum, job) => sum + (job.remainingMinutes ?? 0),
                  0,
                )
              : source.durationMinutes - durationMinutes;
            const sourceMinutes = Math.max(15, nextMinutes);
            await tx.workSlot.update({
              where: { id: source.id },
              data: {
                durationMinutes: sourceMinutes,
                label: remaining.length
                  ? buildJobsLabel(
                      remaining.map((job) => job.name),
                      source.label,
                    )
                  : undefined,
                endAt: source.startAt
                  ? await this.capacity.computeEnd(
                      tenantId,
                      source.startAt,
                      sourceMinutes,
                      source.mechanicId,
                      tx,
                    )
                  : null,
              },
            });
          }
        }

        // El título de la cita original se rehace si era el automático.
        const originalJobs = loaded.jobs.filter((job) => job.id);
        if (appointment.title === this.buildAppointmentTitle(originalJobs)) {
          await tx.appointment.update({
            where: { id },
            data: {
              title: this.buildAppointmentTitle(
                staying.filter((job) => job.id),
              ),
            },
          });
        }
        await syncAppointmentWindow(tx, tenantId, id);
        // Si se lleva una visita de solo día, la cita nueva toma su día.
        const movedDayOnly = [...linkedVisitIds].some((visitId) => {
          const visit = loaded.visits.find((item) => item.id === visitId);
          return Boolean(visit?.scheduledDate);
        });
        if (movedDayOnly) await syncAppointmentWindow(tx, tenantId, created.id);
        return created.id;
      },
      { timeout: 20_000 },
    );
    return this.get(tenantId, newId);
  }

  /** @deprecated Usar receiveVehicle. */
  convertToWorkOrder(
    tenantId: string,
    appointmentId: string,
    dto: ConvertAppointmentToWorkOrderDto = {},
    capturedByUserId?: string,
  ) {
    return this.receiveVehicle(tenantId, appointmentId, dto, capturedByUserId);
  }

  private normalizePayload(dto: CreateAppointmentDto) {
    return {
      customerId: dto.customerId ?? null,
      vehicleId: dto.vehicleId ?? null,
      customerContactName: dto.customerContactName?.trim() || null,
      customerContactPhone: dto.customerContactPhone?.trim() || null,
      vehiclePlateText: dto.vehiclePlateText?.trim().toUpperCase() || null,
      vehicleBrandText: normalizeTempText(dto.vehicleBrandText),
      vehicleModelText: normalizeTempText(dto.vehicleModelText),
      title: dto.title?.trim() || null,
      notes: dto.notes?.trim() || null,
    };
  }

  /** Guarda qué estimación se aceptó para cada trabajo (precisión del estimador). */
  private async linkAcceptedEstimates(
    tx: Prisma.TransactionClient,
    tenantId: string,
    appointmentId: string,
    jobs: NormalizedAppointmentJob[],
  ) {
    if (!jobs.some((job) => job.estimateId)) return;
    const created = await tx.appointmentJob.findMany({
      where: TenantPrisma.where(tenantId, { appointmentId }),
      select: { id: true, position: true },
    });
    for (const job of jobs) {
      if (!job.estimateId) continue;
      const row = created.find((item) => item.position === job.position);
      if (!row) continue;
      await tx.jobEstimate.updateMany({
        where: TenantPrisma.where(tenantId, { id: job.estimateId }),
        data: {
          appointmentJobId: row.id,
          acceptedMinutes: job.durationMinutes,
        },
      });
    }
  }

  private normalizeJobs(
    jobs: AppointmentJobInputDto[],
  ): NormalizedAppointmentJob[] {
    if (!Array.isArray(jobs) || jobs.length === 0) {
      throw new BadRequestException('Añade al menos un trabajo a la cita');
    }
    return jobs.map((job, index) => {
      const name = job.name?.trim();
      if (!name)
        throw new BadRequestException('Cada trabajo necesita un nombre');
      if (!Number.isInteger(job.durationMinutes) || job.durationMinutes <= 0) {
        throw new BadRequestException(
          'La duración de cada trabajo debe ser mayor que 0',
        );
      }
      return {
        id: job.id ?? null,
        name,
        description: job.description?.trim() || null,
        durationMinutes: job.durationMinutes,
        position: job.position ?? index,
        requiresBay: job.requiresBay ?? false,
        estimateSource: job.estimateSource ?? EstimateSource.MANUAL,
        estimateConfidence: job.estimateConfidence ?? null,
        estimateId: job.estimateId ?? null,
      };
    });
  }

  private buildAppointmentTitle(
    jobs: Pick<NormalizedAppointmentJob, 'name'>[],
  ) {
    if (jobs.length === 1) return jobs[0].name;
    const preview = jobs
      .slice(0, 2)
      .map((job) => job.name)
      .join(', ');
    return `${jobs.length} trabajos: ${preview}${jobs.length > 2 ? '…' : ''}`;
  }

  private diffMinutes(startAt: Date, endAt: Date) {
    return Math.max(
      1,
      Math.floor((endAt.getTime() - startAt.getTime()) / 60_000),
    );
  }

  private validateTemporaryVehicleData(
    vehicleId: string | null | undefined,
    vehiclePlateText: string | null | undefined,
  ) {
    if (!vehicleId && !vehiclePlateText) {
      throw new BadRequestException(
        'Indica el vehículo o, al menos, su matrícula',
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
      if (!customer) throw new NotFoundException('Cliente no encontrado');
    }
    if (vehicleId) {
      const vehicle = await tx.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: vehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehículo no encontrado');
      if (customerId && vehicle.customerId !== customerId) {
        throw new BadRequestException(
          'El vehículo no pertenece al cliente seleccionado',
        );
      }
    }
  }

  private async resolveSourceCalendarEvent(
    tenantId: string,
    id: string,
    tx: TxClient,
  ) {
    const event = await tx.agendaEvent.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, appointment: { select: { id: true } } },
    });
    if (!event) throw new NotFoundException('Evento de agenda no encontrado');
    if (event.appointment) {
      throw new BadRequestException('Este evento ya se ha convertido en cita');
    }
    return event;
  }

  /** Notas de la cita + notas de recepción (el título de la cita va al título de la OT). */
  private buildWorkOrderNotesFromAppointment(
    appointment: { notes?: string | null },
    receptionNotes?: string | null,
  ) {
    const lines: string[] = [];
    if (appointment.notes?.trim()) lines.push(appointment.notes.trim());
    if (receptionNotes?.trim()) lines.push(receptionNotes.trim());
    return lines.length ? lines.join('\n') : null;
  }
}
