import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AgendaEventType,
  AgendaMode,
  AppointmentStatus,
  PurchaseRequestStatus,
  PushKind,
  WorkOrderPriority,
  WorkOrderServiceLaborStatus,
  WorkOrderServiceStatus,
  WorkOrderStatus,
  WorkSlotStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { PushService } from '../push/push.service';
import { CapacityService } from '../capacity/capacity.service';
import {
  assertDateOnly,
  dateOnlyToDb,
  todayInZone,
  utcRangeForLocalDate,
  utcToZoned,
} from '../common/time/zoned-time';
import {
  BLOCKED_WORK_ORDER_STATUSES,
  CLOSED_WORK_ORDER_STATUSES,
  FINISHED_WORK_ORDER_STATUSES,
  WORK_ORDER_PRIORITY_RANK,
} from '../work-orders/lib/work-order-status';
import {
  toWorkSlotView,
  WORK_SLOT_INCLUDE,
  WorkSlotView,
} from '../work-slots/work-slot-view';
import { syncAppointmentWindow } from '../work-slots/appointment-window';
import { coverJobs, DRAGGABLE_JOB_STATES } from '../work-slots/job-coverage';
import { SERVICE_JOB_SELECT, serviceAsJob } from '../work-slots/owner-jobs';

const OPEN_SLOT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.IN_PROGRESS,
  WorkSlotStatus.UNSCHEDULED,
];

const OPEN_PURCHASE_LINE_STATUSES: PurchaseRequestStatus[] = [
  PurchaseRequestStatus.DRAFT,
  PurchaseRequestStatus.REQUESTED,
  PurchaseRequestStatus.PARTIALLY_ORDERED,
  PurchaseRequestStatus.ORDERED,
  PurchaseRequestStatus.PARTIALLY_RECEIVED,
];

const DAY_SLOT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.IN_PROGRESS,
  WorkSlotStatus.DONE,
];

function personName(
  user: { displayName: string | null; email: string } | null | undefined,
) {
  return user ? user.displayName?.trim() || user.email : null;
}

/** Orden de la TV y de "En taller": retrasado → entrega cercana → prioridad → en curso. */
export function urgencyScore(
  priority: WorkOrderPriority,
  promisedAt: Date | null,
  status: WorkOrderStatus,
  running: boolean,
  now: Date,
) {
  let score = WORK_ORDER_PRIORITY_RANK[priority] * 100;
  if (promisedAt && !FINISHED_WORK_ORDER_STATUSES.includes(status)) {
    const hours = (promisedAt.getTime() - now.getTime()) / 3_600_000;
    if (hours < 0) score += 1000;
    else if (hours < 4) score += 600;
    else if (hours < 24) score += 300;
    else score += Math.max(0, 100 - hours);
  }
  if (running || status === WorkOrderStatus.IN_PROGRESS) score += 50;
  if (status === WorkOrderStatus.DONE) score -= 200;
  return Math.round(score);
}

export type AutoPlanMove = {
  slotId: string;
  label: string;
  plate: string | null;
  from: {
    startAt: Date | null;
    mechanicId: string | null;
    mechanicName: string | null;
  };
  to: {
    startAt: Date;
    endAt: Date;
    mechanicId: string | null;
    mechanicName: string | null;
    bayId: string | null;
  };
};

/**
 * "Hoy": todo lo necesario para organizar y seguir el día del taller
 * (llegadas, vehículos en el taller, plan por mecánico/elevador y avisos).
 */
