import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  AppointmentStatus,
  Prisma,
  PushKind,
  WorkOrderStatus,
  WorkOrderStatusChangeSource,
  WorkSlotStatus,
  WorkSlotWaitingReason,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { PushTarget } from '../push/lib/push-kinds';
import { PushService } from '../push/push.service';
import {
  CapacityService,
  PlacementConflict,
} from '../capacity/capacity.service';
import {
  dateOnlyToDb,
  dbToDateOnly,
  todayInZone,
  utcRangeForLocalDate,
  utcToZoned,
} from '../common/time/zoned-time';
import { FINISHED_WORK_ORDER_STATUSES } from '../work-orders/lib/work-order-status';
import { WORK_ORDER_INVOICED_MESSAGE } from '../work-orders/lib/work-order-edit-guard';
import { WorkOrderStatusService } from '../work-orders/work-order-status.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import {
  CreateWorkSlotDto,
  SlotSyncItemDto,
  UpdateWorkSlotDto,
  WorkSlotInputDto,
} from './dto/work-slots.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** Slots que ocupan agenda (se pintan en el calendario). */
export {
  ACTIVE_SLOT_STATUSES,
  WORK_SLOT_INCLUDE,
  toWorkSlotView,
} from './work-slot-view';
export type { WorkSlotView, WorkSlotWithRelations } from './work-slot-view';
import {
  ACTIVE_SLOT_STATUSES,
  WORK_SLOT_INCLUDE,
  toWorkSlotView,
} from './work-slot-view';
import { syncAppointmentWindow } from './appointment-window';
import { closeWorkOrderSlots } from './close-work-order-slots';
import { assertDayOnlyInput } from './slot-timing';
import type { WorkSlotView } from './work-slot-view';
import {
  buildJobsLabel,
  coverJobs,
  generalVisits,
  isMissedVisit,
} from './job-coverage';
import { loadOwnerJobs, ownerOf, setJobsVisit } from './owner-jobs';
import { findDefaultService } from '../work-order-services/lib/default-service';

@Injectable()
export class WorkSlotsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capacity: CapacityService,
    private readonly statusService: WorkOrderStatusService,
    private readonly timeMetrics: WorkOrderTimeMetricsService,
    // Opcional: los specs que construyen el servicio a mano no lo pasan (sin él no hay avisos).
    @Optional() private readonly push?: PushService,
  ) {}

  onModuleInit() {
    // Los cambios de estado de la OT mueven sus slots (misma transacción).
    this.statusService.registerHook(async (db, event) => {
      await this.onWorkOrderStatusChange(
        db,
        event.tenantId,
        event.workOrderId,
        event.toStatus,
        event.fromStatus,
      );
    });
  }

  // ---------------------------------------------------------------- lecturas

  async listRange(tenantId: string, from: string, to: string) {
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const start = utcRangeForLocalDate(from, timeZone).start;
    const end = utcRangeForLocalDate(to, timeZone).end;
    const slots = await this.prisma.workSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        status: { in: ACTIVE_SLOT_STATUSES },
        startAt: { lt: end },
        endAt: { gt: start },
      }),
      include: WORK_SLOT_INCLUDE,
      orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
    });
    return slots.map(toWorkSlotView);
  }

  /** Visitas de solo día (sin hora) cuyo día cae en el rango (fechas locales del taller). */
  async listDayOnlyRange(tenantId: string, from: string, to: string) {
    const slots = await this.prisma.workSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        status: WorkSlotStatus.PLANNED,
        startAt: null,
        scheduledDate: { gte: dateOnlyToDb(from), lte: dateOnlyToDb(to) },
      }),
      include: WORK_SLOT_INCLUDE,
      orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }],
    });
    return slots.filter((slot) => slot.scheduledDate).map(toWorkSlotView);
  }

  async listForWorkOrder(tenantId: string, workOrderId: string) {
    const slots = await this.prisma.workSlot.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      include: WORK_SLOT_INCLUDE,
      orderBy: [
        { startAt: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
      ],
    });
    return slots.map(toWorkSlotView);
  }

  /**
   * "Por organizar": slots sin fecha y OTs abiertas sin ningún slot pendiente
   * que todavía tienen trabajo por hacer.
   */
  async listBacklog(tenantId: string) {
    const [slots, workOrders] = await Promise.all([
      this.prisma.workSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          status: WorkSlotStatus.UNSCHEDULED,
          OR: [
            {
              workOrder: {
                is: {
                  invoicedAt: null,
                  status: { notIn: FINISHED_WORK_ORDER_STATUSES },
                },
              },
            },
            {
              workOrderId: null,
              appointment: {
                is: {
                  status: {
                    in: [
                      AppointmentStatus.SCHEDULED,
                      AppointmentStatus.CONFIRMED,
                    ],
                  },
                },
              },
            },
          ],
        }),
        include: WORK_SLOT_INCLUDE,
        orderBy: [{ createdAt: 'asc' }],
      }),
      this.prisma.workOrder.findMany({
        where: TenantPrisma.where(tenantId, {
          invoicedAt: null,
          status: {
            in: [
              WorkOrderStatus.RECEIVED,
              WorkOrderStatus.PENDING_REPAIR,
              WorkOrderStatus.IN_PROGRESS,
            ],
          },
          workSlots: {
            none: {
              status: {
                in: [
                  WorkSlotStatus.PLANNED,
                  WorkSlotStatus.IN_PROGRESS,
                  WorkSlotStatus.UNSCHEDULED,
                ],
              },
            },
          },
        }),
        select: {
          id: true,
          internalNumber: true,
          status: true,
          priority: true,
          promisedAt: true,
          estimatedMinutes: true,
          workedMinutes: true,
          vehiclePlateText: true,
          vehicleBrandText: true,
          vehicleModelText: true,
          customerContactName: true,
          vehicle: { select: { plate: true, brand: true, model: true } },
          customer: { select: { name: true } },
        },
        orderBy: [{ statusChangedAt: 'asc' }],
      }),
    ]);

    return {
      slots: slots.map(toWorkSlotView),
      unplannedWorkOrders: workOrders
        .filter((wo) => wo.estimatedMinutes - wo.workedMinutes > 0)
        .map((wo) => ({
          id: wo.id,
          internalNumber: wo.internalNumber,
          status: wo.status,
          priority: wo.priority,
          promisedAt: wo.promisedAt,
          plate: wo.vehicle?.plate ?? wo.vehiclePlateText ?? null,
          vehicleLabel: wo.vehicle
            ? [wo.vehicle.brand, wo.vehicle.model].filter(Boolean).join(' ') ||
              null
            : temporaryVehicleLabel(wo.vehicleBrandText, wo.vehicleModelText),
          customerName: wo.customer?.name ?? wo.customerContactName ?? null,
          remainingMinutes: Math.max(0, wo.estimatedMinutes - wo.workedMinutes),
        })),
    };
  }

  async get(tenantId: string, id: string) {
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: WORK_SLOT_INCLUDE,
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    return toWorkSlotView(slot);
  }

  // --------------------------------------------------------------- escritura

  async create(tenantId: string, userId: string, dto: CreateWorkSlotDto) {
    if (!dto.workOrderId && !dto.appointmentId) {
      throw new BadRequestException(
        'El slot debe pertenecer a una orden o a una cita',
      );
    }
    const created = await this.prisma.$transaction(async (tx) => {
      let workOrderId = dto.workOrderId ?? null;
      if (dto.appointmentId) {
        const appointment = await tx.appointment.findFirst({
          where: TenantPrisma.where(tenantId, { id: dto.appointmentId }),
          select: { id: true, workOrderId: true },
        });
        if (!appointment) throw new NotFoundException('Cita no encontrada');
        workOrderId = workOrderId ?? appointment.workOrderId;
      }
      if (workOrderId)
        await this.assertWorkOrderPlannable(tx, tenantId, workOrderId);
      const slot = await this.createInTx(tx, tenantId, userId, {
        ...dto,
        workOrderId,
        appointmentId: dto.appointmentId ?? null,
      });
      if (dto.jobIds !== undefined)
        await this.linkJobs(tx, tenantId, slot, dto.jobIds);
      return slot;
    });
    return this.afterWrite(tenantId, created.id);
  }

  /**
   * Planificar trabajos concretos (desde el organizador de Hoy): los enlaza a
   * la visita nueva y ajusta las visitas en las que estaban.
   * - Enlazada pendiente que se queda vacía: se borra.
   * - General pendiente (si es la única): se acorta o, si ya no cubre nada, se borra.
   * - En curso de un día anterior (quedó a medias): se cierra.
   * Sin trabajos (OT o cita entera): solo se cierran las visitas a medias.
   */
  private async linkJobs(
    tx: Prisma.TransactionClient,
    tenantId: string,
    slot: {
      id: string;
      appointmentId: string | null;
      workOrderId: string | null;
    },
    jobIds: string[],
  ) {
    const owner = ownerOf(slot);
    const loaded = await loadOwnerJobs(tx, tenantId, owner);
    if (!loaded) throw new NotFoundException('Orden o cita no encontrada');
    const { dayStart, today } = await this.dayRef(tenantId);
    const ids = [...new Set(jobIds)];
    const visits = loaded.visits.filter((visit) => visit.id !== slot.id);
    const coverOptions = {
      doneVisitCoversLaterJobs: owner.kind === 'APPOINTMENT',
      todayDate: today,
    };
    const before = coverJobs(loaded.jobs, visits, dayStart, coverOptions);
    const selected = before.filter((job) => job.id && ids.includes(job.id));
    if (selected.length !== ids.length) {
      throw new BadRequestException(
        'Algún trabajo no pertenece a esta orden o cita',
      );
    }
    if (selected.some((job) => job.done))
      throw new ConflictException('Algún trabajo ya está hecho');

    const now = new Date();
    const closeIfMissed = async (visit: (typeof visits)[number]) => {
      if (
        visit.status !== WorkSlotStatus.IN_PROGRESS ||
        !isMissedVisit(visit, dayStart, today)
      )
        return false;
      await tx.workSlot.update({
        where: { id: visit.id },
        data: { status: WorkSlotStatus.DONE, completedAt: visit.endAt ?? now },
      });
      return true;
    };

    if (ids.length === 0) {
      // La OT o cita entera: lo que quedó a medias en días anteriores se cierra.
      for (const visit of generalVisits(loaded.jobs, visits))
        await closeIfMissed(visit);
      return;
    }

    await setJobsVisit(tx, tenantId, owner, ids, slot.id);
    const afterJobs = loaded.jobs.map((job) =>
      job.id && ids.includes(job.id) ? { ...job, workSlotId: slot.id } : job,
    );
    const after = coverJobs(afterJobs, loaded.visits, dayStart, coverOptions);
    const general = generalVisits(loaded.jobs, visits).filter(
      (visit) =>
        visit.status === WorkSlotStatus.PLANNED ||
        visit.status === WorkSlotStatus.UNSCHEDULED,
    );
    const sources = new Map(
      selected
        .filter((job) => job.visit)
        .map((job) => [job.visit!.id, job.visit!]),
    );
    const touchedAppointments = new Set<string>(
      slot.appointmentId ? [slot.appointmentId] : [],
    );

    for (const source of sources.values()) {
      if (await closeIfMissed(source)) continue;
      if (
        source.status !== WorkSlotStatus.PLANNED &&
        source.status !== WorkSlotStatus.UNSCHEDULED
      )
        continue;
      const isGeneral = selected.some(
        (job) => job.visit?.id === source.id && job.viaGeneral,
      );
      // Con varias visitas generales no se sabe cuál cubría qué: no se tocan.
      if (isGeneral && general.length !== 1) continue;
      const stillCovered = after.filter(
        (job) => !job.done && job.id && job.visit?.id === source.id,
      );
      if (source.appointmentId) touchedAppointments.add(source.appointmentId);
      if (stillCovered.length === 0) {
        await tx.workSlot.delete({ where: { id: source.id } });
        continue;
      }
      const moved = selected
        .filter((job) => job.visit?.id === source.id)
        .reduce((sum, job) => sum + (job.remainingMinutes ?? 0), 0);
      const allKnown = stillCovered.every(
        (job) => job.remainingMinutes != null,
      );
      const durationMinutes = Math.max(
        15,
        allKnown
          ? stillCovered.reduce(
              (sum, job) => sum + (job.remainingMinutes ?? 0),
              0,
            )
          : source.durationMinutes - moved,
      );
      const relabel = !isGeneral || owner.kind === 'APPOINTMENT';
      await tx.workSlot.update({
        where: { id: source.id },
        data: {
          durationMinutes,
          label: relabel
            ? buildJobsLabel(
                stillCovered.map((job) => job.name),
                source.label,
              )
            : undefined,
          endAt: source.startAt
            ? await this.capacity.computeEnd(
                tenantId,
                source.startAt,
                durationMinutes,
                source.mechanicId,
                tx,
              )
            : null,
        },
      });
    }
    for (const appointmentId of touchedAppointments)
      await syncAppointmentWindow(tx, tenantId, appointmentId);
  }

  /**
   * "Separar por trabajos": una visita por cada trabajo que cubre, seguidas
   * desde la misma hora y en la misma fila. Los trabajos sin tiempo se
   * reparten lo que sobra de la visita original.
   */
  async split(tenantId: string, userId: string, id: string) {
    const createdIds = await this.prisma.$transaction(
      async (tx) => {
        const slot = await tx.workSlot.findFirst({
          where: TenantPrisma.where(tenantId, { id }),
        });
        if (!slot) throw new NotFoundException('Visita no encontrada');
        if (
          slot.status !== WorkSlotStatus.PLANNED &&
          slot.status !== WorkSlotStatus.UNSCHEDULED
        ) {
          throw new ConflictException(
            'Solo se puede separar una visita pendiente',
          );
        }
        if (slot.workOrderId)
          await this.assertWorkOrderPlannable(tx, tenantId, slot.workOrderId);
        const owner = ownerOf(slot);
        const loaded = await loadOwnerJobs(tx, tenantId, owner);
        if (!loaded) throw new NotFoundException('Orden o cita no encontrada');
        const pending = loaded.jobs.filter((job) => job.id && !job.done);
        const linked = pending.filter((job) => job.workSlotId === slot.id);
        const covered =
          linked.length > 0 ? linked : pending.filter((job) => !job.workSlotId);
        if (covered.length < 2)
          throw new BadRequestException(
            'Esta visita no tiene varios trabajos que separar',
          );

        const known = covered.reduce(
          (sum, job) => sum + (job.remainingMinutes ?? 0),
          0,
        );
        const unknown = covered.filter(
          (job) => job.remainingMinutes == null,
        ).length;
        const share =
          unknown > 0
            ? Math.max(
                15,
                Math.round(Math.max(0, slot.durationMinutes - known) / unknown),
              )
            : 0;

        await tx.workSlot.delete({ where: { id: slot.id } });
        const ids: string[] = [];
        let cursor = slot.startAt;
        for (const job of covered) {
          // Cada trabajo empieza en el siguiente momento de trabajo (no en un descanso).
          if (cursor && job !== covered[0]) {
            cursor = await this.capacity.workingStartFrom(
              tenantId,
              cursor,
              slot.mechanicId,
              tx,
            );
          }
          const created = await this.createInTx(
            tx,
            tenantId,
            userId,
            {
              label: job.name.slice(0, 120),
              durationMinutes: job.remainingMinutes ?? share,
              startAt: cursor ? cursor.toISOString() : null,
              scheduledDate: slot.scheduledDate
                ? dbToDateOnly(slot.scheduledDate)
                : null,
              mechanicId: slot.mechanicId,
              bayId: slot.bayId,
              requiresBay: slot.requiresBay,
              notes: slot.notes,
              workOrderId: slot.workOrderId,
              appointmentId: slot.appointmentId,
            },
            { silent: true },
          );
          await setJobsVisit(tx, tenantId, owner, [job.id!], created.id);
          ids.push(created.id);
          cursor = created.endAt ?? cursor;
        }
        if (slot.appointmentId)
          await syncAppointmentWindow(tx, tenantId, slot.appointmentId);
        return ids;
      },
      { timeout: 20_000 },
    );
    const [slots, conflicts] = await Promise.all([
      Promise.all(createdIds.map((slotId) => this.get(tenantId, slotId))),
      this.conflictsFor(tenantId, createdIds),
    ]);
    return {
      slots,
      warnings: [...conflicts.values()]
        .flat()
        .filter((c) => !c.info)
        .map((c) => c.message),
    };
  }

  /** Inicio del día de hoy (zona del taller) y su fecha: lo anterior "no se hizo". */
  private async dayRef(tenantId: string) {
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const today = todayInZone(timeZone);
    return { dayStart: utcRangeForLocalDate(today, timeZone).start, today };
  }

  /** Hoy (zona del taller) como valor de columna `@db.Date`. */
  private async todayDb(db: Db, tenantId: string) {
    const settings = await db.tenantSettings.findUnique({
      where: { tenantId },
      select: { timeZone: true },
    });
    return dateOnlyToDb(todayInZone(settings?.timeZone ?? 'Europe/Madrid'));
  }

  /** Crea un slot dentro de una transacción ya abierta (lo usan las citas). */
  async createInTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string | null,
    input: WorkSlotInputDto & {
      workOrderId?: string | null;
      appointmentId?: string | null;
    },
    // `silent`: la visita ya existía con ese mecánico (separar una visita), no es una asignación.
    options: { notBefore?: Date; silent?: boolean } = {},
  ) {
    const dayOnly = assertDayOnlyInput(input);
    await this.validateResources(tx, tenantId, input.mechanicId, input.bayId);
    // Sin hora: solo el día y, si se quiere, el mecánico (no ocupa hueco ni elevador).
    const placement = dayOnly
      ? {
          startAt: null,
          endAt: null,
          mechanicId: input.mechanicId ?? null,
          bayId: null,
        }
      : await this.resolvePlacement(tx, tenantId, {
          startAt: input.startAt ? new Date(input.startAt) : null,
          durationMinutes: input.durationMinutes,
          mechanicId: input.mechanicId ?? null,
          bayId: input.bayId ?? null,
          requiresBay: input.requiresBay ?? false,
          autoPlace: input.autoPlace ?? false,
          notBefore: options.notBefore,
        });
    const created = await tx.workSlot.create({
      data: TenantPrisma.createData(tenantId, {
        appointmentId: input.appointmentId ?? null,
        workOrderId: input.workOrderId ?? null,
        label: input.label.trim(),
        durationMinutes: input.durationMinutes,
        requiresBay: input.requiresBay ?? false,
        notes: input.notes?.trim() || null,
        createdByUserId: userId,
        startAt: placement.startAt,
        endAt: placement.endAt,
        mechanicId: placement.mechanicId,
        bayId: placement.bayId,
        scheduledDate: dayOnly ? dateOnlyToDb(dayOnly) : null,
        status:
          placement.startAt || dayOnly
            ? WorkSlotStatus.PLANNED
            : WorkSlotStatus.UNSCHEDULED,
        // Lo que se coloca a mano queda fijado; lo automático puede reorganizarse.
        isPinned: Boolean(input.startAt),
      }),
    });
    if (!options.silent)
      await this.notifyMechanicChange(tenantId, null, placement.mechanicId, {
        workOrderId: input.workOrderId,
        startAt: placement.startAt,
        date: dayOnly,
      });
    return created;
  }

  async update(tenantId: string, id: string, dto: UpdateWorkSlotDto) {
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    if (
      slot.status === WorkSlotStatus.DONE ||
      slot.status === WorkSlotStatus.CANCELLED
    ) {
      throw new ConflictException(
        'Un slot terminado o cancelado no se puede modificar',
      );
    }
    if (slot.workOrderId)
      await this.assertWorkOrderPlannable(
        this.prisma,
        tenantId,
        slot.workOrderId,
      );

    const hasMechanic = Object.prototype.hasOwnProperty.call(dto, 'mechanicId');
    const hasBay = Object.prototype.hasOwnProperty.call(dto, 'bayId');
    const hasStart = Object.prototype.hasOwnProperty.call(dto, 'startAt');
    const hasDay = Object.prototype.hasOwnProperty.call(dto, 'scheduledDate');
    // Un día nuevo quita la hora y el elevador; con hora (startAt) se borra el día.
    const newDay = assertDayOnlyInput({
      scheduledDate: dto.scheduledDate,
      startAt: dto.startAt,
    });
    if (newDay) {
      if (dto.endAt)
        throw new BadRequestException(
          'Una visita de solo día no tiene hora de fin',
        );
      if (dto.bayId)
        throw new BadRequestException(
          'Una visita sin hora no puede llevar elevador: no ocupa hueco',
        );
      if (slot.status === WorkSlotStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Una visita en curso no puede quedarse sin hora',
        );
      }
    }
    const keepsDay =
      !hasStart && !hasDay && !slot.startAt && Boolean(slot.scheduledDate);
    if (keepsDay && dto.bayId) {
      throw new BadRequestException(
        'Una visita sin hora no puede llevar elevador: no ocupa hueco',
      );
    }
    const mechanicId = hasMechanic ? (dto.mechanicId ?? null) : slot.mechanicId;
    const bayId = newDay ? null : hasBay ? (dto.bayId ?? null) : slot.bayId;
    await this.validateResources(this.prisma, tenantId, mechanicId, bayId);

    const durationMinutes = dto.durationMinutes ?? slot.durationMinutes;
    const startAt = newDay
      ? null
      : hasStart
        ? dto.startAt
          ? new Date(dto.startAt)
          : null
        : slot.startAt;
    const dayOnly =
      newDay ?? (keepsDay ? dbToDateOnly(slot.scheduledDate!) : null);
    let endAt: Date | null = null;
    let finalDuration = durationMinutes;
    if (startAt) {
      if (dto.endAt) {
        endAt = new Date(dto.endAt);
        if (endAt <= startAt)
          throw new BadRequestException('El fin debe ser posterior al inicio');
        // Redimensionar cambia la duración prevista (solo tiempo de trabajo, sin descansos).
        finalDuration = Math.max(
          5,
          await this.capacity.workingMinutesBetween(
            tenantId,
            startAt,
            endAt,
            mechanicId,
          ),
        );
      } else {
        endAt = await this.capacity.computeEnd(
          tenantId,
          startAt,
          durationMinutes,
          mechanicId,
        );
      }
    }

    const timingChanged =
      hasStart ||
      hasDay ||
      dto.endAt !== undefined ||
      dto.durationMinutes !== undefined ||
      hasMechanic ||
      hasBay;

    await this.prisma.workSlot.update({
      where: { id },
      data: {
        label: dto.label?.trim() || undefined,
        notes: dto.notes !== undefined ? dto.notes?.trim() || null : undefined,
        requiresBay: dto.requiresBay,
        durationMinutes: finalDuration,
        mechanicId,
        bayId,
        startAt,
        endAt,
        scheduledDate: dayOnly ? dateOnlyToDb(dayOnly) : null,
        status:
          startAt || dayOnly
            ? slot.status === WorkSlotStatus.UNSCHEDULED
              ? WorkSlotStatus.PLANNED
              : slot.status
            : WorkSlotStatus.UNSCHEDULED,
        waitingReason: startAt || dayOnly ? null : slot.waitingReason,
        isPinned: dayOnly
          ? false
          : (dto.isPinned ??
            (timingChanged ? Boolean(startAt) : slot.isPinned)),
      },
    });
    if (slot.appointmentId)
      await this.syncAppointmentWindow(
        this.prisma,
        tenantId,
        slot.appointmentId,
      );
    await this.notifyMechanicChange(tenantId, slot.mechanicId, mechanicId, {
      workOrderId: slot.workOrderId,
      startAt,
      date: dayOnly,
    });
    return this.afterWrite(tenantId, id);
  }

  /**
   * Coloca un slot en el primer hueco libre (respeta mecánico y elevador si los tiene).
   * Una visita sin hora busca hueco solo dentro de su día.
   */
  async autoPlace(tenantId: string, id: string) {
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    if (
      slot.status === WorkSlotStatus.DONE ||
      slot.status === WorkSlotStatus.CANCELLED
    ) {
      throw new ConflictException(
        'Un slot terminado o cancelado no se puede colocar',
      );
    }
    if (slot.workOrderId)
      await this.assertWorkOrderPlannable(
        this.prisma,
        tenantId,
        slot.workOrderId,
      );
    const onlyDate =
      !slot.startAt && slot.scheduledDate
        ? dbToDateOnly(slot.scheduledDate)
        : null;
    const placement = await this.findPlacement(this.prisma, tenantId, slot, {
      onlyDate,
    });
    if (!placement) {
      throw new ConflictException(
        onlyDate
          ? 'No hay ningún hueco libre ese día para este trabajo'
          : 'No hay huecos libres en las próximas semanas para este trabajo',
      );
    }
    await this.prisma.workSlot.update({
      where: { id },
      data: {
        ...placement,
        scheduledDate: null,
        status: WorkSlotStatus.PLANNED,
        waitingReason: null,
        isPinned: false,
      },
    });
    if (slot.appointmentId)
      await this.syncAppointmentWindow(
        this.prisma,
        tenantId,
        slot.appointmentId,
      );
    await this.notifyMechanicChange(
      tenantId,
      slot.mechanicId,
      placement.mechanicId,
      {
        workOrderId: slot.workOrderId,
        startAt: placement.startAt,
      },
    );
    return this.afterWrite(tenantId, id);
  }

  async unschedule(
    tenantId: string,
    id: string,
    waitingReason?: WorkSlotWaitingReason,
  ) {
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    if (
      slot.status !== WorkSlotStatus.PLANNED &&
      slot.status !== WorkSlotStatus.UNSCHEDULED
    ) {
      throw new ConflictException(
        'Solo se pueden desplanificar slots pendientes',
      );
    }
    await this.prisma.workSlot.update({
      where: { id },
      data: {
        startAt: null,
        endAt: null,
        scheduledDate: null,
        status: WorkSlotStatus.UNSCHEDULED,
        waitingReason: waitingReason ?? slot.waitingReason ?? null,
        isPinned: false,
      },
    });
    // Una visita sin hora que se desplanifica cambia la ventana de su cita.
    if (slot.appointmentId && slot.scheduledDate)
      await this.syncAppointmentWindow(
        this.prisma,
        tenantId,
        slot.appointmentId,
      );
    return this.afterWrite(tenantId, id);
  }

  async remove(tenantId: string, id: string) {
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    if (
      slot.status === WorkSlotStatus.IN_PROGRESS ||
      slot.status === WorkSlotStatus.DONE
    ) {
      throw new ConflictException(
        'No se puede borrar un slot que ya se ha empezado',
      );
    }
    if (slot.appointmentId) {
      const siblings = await this.prisma.workSlot.count({
        where: TenantPrisma.where(tenantId, {
          appointmentId: slot.appointmentId,
          id: { not: id },
          status: { not: WorkSlotStatus.CANCELLED },
        }),
      });
      if (siblings === 0 && !slot.workOrderId) {
        throw new ConflictException(
          'La cita necesita al menos un slot. Cancela la cita si ya no se hará.',
        );
      }
    }
    await this.prisma.workSlot.delete({ where: { id } });
    if (slot.appointmentId)
      await this.syncAppointmentWindow(
        this.prisma,
        tenantId,
        slot.appointmentId,
      );
    return { success: true };
  }

  /**
   * Sincroniza todas las visitas de una cita o de una OT con la lista recibida
   * ("Editar visitas"), dentro de la transacción del llamador:
   * - actualiza las pendientes, crea las nuevas y borra las que ya no están;
   * - las empezadas o terminadas no se tocan (solo nombre y notas);
   * - las nuevas con fecha quedan fijadas; las de colocación automática se
   *   colocan después de las que tienen fecha, una detrás de otra.
   * Devuelve los ids de las visitas afectadas.
   */
  async syncOwnerSlots(
    tx: Prisma.TransactionClient,
    tenantId: string,
    owner: { appointmentId?: string | null; workOrderId?: string | null },
    inputs: SlotSyncItemDto[],
    options: { userId: string | null; requireDated?: boolean },
  ) {
    if (!owner.appointmentId && !owner.workOrderId) {
      throw new BadRequestException(
        'Las visitas deben pertenecer a una cita o a una orden',
      );
    }
    const existing = await tx.workSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        ...(owner.appointmentId
          ? { appointmentId: owner.appointmentId }
          : { workOrderId: owner.workOrderId! }),
        status: { not: WorkSlotStatus.CANCELLED },
      }),
    });
    const byId = new Map(existing.map((slot) => [slot.id, slot]));
    const seen = new Set<string>();
    for (const input of inputs) {
      if (!input.id) continue;
      if (seen.has(input.id))
        throw new BadRequestException('Hay una visita repetida');
      if (!byId.has(input.id))
        throw new NotFoundException(
          'Una de las visitas no pertenece a esta cita u orden',
        );
      seen.add(input.id);
    }
    for (const input of inputs) {
      assertDayOnlyInput(input);
      await this.validateResources(tx, tenantId, input.mechanicId, input.bayId);
    }

    const isLocked = (slot: { status: WorkSlotStatus }) =>
      slot.status === WorkSlotStatus.IN_PROGRESS ||
      slot.status === WorkSlotStatus.DONE;
    const keptLocked = existing.filter(
      (slot) => !seen.has(slot.id) && isLocked(slot),
    );
    const toDelete = existing.filter(
      (slot) => !seen.has(slot.id) && !isLocked(slot),
    );

    if (options.requireDated) {
      const hasDated =
        keptLocked.length > 0 ||
        inputs.some(
          (input) =>
            input.startAt ||
            input.scheduledDate ||
            input.autoPlace ||
            (input.id && isLocked(byId.get(input.id)!)),
        );
      if (!hasDated) {
        throw new BadRequestException(
          'La cita necesita al menos una visita con fecha. Si ya no se hará, anúlala.',
        );
      }
    }

    if (toDelete.length > 0) {
      await tx.workSlot.deleteMany({
        where: TenantPrisma.where(tenantId, {
          id: { in: toDelete.map((slot) => slot.id) },
        }),
      });
    }

    // Las automáticas se colocan detrás de la última visita con fecha.
    const datedEnds = [
      ...keptLocked.map((slot) => slot.endAt?.getTime() ?? 0),
      ...existing
        .filter((slot) => seen.has(slot.id) && isLocked(slot))
        .map((slot) => slot.endAt?.getTime() ?? 0),
    ];
    const touched: string[] = [];
    const ordered = [
      ...inputs.filter((input) => input.startAt),
      ...inputs.filter((input) => !input.startAt),
    ];
    let notBefore = new Date();

    for (const input of ordered) {
      const current = input.id ? byId.get(input.id)! : null;
      const startAt = input.startAt ? new Date(input.startAt) : null;
      const dayOnly = assertDayOnlyInput(input);
      const mechanicId = input.mechanicId ?? null;
      const bayId = input.bayId ?? null;
      const requiresBay = input.requiresBay ?? false;
      const label = input.label.trim() || 'Trabajo';
      const notes =
        input.notes !== undefined
          ? input.notes?.trim() || null
          : (current?.notes ?? null);

      if (!startAt && input.autoPlace && datedEnds.length > 0) {
        notBefore = new Date(Math.max(notBefore.getTime(), ...datedEnds));
      }

      if (current && isLocked(current)) {
        const timingChanged =
          (startAt?.getTime() ?? null) !==
            (current.startAt?.getTime() ?? null) ||
          dayOnly !== null ||
          input.durationMinutes !== current.durationMinutes ||
          mechanicId !== current.mechanicId ||
          bayId !== current.bayId;
        if (timingChanged) {
          throw new ConflictException(
            `«${current.label}» ya está empezada: no se puede reprogramar`,
          );
        }
        await tx.workSlot.update({
          where: { id: current.id },
          data: { label, notes },
        });
        touched.push(current.id);
        continue;
      }

      if (!current) {
        const created = await this.createInTx(
          tx,
          tenantId,
          options.userId,
          {
            ...input,
            label,
            workOrderId: owner.workOrderId ?? null,
            appointmentId: owner.appointmentId ?? null,
          },
          { notBefore },
        );
        touched.push(created.id);
        if (created.endAt) {
          if (startAt) datedEnds.push(created.endAt.getTime());
          else notBefore = created.endAt;
        }
        continue;
      }

      const timingChanged =
        (startAt?.getTime() ?? null) !== (current.startAt?.getTime() ?? null) ||
        input.durationMinutes !== current.durationMinutes ||
        mechanicId !== current.mechanicId ||
        bayId !== current.bayId;
      let placement: {
        startAt: Date | null;
        endAt: Date | null;
        mechanicId: string | null;
        bayId: string | null;
      } = {
        startAt: current.startAt,
        endAt: current.endAt,
        mechanicId,
        bayId,
      };
      let isPinned = current.isPinned;
      if (startAt) {
        if (timingChanged || !current.endAt) {
          placement = {
            startAt,
            endAt: await this.capacity.computeEnd(
              tenantId,
              startAt,
              input.durationMinutes,
              mechanicId,
              tx,
            ),
            mechanicId,
            bayId,
          };
          if (startAt.getTime() !== current.startAt?.getTime()) isPinned = true;
        }
        datedEnds.push((placement.endAt ?? startAt).getTime());
      } else if (input.autoPlace) {
        const found = await this.findPlacement(
          tx,
          tenantId,
          {
            id: current.id,
            durationMinutes: input.durationMinutes,
            mechanicId,
            bayId,
            requiresBay,
          },
          { notBefore },
        );
        placement = found ?? { startAt: null, endAt: null, mechanicId, bayId };
        isPinned = false;
        if (found) notBefore = found.endAt;
      } else if (dayOnly) {
        // Sin hora: solo el día (quita la hora y el elevador que tuviera).
        placement = { startAt: null, endAt: null, mechanicId, bayId: null };
        isPinned = false;
      } else {
        placement = { startAt: null, endAt: null, mechanicId, bayId };
        isPinned = false;
      }
      await tx.workSlot.update({
        where: { id: current.id },
        data: {
          label,
          notes,
          requiresBay,
          durationMinutes: input.durationMinutes,
          ...placement,
          scheduledDate:
            !placement.startAt && dayOnly ? dateOnlyToDb(dayOnly) : null,
          status:
            placement.startAt || dayOnly
              ? current.status === WorkSlotStatus.UNSCHEDULED
                ? WorkSlotStatus.PLANNED
                : current.status
              : WorkSlotStatus.UNSCHEDULED,
          waitingReason:
            placement.startAt || dayOnly ? null : current.waitingReason,
          isPinned,
        },
      });
      await this.notifyMechanicChange(
        tenantId,
        current.mechanicId,
        placement.mechanicId,
        {
          workOrderId: current.workOrderId,
          startAt: placement.startAt,
          date: !placement.startAt ? dayOnly : null,
        },
      );
      touched.push(current.id);
    }

    const appointmentIds = new Set(
      [
        owner.appointmentId,
        ...existing.map((slot) => slot.appointmentId),
      ].filter((id): id is string => Boolean(id)),
    );
    for (const appointmentId of appointmentIds)
      await syncAppointmentWindow(tx, tenantId, appointmentId);
    return touched;
  }

  /** "Editar visitas" de una OT. */
  async syncWorkOrderSlots(
    tenantId: string,
    userId: string,
    workOrderId: string,
    inputs: SlotSyncItemDto[],
  ) {
    const touched = await this.prisma.$transaction(
      async (tx) => {
        await this.assertWorkOrderPlannable(tx, tenantId, workOrderId);
        return this.syncOwnerSlots(tx, tenantId, { workOrderId }, inputs, {
          userId,
        });
      },
      { timeout: 20_000 },
    );
    const [slots, conflicts] = await Promise.all([
      this.listForWorkOrder(tenantId, workOrderId),
      this.conflictsFor(tenantId, touched),
    ]);
    return {
      slots,
      conflicts: Object.fromEntries(conflicts),
      warnings: [...conflicts.values()]
        .flat()
        .filter((c) => !c.info)
        .map((c) => c.message),
    };
  }

  // ------------------------------------------------------------- ejecución

  /**
   * Empezar a trabajar en un slot: abre el cronómetro del mecánico, marca el
   * slot en curso y la OT pasa a "En curso".
   */
  async startSlot(
    tenantId: string,
    id: string,
    actor: { userId: string; role: string },
  ) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const slot = await tx.workSlot.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          workOrder: { select: { id: true, status: true, invoicedAt: true } },
        },
      });
      if (!slot) throw new NotFoundException('Slot no encontrado');
      if (!slot.workOrder) {
        throw new ConflictException(
          'Recibe primero el vehículo: la cita todavía no tiene orden de trabajo',
        );
      }
      if (slot.workOrder.invoicedAt) {
        throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
      }
      this.assertCanExecute(slot, actor);
      if (
        slot.status === WorkSlotStatus.DONE ||
        slot.status === WorkSlotStatus.CANCELLED
      ) {
        throw new ConflictException('Este trabajo ya está cerrado');
      }
      if (slot.workOrder.status === WorkOrderStatus.WAITING_PARTS) {
        throw new ConflictException(
          'La orden está esperando piezas: no se puede empezar',
        );
      }
      if (slot.workOrder.status === WorkOrderStatus.PENDING_APPROVAL) {
        throw new ConflictException(
          'La orden está pendiente de aprobación del cliente',
        );
      }
      const userId = slot.mechanicId ?? actor.userId;
      // Un mecánico solo tiene un cronómetro en marcha.
      const stopped = await tx.timeEntry.findMany({
        where: TenantPrisma.where(tenantId, { userId, finishedAt: null }),
        select: { workOrderId: true },
      });
      await tx.timeEntry.updateMany({
        where: TenantPrisma.where(tenantId, { userId, finishedAt: null }),
        data: { finishedAt: now },
      });
      // El tiempo va al primer servicio de la visita (o, si no tiene, al principal de la OT).
      const service =
        (await tx.workOrderService.findFirst({
          where: TenantPrisma.where(tenantId, {
            workOrderId: slot.workOrder.id,
            workSlotId: slot.id,
          }),
          orderBy: { position: 'asc' },
          select: { id: true },
        })) ?? (await findDefaultService(tx, tenantId, slot.workOrder.id));
      await tx.timeEntry.create({
        data: TenantPrisma.createData(tenantId, {
          workOrderId: slot.workOrder.id,
          workOrderServiceId: service?.id ?? null,
          workSlotId: slot.id,
          userId,
          startedAt: now,
        }),
      });
      // Si no tenía fecha (se empieza sin planificar), ocupa desde ahora.
      const timing = slot.startAt
        ? {}
        : {
            startAt: now,
            endAt: await this.capacity.computeEnd(
              tenantId,
              now,
              slot.durationMinutes,
              slot.mechanicId ?? userId,
              tx,
            ),
            // Una visita de solo día pasa a tener hora: desaparece el día.
            scheduledDate: null,
            waitingReason: null,
          };
      await tx.workSlot.update({
        where: { id },
        data: {
          status: WorkSlotStatus.IN_PROGRESS,
          startedAt: slot.startedAt ?? now,
          mechanicId: slot.mechanicId ?? userId,
          ...timing,
        },
      });
      await this.markWorkOrderInProgress(
        tx,
        tenantId,
        slot.workOrder.id,
        actor.userId,
      );
      // Tiempo trabajado de la OT (y de la que tuviera el cronómetro parado), como en Fichajes.
      const touched = new Set([
        slot.workOrder.id,
        ...stopped.map((entry) => entry.workOrderId).filter(Boolean),
      ]);
      for (const workOrderId of touched) {
        await this.timeMetrics.recalculateForWorkOrder(
          tenantId,
          workOrderId as string,
          tx,
          now,
        );
      }
    });
    return this.get(tenantId, id);
  }

  /** Parar el cronómetro sin cerrar el trabajo (descanso, otra urgencia…). */
  async pauseSlot(
    tenantId: string,
    id: string,
    actor: { userId: string; role: string },
  ) {
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    this.assertCanExecute(slot, actor);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.timeEntry.updateMany({
        where: TenantPrisma.where(tenantId, {
          workSlotId: id,
          finishedAt: null,
        }),
        data: { finishedAt: now },
      });
      if (slot.workOrderId)
        await this.timeMetrics.recalculateForWorkOrder(
          tenantId,
          slot.workOrderId,
          tx,
          now,
        );
    });
    return this.get(tenantId, id);
  }

  /**
   * Terminar el slot. Si era el último trabajo pendiente de la OT se indica
   * para que la interfaz proponga pasarla a "Lista para entregar".
   */
  async completeSlot(
    tenantId: string,
    id: string,
    actor: { userId: string; role: string },
  ) {
    const now = new Date();
    const slot = await this.prisma.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!slot) throw new NotFoundException('Slot no encontrado');
    this.assertCanExecute(slot, actor);
    if (slot.status === WorkSlotStatus.CANCELLED)
      throw new ConflictException('Este trabajo está cancelado');
    await this.prisma.$transaction(async (tx) => {
      await tx.timeEntry.updateMany({
        where: TenantPrisma.where(tenantId, {
          workSlotId: id,
          finishedAt: null,
        }),
        data: { finishedAt: now },
      });
      await tx.workSlot.update({
        where: { id },
        data: {
          status: WorkSlotStatus.DONE,
          completedAt: now,
          startedAt: slot.startedAt ?? slot.startAt ?? now,
        },
      });
      if (slot.workOrderId)
        await this.timeMetrics.recalculateForWorkOrder(
          tenantId,
          slot.workOrderId,
          tx,
          now,
        );
    });
    let isLastPending = false;
    if (slot.workOrderId) {
      const pending = await this.prisma.workSlot.count({
        where: TenantPrisma.where(tenantId, {
          workOrderId: slot.workOrderId,
          status: {
            in: [
              WorkSlotStatus.PLANNED,
              WorkSlotStatus.IN_PROGRESS,
              WorkSlotStatus.UNSCHEDULED,
            ],
          },
        }),
      });
      isLastPending = pending === 0;
    }
    return { ...(await this.get(tenantId, id)), isLastPending };
  }

  /**
   * Se ha arrancado un cronómetro desde la OT (mano de obra): el slot de hoy de
   * ese mecánico pasa a en curso y la OT también.
   */
  async onTimerStarted(
    db: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    userId: string,
    timeEntryId: string,
    at = new Date(),
  ) {
    const slot = await db.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        status: { in: [WorkSlotStatus.PLANNED, WorkSlotStatus.IN_PROGRESS] },
        startAt: { lte: new Date(at.getTime() + 12 * 3600_000) },
        endAt: { gte: new Date(at.getTime() - 12 * 3600_000) },
        OR: [{ mechanicId: userId }, { mechanicId: null }],
      }),
      orderBy: { startAt: 'asc' },
    });
    if (slot) {
      await db.workSlot.update({
        where: { id: slot.id },
        data: {
          status: WorkSlotStatus.IN_PROGRESS,
          startedAt: slot.startedAt ?? at,
          mechanicId: slot.mechanicId ?? userId,
        },
      });
      await db.timeEntry.update({
        where: { id: timeEntryId },
        data: { workSlotId: slot.id },
      });
    }
    await this.markWorkOrderInProgress(db, tenantId, workOrderId, userId);
  }

  private async markWorkOrderInProgress(
    db: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    userId: string,
  ) {
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { status: true },
    });
    if (
      workOrder &&
      (workOrder.status === WorkOrderStatus.RECEIVED ||
        workOrder.status === WorkOrderStatus.PENDING_REPAIR)
    ) {
      await this.statusService.changeStatus(
        {
          tenantId,
          workOrderId,
          toStatus: WorkOrderStatus.IN_PROGRESS,
          source: WorkOrderStatusChangeSource.AUTO,
          userId,
          reason: 'Trabajo iniciado',
        },
        db,
      );
    }
  }

  private assertCanExecute(
    slot: { mechanicId: string | null },
    actor: { userId: string; role: string },
  ) {
    if (
      actor.role === 'MECHANIC' &&
      slot.mechanicId &&
      slot.mechanicId !== actor.userId
    ) {
      throw new ForbiddenException(
        'Este trabajo está asignado a otro mecánico',
      );
    }
  }

  // --------------------------------------------------------- ciclo de la OT

  /** Efectos de los cambios de estado de una OT sobre sus slots. */
  async onWorkOrderStatusChange(
    db: Prisma.TransactionClient,
    tenantId: string,
    workOrderId: string,
    toStatus: WorkOrderStatus,
    fromStatus: WorkOrderStatus,
  ) {
    const now = new Date();
    if (
      toStatus === WorkOrderStatus.WAITING_PARTS ||
      toStatus === WorkOrderStatus.PENDING_APPROVAL
    ) {
      // Libera los huecos futuros: la capacidad vuelve a estar disponible. Las visitas
      // de solo día de hoy o futuras también pasan a pendientes; las de días pasados no.
      const today = await this.todayDb(db, tenantId);
      await db.workSlot.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          status: { in: [WorkSlotStatus.PLANNED, WorkSlotStatus.UNSCHEDULED] },
          OR: [
            { startAt: null, scheduledDate: null },
            { startAt: null, scheduledDate: { gte: today } },
            { startAt: { gte: now } },
          ],
        }),
        data: {
          status: WorkSlotStatus.UNSCHEDULED,
          startAt: null,
          endAt: null,
          scheduledDate: null,
          isPinned: false,
          waitingReason:
            toStatus === WorkOrderStatus.WAITING_PARTS
              ? WorkSlotWaitingReason.PARTS
              : WorkSlotWaitingReason.APPROVAL,
        },
      });
      return;
    }

    if (
      toStatus === WorkOrderStatus.PENDING_REPAIR &&
      (fromStatus === WorkOrderStatus.WAITING_PARTS ||
        fromStatus === WorkOrderStatus.PENDING_APPROVAL)
    ) {
      // Desbloqueada: lo pendiente queda listo para organizar (y se coloca solo si está activado).
      await db.workSlot.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          status: WorkSlotStatus.UNSCHEDULED,
        }),
        data: { waitingReason: null },
      });
      const settings = await db.tenantSettings.findUnique({
        where: { tenantId },
        select: { autoPlanEnabled: true },
      });
      if (settings?.autoPlanEnabled ?? true) {
        const pending = await db.workSlot.findMany({
          where: TenantPrisma.where(tenantId, {
            workOrderId,
            status: WorkSlotStatus.UNSCHEDULED,
          }),
          orderBy: { createdAt: 'asc' },
        });
        // Se colocan en orden, uno detrás de otro (es el mismo vehículo). La
        // búsqueda lee dentro de la transacción, así que ve lo ya colocado.
        let notBefore = now;
        for (const slot of pending) {
          const placement = await this.findPlacement(db, tenantId, slot, {
            notBefore,
          });
          if (!placement) continue;
          notBefore = placement.endAt;
          await db.workSlot.update({
            where: { id: slot.id },
            data: {
              ...placement,
              status: WorkSlotStatus.PLANNED,
              isPinned: false,
            },
          });
          await this.notifyMechanicChange(
            tenantId,
            slot.mechanicId,
            placement.mechanicId,
            {
              workOrderId: slot.workOrderId,
              startAt: placement.startAt,
            },
          );
        }
      }
      return;
    }

    if (toStatus === WorkOrderStatus.CANCELLED) {
      await db.workSlot.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          status: { in: [WorkSlotStatus.PLANNED, WorkSlotStatus.UNSCHEDULED] },
        }),
        data: { status: WorkSlotStatus.CANCELLED },
      });
      return;
    }

    if (
      toStatus === WorkOrderStatus.DONE ||
      toStatus === WorkOrderStatus.DELIVERED
    ) {
      // Terminada: lo que estaba en curso se cierra y lo futuro libera su hueco.
      await closeWorkOrderSlots(db, tenantId, workOrderId, now);
    }
  }

  // ------------------------------------------------------------- utilidades

  /** Ajusta la hora de la cita al primer slot planificado. */
  syncAppointmentWindow(db: Db, tenantId: string, appointmentId: string) {
    return syncAppointmentWindow(db, tenantId, appointmentId);
  }

  /**
   * Aviso `MECHANIC_ASSIGNMENT` al mecánico que pasa a tener la visita: solo si hay mecánico
   * nuevo y es distinto del anterior. El actor y el rol los resuelve `PushService.flush`.
   * El buffer solo se envía si la petición termina sin error (también dentro de una transacción).
   */
  private async notifyMechanicChange(
    tenantId: string,
    before: string | null,
    after: string | null | undefined,
    where: {
      workOrderId?: string | null;
      startAt?: Date | null;
      date?: string | null;
    },
  ) {
    if (!this.push?.enabled || !after || after === before) return;
    let target: PushTarget | undefined;
    if (where.workOrderId) target = { workOrderId: where.workOrderId };
    else if (where.date) target = { date: where.date };
    else if (where.startAt) {
      const timeZone = await this.capacity.getTimeZone(tenantId);
      target = { date: utcToZoned(where.startAt, timeZone).date };
    }
    this.push.enqueue({
      tenantId,
      kind: PushKind.MECHANIC_ASSIGNMENT,
      recipientUserIds: [after],
      ...(target ? { target } : {}),
    });
  }

  private async resolvePlacement(
    db: Prisma.TransactionClient,
    tenantId: string,
    input: {
      startAt: Date | null;
      durationMinutes: number;
      mechanicId: string | null;
      bayId: string | null;
      requiresBay: boolean;
      autoPlace: boolean;
      notBefore?: Date;
    },
  ) {
    if (input.startAt) {
      return {
        startAt: input.startAt,
        endAt: await this.capacity.computeEnd(
          tenantId,
          input.startAt,
          input.durationMinutes,
          input.mechanicId,
          db,
        ),
        mechanicId: input.mechanicId,
        bayId: input.bayId,
      };
    }
    if (input.autoPlace) {
      const placement = await this.findPlacement(db, tenantId, input, {
        notBefore: input.notBefore,
      });
      if (placement) return placement;
    }
    return {
      startAt: null,
      endAt: null,
      mechanicId: input.mechanicId,
      bayId: input.bayId,
    };
  }

  private async findPlacement(
    db: Prisma.TransactionClient,
    tenantId: string,
    slot: {
      id?: string;
      durationMinutes: number;
      mechanicId: string | null;
      bayId: string | null;
      requiresBay: boolean;
    },
    options: { notBefore?: Date; onlyDate?: string | null } = {},
  ) {
    const result = await this.capacity.suggest(tenantId, {
      durationMinutes: slot.durationMinutes,
      // Una visita sin hora solo se coloca dentro de su día.
      ...(options.onlyDate ? { fromDate: options.onlyDate } : {}),
      mechanicId: slot.mechanicId,
      bayId: slot.bayId,
      requiresBay: slot.requiresBay || Boolean(slot.bayId),
      limit: 1,
      horizonDays: options.onlyDate ? 1 : 30,
      excludeSlotIds: slot.id ? [slot.id] : undefined,
      notBefore: options.notBefore,
      db,
    });
    const best = result.suggestions[0];
    if (!best) return null;
    return {
      startAt: best.startAt,
      endAt: best.endAt,
      mechanicId: best.mechanicId ?? slot.mechanicId,
      bayId: best.bayId ?? slot.bayId,
    };
  }

  private async validateResources(
    db: Db,
    tenantId: string,
    mechanicId: string | null | undefined,
    bayId: string | null | undefined,
  ) {
    if (mechanicId) {
      const user = await db.user.findFirst({
        where: { tenantId, id: mechanicId },
        select: { id: true },
      });
      if (!user) throw new NotFoundException('Mecánico no encontrado');
    }
    if (bayId) {
      const bay = await db.bay.findFirst({
        where: TenantPrisma.where(tenantId, { id: bayId, isActive: true }),
        select: { id: true },
      });
      if (!bay)
        throw new NotFoundException('Elevador no encontrado o inactivo');
    }
  }

  private async assertWorkOrderPlannable(
    db: Db,
    tenantId: string,
    workOrderId: string,
  ) {
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true, invoicedAt: true, status: true },
    });
    if (!workOrder)
      throw new NotFoundException('Orden de trabajo no encontrada');
    if (workOrder.invoicedAt)
      throw new ConflictException('La orden está facturada');
    if (
      workOrder.status === WorkOrderStatus.CANCELLED ||
      workOrder.status === WorkOrderStatus.DELIVERED
    ) {
      throw new ConflictException('La orden está cerrada');
    }
  }

  /**
   * Avisos de las visitas indicadas, por id: solapes y fuera de horario en las
   * que tienen hora; día cerrado, día sobrecargado y mecánico ausente en las
   * de solo día (que nunca solapan).
   */
  async conflictsFor(tenantId: string, slotIds: string[]) {
    if (slotIds.length === 0) return new Map<string, PlacementConflict[]>();
    const slots = await this.prisma.workSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        id: { in: slotIds },
        status: { in: [WorkSlotStatus.PLANNED, WorkSlotStatus.IN_PROGRESS] },
        OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
      }),
      select: {
        id: true,
        label: true,
        startAt: true,
        endAt: true,
        scheduledDate: true,
        durationMinutes: true,
        mechanicId: true,
        bayId: true,
        requiresBay: true,
      },
    });
    if (slots.length === 0) return new Map<string, PlacementConflict[]>();
    const timed = slots.filter((slot) => slot.startAt);
    const dayOnly = slots.filter((slot) => !slot.startAt && slot.scheduledDate);
    const [timedResult, dayOnlyResult] = await Promise.all([
      timed.length
        ? this.capacity.checkPlacements(
            tenantId,
            timed.map((slot) => ({
              key: slot.id,
              slotId: slot.id,
              startAt: slot.startAt!,
              endAt: slot.endAt,
              mechanicId: slot.mechanicId,
              bayId: slot.bayId,
              requiresBay: slot.requiresBay,
              label: slot.label,
            })),
          )
        : { items: [] },
      dayOnly.length
        ? this.capacity.checkDayOnly(
            tenantId,
            dayOnly.map((slot) => ({
              key: slot.id,
              slotId: slot.id,
              date: dbToDateOnly(slot.scheduledDate!),
              durationMinutes: slot.durationMinutes,
              mechanicId: slot.mechanicId,
              label: slot.label,
            })),
          )
        : { items: [] },
    ]);
    return new Map<string, PlacementConflict[]>(
      [...timedResult.items, ...dayOnlyResult.items].map((item) => [
        item.key,
        item.conflicts,
      ]),
    );
  }

  /** Devuelve el slot actualizado con avisos de solape, horario, ausencias… */
  private async afterWrite(tenantId: string, id: string) {
    const slot = await this.get(tenantId, id);
    const conflicts = (await this.conflictsFor(tenantId, [id])).get(id) ?? [];
    return {
      ...slot,
      conflicts,
      warnings: conflicts.filter((c) => !c.info).map((c) => c.message),
    };
  }
}