@Injectable()
export class ShopDayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capacity: CapacityService,
    // Opcional: los specs que construyen el servicio a mano no lo pasan (sin él no hay avisos).
    @Optional() private readonly push?: PushService,
  ) {}

  /**
   * @param options.anchor sin fecha: 'today' (por defecto) es hoy; 'work' es el
   *   día de trabajo (hoy o, si hoy está cerrado, el próximo día abierto).
   */
  async getDay(
    tenantId: string,
    dateInput?: string,
    options: { showCustomerName?: boolean; anchor?: 'today' | 'work' } = {},
  ) {
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const now = new Date();
    const today = todayInZone(timeZone, now);
    const requested = dateInput ? assertDateOnly(dateInput) : null;

    const load = async (target: string) => {
      const targetRange = utcRangeForLocalDate(target, timeZone);
      const targetCtx = await this.capacity.loadContext(
        tenantId,
        targetRange.start,
        targetRange.end,
      );
      return {
        range: targetRange,
        ctx: targetCtx,
        day: this.capacity.buildDay(targetCtx, target),
      };
    };
    // Día de trabajo: hoy si abre; si no, el próximo día abierto (ahí siguen los coches del taller).
    const todayData = await load(today);
    const workDate = todayData.day.isClosed
      ? await this.capacity.nextOpenDate(tenantId, today)
      : today;
    const date = requested ?? (options.anchor === 'work' ? workDate : today);
    const { range, ctx, day } = date === today ? todayData : await load(date);
    const summary = this.capacity.summarizeDay(day);
    const isToday = date === today;
    const isWorkDay = date === workDate;

    const [slotRows, dayOnlyRows, events, onSiteOrders] = await Promise.all([
      this.prisma.workSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          status: { in: DAY_SLOT_STATUSES },
          startAt: { lt: range.end },
          endAt: { gt: range.start },
        }),
        include: WORK_SLOT_INCLUDE,
        orderBy: [{ startAt: 'asc' }],
      }),
      // Visitas de este día sin hora: no están en la línea de tiempo, solo en las llegadas.
      this.prisma.workSlot.findMany({
        where: TenantPrisma.where(tenantId, {
          status: WorkSlotStatus.PLANNED,
          startAt: null,
          scheduledDate: dateOnlyToDb(date),
        }),
        include: WORK_SLOT_INCLUDE,
        orderBy: [{ createdAt: 'asc' }],
      }),
      this.prisma.agendaEvent.findMany({
        where: TenantPrisma.where(tenantId, {
          startAt: { lt: range.end },
          endAt: { gt: range.start },
          appointment: null,
          OR: [
            { blocksCapacity: true },
            {
              eventType: {
                in: [AgendaEventType.ABSENCE, AgendaEventType.CLOSURE],
              },
            },
          ],
        }),
        select: {
          id: true,
          title: true,
          startAt: true,
          endAt: true,
          allDay: true,
          eventType: true,
          userId: true,
          bayId: true,
        },
      }),
      // Vehículos que están en el taller (aunque ese día no tengan slot): en el día de trabajo.
      isWorkDay
        ? this.prisma.workOrder.findMany({
            where: TenantPrisma.where(tenantId, {
              invoicedAt: null,
              checkedInAt: { not: null },
              checkedOutAt: null,
              status: { notIn: CLOSED_WORK_ORDER_STATUSES },
            }),
            select: { id: true },
          })
        : Promise.resolve([] as Array<{ id: string }>),
    ]);

    const slots = slotRows.map(toWorkSlotView);
    // Visitas que continúan tras el descanso: sus tramos (para no tapar la comida).
    const segments = await this.capacity.segmentsFor(
      tenantId,
      slots.map((slot) => ({
        id: slot.id,
        startAt: slot.startAt,
        endAt: slot.endAt,
        mechanicId: slot.mechanic?.id ?? null,
        bayId: slot.bay?.id ?? null,
      })),
      date,
      date,
    );
    const rowsAreMechanics =
      ctx.mechanics.length > 0 && ctx.effectiveMode !== AgendaMode.BAYS;
    const rowsAreBays = !rowsAreMechanics && ctx.bays.length > 0;
    const lanes = rowsAreMechanics
      ? this.mechanicLanes(ctx)
      : rowsAreBays
        ? ctx.bays.map((bay) => ({
            id: bay.id,
            kind: 'BAY' as const,
            name: bay.name,
            color: null as string | null,
          }))
        : [];
    // En modo capacidad las filas de la agenda son "puestos": el horario de cada mecánico se calcula aparte.
    const usesMechanicLanes =
      ctx.effectiveMode === AgendaMode.MECHANICS ||
      ctx.effectiveMode === AgendaMode.MIXED;
    const laneSummaries = new Map<
      string,
      {
        working: Array<{ start: Date; end: Date }>;
        availableMinutes: number;
        bookedMinutes: number;
      }
    >(
      (rowsAreMechanics && !usesMechanicLanes
        ? this.capacity.mechanicLaneSummaries(ctx, day)
        : summary.lanes
      ).map((lane) => [lane.id, lane]),
    );
    const laneOf = (slot: WorkSlotView) =>
      rowsAreMechanics
        ? (slot.mechanic?.id ?? null)
        : rowsAreBays
          ? (slot.bay?.id ?? null)
          : null;

    // Ventana horaria a mostrar: horario de los carriles + trabajo fuera de él.
    const workingBounds = day.lanes.flatMap((lane) => lane.working);
    const times = [
      ...workingBounds.flatMap((i) => [i.start, i.end]),
      ...slots.flatMap((s) => [s.startAt!.getTime(), s.endAt!.getTime()]),
    ].filter((t) => t > range.start.getTime() - 1 && t <= range.end.getTime());
    const window = times.length
      ? {
          start: new Date(Math.min(...times)),
          end: new Date(Math.max(...times)),
        }
      : {
          start: new Date(range.start.getTime() + 8 * 3600_000),
          end: new Date(range.start.getTime() + 19 * 3600_000),
        };

    // Llegadas: citas de hoy cuyo vehículo aún no se ha recibido.
    const groupArrivals = (list: WorkSlotView[]) => {
      const byAppointment = new Map<string, WorkSlotView[]>();
      for (const slot of list) {
        const appointment = slot.appointment;
        if (!appointment) continue;
        if (
          appointment.status !== AppointmentStatus.SCHEDULED &&
          appointment.status !== AppointmentStatus.CONFIRMED
        )
          continue;
        byAppointment.set(appointment.id, [
          ...(byAppointment.get(appointment.id) ?? []),
          slot,
        ]);
      }
      return [...byAppointment.values()];
    };
    const toArrival = (list: WorkSlotView[]) => {
      const first = list[0];
      return {
        appointmentId: first.appointment!.id,
        status: first.appointment!.status,
        title: first.appointment!.title,
        jobs: first.appointment!.jobs,
        notes: first.appointment!.notes,
        startAt: first.startAt,
        plate: first.vehicle.plate,
        vehicleLabel: first.vehicle.label,
        customerName:
          options.showCustomerName === false ? null : first.customer.name,
        customerPhone:
          options.showCustomerName === false ? null : first.customer.phone,
        workOrderId: first.workOrderId,
        /** Urgencia de la OT de la que es continuación (las citas no tienen prioridad propia). */
        priority: first.workOrder?.priority ?? null,
        isLate: Boolean(
          first.startAt && first.startAt.getTime() < now.getTime() && isToday,
        ),
        slotIds: list.map((s) => s.id),
      };
    };
    const arrivals = groupArrivals(slots)
      .map(toArrival)
      .sort(
        (a, b) => (a.startAt?.getTime() ?? 0) - (b.startAt?.getTime() ?? 0),
      );
    // Llegadas de ese día sin hora (se esperan en algún momento del día).
    const arrivalsWithoutTime = groupArrivals(
      dayOnlyRows.filter((row) => row.scheduledDate).map(toWorkSlotView),
    ).map((list) => ({
      ...toArrival(list),
      scheduledDate: date,
      timing: 'DAY_ONLY' as const,
      durationMinutes: list.reduce((sum, s) => sum + s.durationMinutes, 0),
      mechanicName: list.find((s) => s.mechanic)?.mechanic?.name ?? null,
    }));

    const vehicleIds = new Set<string>([
      ...onSiteOrders.map((o) => o.id),
      ...slots.filter((s) => s.workOrderId).map((s) => s.workOrderId!),
    ]);
    const dayStart = utcRangeForLocalDate(today, timeZone).start;
    const vehicles = await this.loadVehicles(
      tenantId,
      [...vehicleIds],
      slots,
      now,
      dayStart,
      today,
      options,
    );

    const kpis = {
      arrivalsPending: arrivals.length + arrivalsWithoutTime.length,
      onSite: vehicles.filter((v) => v.isOnSite).length,
      inProgress: vehicles.filter(
        (v) => v.status === WorkOrderStatus.IN_PROGRESS,
      ).length,
      blocked: vehicles.filter((v) =>
        BLOCKED_WORK_ORDER_STATUSES.includes(v.status),
      ).length,
      readyToDeliver: vehicles.filter((v) => v.status === WorkOrderStatus.DONE)
        .length,
      overdue: vehicles.filter((v) => v.isOverdue).length,
      availableMinutes: summary.availableMinutes,
      /** Con hora + sin hora (el porcentaje de carga se calcula sobre este total). */
      bookedMinutes: summary.totalMinutes,
      dayOnlyMinutes: summary.dayOnlyMinutes,
      loadPercent: summary.loadPercent,
    };

    return {
      date,
      isToday,
      workDate,
      isWorkDay,
      timeZone,
      generatedAt: now,
      mode: ctx.mode,
      effectiveMode: ctx.effectiveMode,
      slotMinutes: ctx.slotMinutes,
      rowsKind: rowsAreMechanics ? 'MECHANIC' : rowsAreBays ? 'BAY' : 'NONE',
      window,
      isClosed: day.isClosed,
      /** Horario del taller ese día (fondo de la fila "Taller"). */
      shopHours: day.shopWorking.map((i) => ({
        start: new Date(i.start),
        end: new Date(i.end),
      })),
      kpis,
      lanes: lanes.map((lane) => ({
        ...lane,
        working: laneSummaries.get(lane.id)?.working ?? [],
        availableMinutes: laneSummaries.get(lane.id)?.availableMinutes ?? 0,
        bookedMinutes: laneSummaries.get(lane.id)?.bookedMinutes ?? 0,
      })),
      slots: slots.map((slot) => ({
        ...slot,
        laneId: laneOf(slot),
        segments: segments.get(slot.id) ?? null,
      })),
      absences: events.map((event) => ({
        ...event,
        laneId: rowsAreMechanics
          ? event.userId
          : rowsAreBays
            ? event.bayId
            : null,
        isClosure: event.eventType === AgendaEventType.CLOSURE,
      })),
      arrivals,
      /** Llegadas del día que no tienen hora (cita de solo día), aparte de `arrivals`. */
      arrivalsWithoutTime,
      vehicles,
    };
  }

  private mechanicLanes(
    ctx: Awaited<ReturnType<CapacityService['loadContext']>>,
  ) {
    return ctx.mechanics.map((m) => ({
      id: m.id,
      kind: 'MECHANIC' as const,
      name: m.name,
      color: m.color,
    }));
  }

  private async loadVehicles(
    tenantId: string,
    workOrderIds: string[],
    slots: WorkSlotView[],
    now: Date,
    dayStart: Date,
    today: string,
    options: { showCustomerName?: boolean },
  ) {
    if (workOrderIds.length === 0) return [];
    const orders = await this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, { id: { in: workOrderIds } }),
      select: {
        id: true,
        internalNumber: true,
        title: true,
        status: true,
        priority: true,
        promisedAt: true,
        checkedInAt: true,
        checkedOutAt: true,
        statusChangedAt: true,
        notes: true,
        estimatedMinutes: true,
        workedMinutes: true,
        vehiclePlateText: true,
        vehicleBrandText: true,
        vehicleModelText: true,
        customerContactName: true,
        customerContactPhone: true,
        customer: { select: { name: true, phone: true } },
        vehicle: {
          select: { plate: true, brand: true, model: true, color: true },
        },
        workOrderServices: {
          where: { status: { not: WorkOrderServiceStatus.CANCELLED } },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          // Con el mecánico de cada mano de obra (para la TV).
          select: {
            ...SERVICE_JOB_SELECT,
            labors: {
              select: {
                status: true,
                mechanic: { select: { displayName: true, email: true } },
              },
            },
          },
        },
        timeEntries: {
          where: { finishedAt: null },
          select: {
            startedAt: true,
            user: { select: { id: true, displayName: true, email: true } },
          },
        },
        stagingAssignments: {
          where: { releasedAt: null },
          take: 1,
          select: {
            kitStatus: true,
            needsReview: true,
            stagingSlot: { select: { code: true } },
          },
        },
        statusHistory: {
          where: {
            toStatus: {
              in: [
                WorkOrderStatus.WAITING_PARTS,
                WorkOrderStatus.PENDING_APPROVAL,
              ],
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { reason: true },
        },
        inspections: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            nameSnapshot: true,
            status: true,
            sections: {
              select: {
                items: {
                  where: { rating: { in: ['URGENT', 'NEED_ATTENTION'] } },
                  select: { rating: true },
                },
              },
            },
          },
        },
        _count: {
          select: {
            purchaseRequestLines: {
              where: { status: { in: OPEN_PURCHASE_LINE_STATUSES } },
            },
          },
        },
        // Visitas de cualquier día: para saber si la OT (y cada trabajo) está planificada o no.
        workSlots: {
          where: { tenantId, status: { not: WorkSlotStatus.CANCELLED } },
          select: {
            id: true,
            label: true,
            startAt: true,
            endAt: true,
            scheduledDate: true,
            durationMinutes: true,
            waitingReason: true,
            completedAt: true,
            status: true,
            mechanic: { select: { displayName: true, email: true } },
          },
        },
      },
    });

    const slotsByOrder = new Map<string, WorkSlotView[]>();
    for (const slot of slots) {
      if (!slot.workOrderId) continue;
      slotsByOrder.set(slot.workOrderId, [
        ...(slotsByOrder.get(slot.workOrderId) ?? []),
        slot,
      ]);
    }

    return orders
      .map((order) => {
        // Qué visita cubre cada trabajo (su mecánico y su hora) y lo que falta por organizar.
        const coverage = order.workOrderServices.length
          ? coverJobs(
              order.workOrderServices.map(serviceAsJob),
              order.workSlots,
              dayStart,
              { todayDate: today },
            )
          : [];
        const coverageById = new Map(coverage.map((job) => [job.id, job]));
        const jobs = order.workOrderServices.map((service) => {
          const laborDone =
            service.labors.length > 0 &&
            service.labors.every(
              (l) =>
                l.status === WorkOrderServiceLaborStatus.DONE ||
                l.status === WorkOrderServiceLaborStatus.CANCELLED,
            );
          const covered = coverageById.get(service.id);
          const visit = covered?.visit ?? null;
          const laborMechanics = [
            ...new Set(
              service.labors.map((l) => personName(l.mechanic)).filter(Boolean),
            ),
          ];
          return {
            id: service.id,
            name: service.name,
            done: service.status === WorkOrderServiceStatus.DONE || laborDone,
            inProgress: service.status === WorkOrderServiceStatus.IN_PROGRESS,
            state: covered?.state ?? null,
            /** Quién lo hace: el de su visita o, si no tiene, el de sus manos de obra. */
            mechanicName:
              (visit ? personName(visit.mechanic) : null) ??
              (laborMechanics.join(', ') || null),
            /** Cuándo está planificado (si tiene visita con fecha pendiente). */
            plannedAt:
              visit?.startAt &&
              (covered?.state === 'PLANNED' || covered?.state === 'IN_PROGRESS')
                ? visit.startAt
                : null,
          };
        });
        const unplannedJobs = coverage.filter((job) =>
          DRAGGABLE_JOB_STATES.includes(job.state),
        ).length;
        const openSlots = order.workSlots.filter((s) =>
          OPEN_SLOT_STATUSES.includes(s.status),
        );
        const daySlots = slotsByOrder.get(order.id) ?? [];
        const running = order.timeEntries[0] ?? null;
        const nextSlot =
          daySlots.find((s) => s.status !== WorkSlotStatus.DONE) ?? null;
        const finished = FINISHED_WORK_ORDER_STATUSES.includes(order.status);
        const deadline = order.promisedAt;
        const inspections = order.inspections.map((inspection) => {
          const items = inspection.sections.flatMap((section) => section.items);
          return {
            id: inspection.id,
            name: inspection.nameSnapshot,
            status: inspection.status,
            urgent: items.filter((item) => item.rating === 'URGENT').length,
            attention: items.filter((item) => item.rating === 'NEED_ATTENTION')
              .length,
          };
        });
        const urgentInspectionItems = inspections.reduce(
          (sum, inspection) => sum + inspection.urgent,
          0,
        );
        const shelf = order.stagingAssignments[0] ?? null;
        const scheduled = openSlots
          .filter((s) => s.startAt && s.status !== WorkSlotStatus.UNSCHEDULED)
          .sort((a, b) => a.startAt!.getTime() - b.startAt!.getTime());
        // La visita abierta con fecha que toca: la que está en curso, si no la próxima (de hoy en
        // adelante) y, si solo quedan de días anteriores que no se hicieron, la primera de ellas.
        const upcoming = scheduled.filter(
          (s) => !s.endAt || s.endAt.getTime() > dayStart.getTime(),
        );
        const planned =
          scheduled.find((s) => s.status === WorkSlotStatus.IN_PROGRESS) ??
          upcoming[0] ??
          scheduled[0] ??
          null;
        return {
          workOrderId: order.id,
          internalNumber: order.internalNumber,
          title: order.title,
          status: order.status,
          priority: order.priority,
          promisedAt: deadline,
          isOverdue: Boolean(
            deadline && !finished && deadline.getTime() < now.getTime(),
          ),
          plate: order.vehicle?.plate ?? order.vehiclePlateText ?? null,
          vehicleLabel: order.vehicle
            ? [order.vehicle.brand, order.vehicle.model]
                .filter(Boolean)
                .join(' ') || null
            : temporaryVehicleLabel(
                order.vehicleBrandText,
                order.vehicleModelText,
              ),
          vehicleColor: order.vehicle?.color ?? null,
          customerName:
            options.showCustomerName === false
              ? null
              : (order.customer?.name ?? order.customerContactName ?? null),
          customerPhone:
            options.showCustomerName === false
              ? null
              : (order.customer?.phone ?? order.customerContactPhone ?? null),
          isOnSite: Boolean(order.checkedInAt) && !order.checkedOutAt,
          checkedInAt: order.checkedInAt,
          statusChangedAt: order.statusChangedAt,
          blockedReason: BLOCKED_WORK_ORDER_STATUSES.includes(order.status)
            ? (order.statusHistory[0]?.reason ?? null)
            : null,
          notes: order.notes,
          jobs,
          pendingJobs: jobs.filter((j) => !j.done).length,
          totalJobs: jobs.length,
          estimatedMinutes: order.estimatedMinutes,
          workedMinutes: order.workedMinutes,
          runningTimer: running
            ? {
                since: running.startedAt,
                userId: running.user.id,
                userName: personName(running.user),
              }
            : null,
          mechanics: [
            ...new Set(daySlots.map((s) => s.mechanic?.name).filter(Boolean)),
          ] as string[],
          bays: [
            ...new Set(daySlots.map((s) => s.bay?.name).filter(Boolean)),
          ] as string[],
          nextSlot: nextSlot
            ? {
                id: nextSlot.id,
                label: nextSlot.label,
                startAt: nextSlot.startAt,
                endAt: nextSlot.endAt,
                status: nextSlot.status,
                mechanicName: nextSlot.mechanic?.name ?? null,
              }
            : null,
          plannedSlot: planned
            ? {
                id: planned.id,
                label: planned.label,
                startAt: planned.startAt,
                status: planned.status,
                mechanicName: planned.mechanic
                  ? personName(planned.mechanic)
                  : null,
              }
            : null,
          // Las visitas de solo día no son "sin organizar": tienen su día.
          unscheduledSlots: openSlots.filter(
            (s) =>
              (!s.startAt && !s.scheduledDate) ||
              s.status === WorkSlotStatus.UNSCHEDULED,
          ).length,
          unplannedJobs,
          shelf: shelf
            ? {
                code: shelf.stagingSlot.code,
                kitStatus: shelf.kitStatus,
                needsReview: shelf.needsReview,
              }
            : null,
          pendingPurchaseLines: order._count.purchaseRequestLines,
          urgentInspectionItems,
          inspections,
          urgencyScore: urgencyScore(
            order.priority,
            deadline,
            order.status,
            running !== null,
            now,
          ),
        };
      })
      .sort((a, b) => b.urgencyScore - a.urgencyScore);
  }

  /**
   * Organizador automático del día: recoloca los slots no fijados (y, si se
   * pide, el trabajo pendiente sin fecha) en el mejor hueco, por prioridad y
   * fecha de entrega. Los slots movidos a mano (fijados) no se tocan.
   */
  async autoPlan(
    tenantId: string,
    dateInput: string,
    options: { apply: boolean; includeBacklog: boolean },
  ) {
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const now = new Date();
    const date = assertDateOnly(dateInput);
    if (date < todayInZone(timeZone, now)) {
      throw new ConflictException('No se puede reorganizar un día pasado');
    }
    const range = utcRangeForLocalDate(date, timeZone);

    const movable = await this.prisma.workSlot.findMany({
      where: TenantPrisma.where(tenantId, {
        status: WorkSlotStatus.PLANNED,
        isPinned: false,
        startAt: {
          gte: new Date(Math.max(range.start.getTime(), now.getTime())),
          lt: range.end,
        },
      }),
      include: {
        workOrder: {
          select: { priority: true, promisedAt: true, status: true },
        },
        mechanic: { select: { displayName: true, email: true } },
      },
    });
    const backlog = options.includeBacklog
      ? await this.prisma.workSlot.findMany({
          where: TenantPrisma.where(tenantId, {
            status: WorkSlotStatus.UNSCHEDULED,
            waitingReason: null,
            workOrder: {
              is: {
                invoicedAt: null,
                status: {
                  notIn: [
                    ...FINISHED_WORK_ORDER_STATUSES,
                    ...BLOCKED_WORK_ORDER_STATUSES,
                  ],
                },
              },
            },
          }),
          include: {
            workOrder: {
              select: { priority: true, promisedAt: true, status: true },
            },
            mechanic: { select: { displayName: true, email: true } },
          },
        })
      : [];
    const candidates = [...movable, ...backlog];
    if (candidates.length === 0)
      return {
        applied: false,
        moves: [] as AutoPlanMove[],
        unplaced: [] as Array<{ slotId: string; label: string }>,
      };

    const plates = await this.platesFor(
      tenantId,
      candidates.map((c) => c.id),
    );

    candidates.sort((a, b) => {
      const pa =
        WORK_ORDER_PRIORITY_RANK[
          a.workOrder?.priority ?? WorkOrderPriority.NORMAL
        ];
      const pb =
        WORK_ORDER_PRIORITY_RANK[
          b.workOrder?.priority ?? WorkOrderPriority.NORMAL
        ];
      if (pa !== pb) return pb - pa;
      const da = a.workOrder?.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const db = b.workOrder?.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      return (
        (a.startAt?.getTime() ?? Number.POSITIVE_INFINITY) -
        (b.startAt?.getTime() ?? Number.POSITIVE_INFINITY)
      );
    });

    // Se repite hasta que no cambia nada: una visita que no se puede recolocar
    // conserva su hora (y la ocupa) y se vuelve a planificar el resto, para que
    // nunca quede otra visita encima de ella.
    const fixed = new Set<string>();
    let moves: AutoPlanMove[] = [];
    let unplaced: Array<{ slotId: string; label: string }> = [];
    for (let pass = 0; pass <= candidates.length; pass++) {
      const ctx = await this.capacity.loadContext(
        tenantId,
        range.start,
        range.end,
        {
          excludeSlotIds: candidates
            .filter((c) => !fixed.has(c.id))
            .map((c) => c.id),
        },
      );
      const mechanicName = new Map(ctx.mechanics.map((m) => [m.id, m.name]));
      const lastEndByOrder = new Map<string, number>();
      moves = [];
      unplaced = [];
      const newlyFailed: string[] = [];

      for (const slot of candidates) {
        if (fixed.has(slot.id)) continue;
        const day = this.capacity.buildDay(ctx, date);
        const earliest = Math.max(
          now.getTime(),
          slot.workOrderId ? (lastEndByOrder.get(slot.workOrderId) ?? 0) : 0,
        );
        const fit = this.capacity.findFitsForDay(
          ctx,
          day,
          {
            durationMinutes: slot.durationMinutes,
            mechanicId: slot.mechanicId,
            bayId: slot.bayId,
            requiresBay: slot.requiresBay,
          },
          { earliest, limit: 1, distinct: 'start' },
        )[0];
        if (!fit) {
          unplaced.push({ slotId: slot.id, label: slot.label });
          if (slot.startAt) newlyFailed.push(slot.id);
          continue;
        }
        const resources = this.capacity.resourcesOfFit(ctx, fit, {
          mechanicId: slot.mechanicId,
          bayId: slot.bayId,
        });
        // En modo puestos se conserva el mecánico que tuviera.
        const newMechanic = resources.mechanicId;
        const newBay = resources.bayId;
        // Lo colocado ocupa capacidad para los siguientes.
        ctx.slots.push({
          id: slot.id,
          start: fit.start,
          end: fit.end,
          mechanicId: newMechanic,
          bayId: newBay,
          requiresBay: slot.requiresBay,
          label: slot.label,
          status: WorkSlotStatus.PLANNED,
          appointmentId: slot.appointmentId,
          workOrderId: slot.workOrderId,
        });
        if (slot.workOrderId) lastEndByOrder.set(slot.workOrderId, fit.end);
        const changed =
          slot.startAt?.getTime() !== fit.start ||
          slot.mechanicId !== newMechanic ||
          slot.bayId !== newBay;
        if (changed) {
          moves.push({
            slotId: slot.id,
            label: slot.label,
            plate: plates.get(slot.id) ?? null,
            from: {
              startAt: slot.startAt,
              mechanicId: slot.mechanicId,
              mechanicName: personName(slot.mechanic),
            },
            to: {
              startAt: new Date(fit.start),
              endAt: new Date(fit.end),
              mechanicId: newMechanic,
              mechanicName: newMechanic
                ? (mechanicName.get(newMechanic) ?? null)
                : null,
              bayId: newBay,
            },
          });
        }
      }
      if (newlyFailed.length === 0) break;
      newlyFailed.forEach((id) => fixed.add(id));
    }

    if (options.apply && moves.length > 0) {
      const appointmentIds = new Set(
        candidates
          .filter(
            (c) => c.appointmentId && moves.some((m) => m.slotId === c.id),
          )
          .map((c) => c.appointmentId!),
      );
      // Solo se avisa de lo que se escribió: una visita fijada entre medias no se mueve.
      const appliedSlotIds = new Set<string>();
      await this.prisma.$transaction(
        async (tx) => {
          for (const move of moves) {
            const { count } = await tx.workSlot.updateMany({
              where: TenantPrisma.where(tenantId, {
                id: move.slotId,
                isPinned: false,
              }),
              data: {
                startAt: move.to.startAt,
                endAt: move.to.endAt,
                mechanicId: move.to.mechanicId,
                bayId: move.to.bayId,
                status: WorkSlotStatus.PLANNED,
                waitingReason: null,
              },
            });
            if (count > 0) appliedSlotIds.add(move.slotId);
          }
          for (const appointmentId of appointmentIds)
            await syncAppointmentWindow(tx, tenantId, appointmentId);
        },
        { timeout: 20_000 },
      );
      // Una visita por aviso; `flush` agrupa por mecánico («Tienes 3 trabajos nuevos asignados»).
      const orderBySlot = new Map(candidates.map((c) => [c.id, c.workOrderId]));
      for (const move of moves) {
        const to = move.to.mechanicId;
        if (
          !to ||
          to === move.from.mechanicId ||
          !appliedSlotIds.has(move.slotId)
        )
          continue;
        const workOrderId = orderBySlot.get(move.slotId);
        this.push?.enqueue({
          tenantId,
          kind: PushKind.MECHANIC_ASSIGNMENT,
          recipientUserIds: [to],
          target: workOrderId
            ? { workOrderId }
            : { date: utcToZoned(move.to.startAt, timeZone).date },
        });
      }
    }
    return { applied: options.apply, moves, unplaced };
  }

  /** Marcar un trabajo (servicio) de la OT como hecho o pendiente desde el taller. */
  async setJobDone(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    done: boolean,
    actor: { userId: string; role: string },
  ) {
    const service = await this.prisma.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      select: {
        id: true,
        workOrder: { select: { invoicedAt: true, status: true } },
      },
    });
    if (!service) throw new NotFoundException('Trabajo no encontrado');
    if (service.workOrder.invoicedAt)
      throw new ConflictException('La orden está facturada');
    if (
      actor.role === 'MECHANIC' &&
      service.workOrder.status === WorkOrderStatus.PENDING_APPROVAL
    ) {
      throw new ForbiddenException('La orden está pendiente de aprobación');
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.workOrderService.updateMany({
        where: TenantPrisma.where(tenantId, { id: serviceId }),
        data: {
          status: done
            ? WorkOrderServiceStatus.DONE
            : WorkOrderServiceStatus.IN_PROGRESS,
        },
      }),
      this.prisma.workOrderServiceLabor.updateMany({
        where: TenantPrisma.where(tenantId, {
          serviceId,
          status: done
            ? {
                in: [
                  WorkOrderServiceLaborStatus.PENDING,
                  WorkOrderServiceLaborStatus.IN_PROGRESS,
                ],
              }
            : WorkOrderServiceLaborStatus.DONE,
        }),
        data: done
          ? {
              status: WorkOrderServiceLaborStatus.DONE,
              completedAt: now,
              completedByUserId: actor.userId,
            }
          : {
              status: WorkOrderServiceLaborStatus.PENDING,
              completedAt: null,
              completedByUserId: null,
            },
      }),
    ]);
    const pending = await this.prisma.workOrderService.count({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        status: {
          notIn: [
            WorkOrderServiceStatus.DONE,
            WorkOrderServiceStatus.CANCELLED,
          ],
        },
      }),
    });
    return { serviceId, done, allJobsDone: pending === 0 };
  }

  private async platesFor(tenantId: string, slotIds: string[]) {
    const rows = await this.prisma.workSlot.findMany({
      where: TenantPrisma.where(tenantId, { id: { in: slotIds } }),
      select: {
        id: true,
        workOrder: {
          select: {
            vehiclePlateText: true,
            vehicle: { select: { plate: true } },
          },
        },
        appointment: {
          select: {
            vehiclePlateText: true,
            vehicle: { select: { plate: true } },
          },
        },
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        row.workOrder?.vehicle?.plate ??
          row.workOrder?.vehiclePlateText ??
          row.appointment?.vehicle?.plate ??
          row.appointment?.vehiclePlateText ??
          null,
      ]),
    );
  }
}

export type ShopDay = Awaited<ReturnType<ShopDayService['getDay']>>;
