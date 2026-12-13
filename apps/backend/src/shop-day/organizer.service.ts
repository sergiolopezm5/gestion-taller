import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import { Injectable } from '@nestjs/common';
import {
  AppointmentStatus,
  WorkOrderServiceStatus,
  WorkOrderStatus,
  WorkSlotStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CapacityService } from '../capacity/capacity.service';
import {
  dateOnlyToDb,
  todayInZone,
  utcRangeForLocalDate,
} from '../common/time/zoned-time';
import { BLOCKED_WORK_ORDER_STATUSES } from '../work-orders/lib/work-order-status';
import {
  CoveredJob,
  coverJobs,
  DRAGGABLE_JOB_STATES,
  JobState,
  PlanAction,
  planAction,
  visitState,
} from '../work-slots/job-coverage';
import {
  APPOINTMENT_JOB_SELECT,
  appointmentJobAsJob,
  JobOwner,
  OwnerJob,
  SERVICE_JOB_SELECT,
  serviceAsJob,
  wholeAppointmentJob,
  wholeWorkOrderJob,
} from '../work-slots/owner-jobs';
import {
  toWorkSlotView,
  WORK_SLOT_INCLUDE,
  WorkSlotView,
} from '../work-slots/work-slot-view';
import { urgencyScore } from './shop-day.service';

const OPEN_VISIT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.IN_PROGRESS,
  WorkSlotStatus.UNSCHEDULED,
];

/** OT que todavía tienen trabajo de taller por delante. */
const WORKING_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.RECEIVED,
  WorkOrderStatus.PENDING_APPROVAL,
  WorkOrderStatus.WAITING_PARTS,
  WorkOrderStatus.PENDING_REPAIR,
  WorkOrderStatus.IN_PROGRESS,
];

export type OrganizerJob = {
  /**
   * JOB: un trabajo (servicio de la OT, trabajo de la cita o la OT entera).
   * VISIT: una visita que no cubre ningún trabajo (p. ej. una segunda visita
   * general creada con "Editar visitas"); se planifica moviéndola.
   */
  kind: 'JOB' | 'VISIT';
  /** Id del servicio o trabajo de la cita; 'whole' = la OT o cita entera; 'visit:<id>' = visita. */
  key: string;
  id: string | null;
  name: string;
  state: JobState;
  remainingMinutes: number | null;
  /** Visita que lo cubre (la suya o la general de la OT o cita). */
  visit: WorkSlotView | null;
  viaGeneral: boolean;
  /** Qué hacer al arrastrarlo (null: no se puede). */
  action: PlanAction | null;
};

export type OrganizerCard = {
  key: string;
  owner: JobOwner;
  title: string | null;
  internalNumber: string | null;
  status: WorkOrderStatus | null;
  appointmentStatus: AppointmentStatus | null;
  priority: string | null;
  promisedAt: Date | null;
  plate: string | null;
  vehicleLabel: string | null;
  customerName: string | null;
  isOnSite: boolean;
  /** OT esperando piezas o aprobación: no se planifica. */
  blockedStatus: WorkOrderStatus | null;
  /** Cita cuyo coche no vino: fecha a la que debía venir. */
  missedAt: Date | null;
  /** Tiene servicios o trabajos (si no, se planifica entera). */
  hasDetailedJobs: boolean;
  jobs: OrganizerJob[];
  /** Planificar todo lo pendiente de una vez. */
  whole: PlanAction | null;
  /** Nada que organizar (todo planificado o hecho). */
  allPlanned: boolean;
  urgencyScore: number;
};

/**
 * Organizador de la pestaña Plan: los coches del taller con el estado de cada
 * trabajo y lo que está sin fecha (citas y OT de coches que no están dentro).
 * No depende del día que se esté viendo.
 */
@Injectable()
export class ShopDayOrganizerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capacity: CapacityService,
  ) {}

  async organizer(tenantId: string) {
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const now = new Date();
    const today = todayInZone(timeZone, now);
    const dayStart = utcRangeForLocalDate(today, timeZone).start;

    const orderSelect = {
      id: true,
      internalNumber: true,
      title: true,
      status: true,
      priority: true,
      promisedAt: true,
      checkedInAt: true,
      checkedOutAt: true,
      estimatedMinutes: true,
      workedMinutes: true,
      createdAt: true,
      vehiclePlateText: true,
      vehicleBrandText: true,
      vehicleModelText: true,
      customerContactName: true,
      customer: { select: { name: true } },
      vehicle: { select: { plate: true, brand: true, model: true } },
      workOrderServices: {
        where: { status: { not: WorkOrderServiceStatus.CANCELLED } },
        orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
        select: SERVICE_JOB_SELECT,
      },
      timeEntries: {
        where: { finishedAt: null },
        take: 1,
        select: { id: true },
      },
    };

    const [onSiteOrders, offSiteOrders, appointments] = await Promise.all([
      this.prisma.workOrder.findMany({
        where: TenantPrisma.where(tenantId, {
          invoicedAt: null,
          checkedInAt: { not: null },
          checkedOutAt: null,
          status: { in: WORKING_STATUSES },
        }),
        select: orderSelect,
      }),
      // Coches que no están en el taller: solo si tienen algo sin fecha (como "Por organizar").
      this.prisma.workOrder.findMany({
        where: TenantPrisma.where(tenantId, {
          invoicedAt: null,
          status: { in: WORKING_STATUSES },
          OR: [{ checkedInAt: null }, { checkedOutAt: { not: null } }],
          AND: [
            {
              OR: [
                { workSlots: { some: { status: WorkSlotStatus.UNSCHEDULED } } },
                {
                  workSlots: {
                    some: {
                      status: {
                        in: [
                          WorkSlotStatus.PLANNED,
                          WorkSlotStatus.IN_PROGRESS,
                        ],
                      },
                      endAt: { lte: dayStart },
                    },
                  },
                },
                // Visita de solo día de un día pasado: no se hizo.
                {
                  workSlots: {
                    some: {
                      status: WorkSlotStatus.PLANNED,
                      startAt: null,
                      scheduledDate: { lt: dateOnlyToDb(today) },
                    },
                  },
                },
                { estimatedMinutes: { gt: 0 } },
              ],
            },
          ],
        }),
        select: orderSelect,
      }),
      // Citas sin recibir (las de continuación de una OT van con su OT).
      this.prisma.appointment.findMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId: null,
          status: {
            in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED],
          },
        }),
        select: {
          id: true,
          title: true,
          status: true,
          createdAt: true,
          vehiclePlateText: true,
          vehicleBrandText: true,
          vehicleModelText: true,
          customerContactName: true,
          customer: { select: { name: true } },
          vehicle: { select: { plate: true, brand: true, model: true } },
          jobs: {
            orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
            select: APPOINTMENT_JOB_SELECT,
          },
        },
      }),
    ]);

    const orderIds = [...onSiteOrders, ...offSiteOrders].map(
      (order) => order.id,
    );
    const appointmentIds = appointments.map((appointment) => appointment.id);
    const slotRows =
      orderIds.length || appointmentIds.length
        ? await this.prisma.workSlot.findMany({
            where: TenantPrisma.where(tenantId, {
              status: { not: WorkSlotStatus.CANCELLED },
              OR: [
                { workOrderId: { in: orderIds } },
                { appointmentId: { in: appointmentIds }, workOrderId: null },
              ],
            }),
            include: WORK_SLOT_INCLUDE,
            orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
          })
        : [];
    const visitsByOwner = new Map<string, WorkSlotView[]>();
    for (const row of slotRows) {
      const key = row.workOrderId
        ? `WORK_ORDER:${row.workOrderId}`
        : `APPOINTMENT:${row.appointmentId}`;
      visitsByOwner.set(key, [
        ...(visitsByOwner.get(key) ?? []),
        toWorkSlotView(row),
      ]);
    }

    const orderCard = (order: (typeof onSiteOrders)[number]): OrganizerCard => {
      const owner: JobOwner = { kind: 'WORK_ORDER', id: order.id };
      const jobs = order.workOrderServices.length
        ? order.workOrderServices.map(serviceAsJob)
        : [wholeWorkOrderJob(order)];
      const blocked = BLOCKED_WORK_ORDER_STATUSES.includes(order.status);
      const isOnSite = Boolean(order.checkedInAt) && !order.checkedOutAt;
      return this.buildCard({
        owner,
        jobs,
        visits: visitsByOwner.get(`WORK_ORDER:${order.id}`) ?? [],
        dayStart,
        today,
        fallbackLabel: order.title?.trim() || 'Reparación',
        blocked,
        base: {
          title: order.title,
          internalNumber: order.internalNumber,
          status: order.status,
          appointmentStatus: null,
          priority: order.priority,
          promisedAt: order.promisedAt,
          plate: order.vehicle?.plate ?? order.vehiclePlateText ?? null,
          vehicleLabel: order.vehicle
            ? [order.vehicle.brand, order.vehicle.model]
                .filter(Boolean)
                .join(' ') || null
            : temporaryVehicleLabel(
                order.vehicleBrandText,
                order.vehicleModelText,
              ),
          customerName:
            order.customer?.name ?? order.customerContactName ?? null,
          isOnSite,
          blockedStatus: blocked ? order.status : null,
          hasDetailedJobs: order.workOrderServices.length > 0,
          urgencyScore: urgencyScore(
            order.priority,
            order.promisedAt,
            order.status,
            order.timeEntries.length > 0,
            now,
          ),
        },
      });
    };

    const onSite = onSiteOrders
      .map(orderCard)
      .sort((a, b) => b.urgencyScore - a.urgencyScore);

    const offSite = offSiteOrders
      .map(orderCard)
      // Igual que "Por organizar": algo sin fecha, que no se hizo o con tiempo por planificar.
      .filter((card) =>
        card.jobs.some(
          (job) =>
            job.state === 'UNSCHEDULED' ||
            job.state === 'WAITING' ||
            job.state === 'MISSED' ||
            (job.state === 'UNPLANNED' && job.remainingMinutes != null),
        ),
      );

    const appointmentCards = appointments
      .map((appointment) => {
        const owner: JobOwner = { kind: 'APPOINTMENT', id: appointment.id };
        const jobs = appointment.jobs.length
          ? appointment.jobs.map(appointmentJobAsJob)
          : [wholeAppointmentJob(appointment)];
        const card = this.buildCard({
          owner,
          jobs,
          visits: visitsByOwner.get(`APPOINTMENT:${appointment.id}`) ?? [],
          dayStart,
          today,
          fallbackLabel: appointment.title.trim() || 'Cita',
          blocked: false,
          base: {
            title: appointment.title,
            internalNumber: null,
            status: null,
            appointmentStatus: appointment.status,
            priority: null,
            promisedAt: null,
            plate:
              appointment.vehicle?.plate ??
              appointment.vehiclePlateText ??
              null,
            vehicleLabel: appointment.vehicle
              ? [appointment.vehicle.brand, appointment.vehicle.model]
                  .filter(Boolean)
                  .join(' ') || null
              : temporaryVehicleLabel(
                  appointment.vehicleBrandText,
                  appointment.vehicleModelText,
                ),
            customerName:
              appointment.customer?.name ??
              appointment.customerContactName ??
              null,
            isOnSite: false,
            blockedStatus: null,
            hasDetailedJobs: appointment.jobs.length > 0,
            urgencyScore: 0,
          },
        });
        const missedVisit =
          card.jobs.find((job) => job.state === 'MISSED')?.visit ?? null;
        const missed =
          missedVisit?.startAt ??
          (missedVisit?.scheduledDate
            ? new Date(`${missedVisit.scheduledDate}T00:00:00.000Z`)
            : null);
        return {
          card: { ...card, missedAt: missed, urgencyScore: missed ? 1000 : 0 },
          createdAt: appointment.createdAt,
        };
      })
      .filter(({ card }) =>
        card.jobs.some((job) =>
          ['UNPLANNED', 'UNSCHEDULED', 'WAITING', 'MISSED'].includes(job.state),
        ),
      )
      .sort(
        (a, b) =>
          (a.card.missedAt?.getTime() ?? Infinity) -
            (b.card.missedAt?.getTime() ?? Infinity) ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map(({ card }) => card);

    // Primero las citas que no vinieron, luego las OT (por urgencia) y luego el resto de citas.
    const undated = [
      ...appointmentCards.filter((card) => card.missedAt),
      ...offSite.sort((a, b) => b.urgencyScore - a.urgencyScore),
      ...appointmentCards.filter((card) => !card.missedAt),
    ];
    return { generatedAt: now, onSite, undated };
  }

  private buildCard({
    owner,
    jobs,
    visits,
    dayStart,
    today,
    fallbackLabel,
    blocked,
    base,
  }: {
    owner: JobOwner;
    jobs: OwnerJob[];
    visits: WorkSlotView[];
    dayStart: Date;
    today: string;
    fallbackLabel: string;
    blocked: boolean;
    base: Omit<
      OrganizerCard,
      'key' | 'owner' | 'jobs' | 'whole' | 'allPlanned' | 'missedAt'
    >;
  }): OrganizerCard {
    const covered = coverJobs(jobs, visits, dayStart, {
      doneVisitCoversLaterJobs: owner.kind === 'APPOINTMENT',
      todayDate: today,
    });
    const actionFor = (selected: Array<CoveredJob<OwnerJob, WorkSlotView>>) =>
      blocked ? null : planAction(selected, covered, fallbackLabel);
    const jobLines: OrganizerJob[] = covered.map((job) => ({
      kind: 'JOB' as const,
      key: job.id ?? 'whole',
      id: job.id,
      name: job.name,
      state: job.state,
      remainingMinutes: job.remainingMinutes,
      visit: job.visit,
      viaGeneral: job.viaGeneral,
      action: actionFor([job]),
    }));
    // Visitas abiertas que no cubren ningún trabajo: si no, no saldrían en ningún sitio.
    const shown = new Set(covered.map((job) => job.visit?.id).filter(Boolean));
    const visitLines: OrganizerJob[] = visits
      .filter(
        (visit) =>
          OPEN_VISIT_STATUSES.includes(visit.status) && !shown.has(visit.id),
      )
      .map((visit) => {
        const state = visitState(visit, dayStart, today);
        const movable =
          !blocked &&
          (visit.status === WorkSlotStatus.PLANNED ||
            visit.status === WorkSlotStatus.UNSCHEDULED) &&
          (state === 'UNSCHEDULED' || state === 'MISSED');
        return {
          kind: 'VISIT' as const,
          key: `visit:${visit.id}`,
          id: null,
          name: visit.label,
          state,
          remainingMinutes: visit.durationMinutes,
          visit,
          viaGeneral: false,
          action: movable
            ? {
                kind: 'MOVE' as const,
                slotId: visit.id,
                durationMinutes: visit.durationMinutes,
              }
            : null,
        };
      });
    const lines = [...jobLines, ...visitLines];
    return {
      ...base,
      key: `${owner.kind}:${owner.id}`,
      owner,
      missedAt: null,
      jobs: lines,
      whole: actionFor(covered),
      allPlanned: !lines.some(
        (line) =>
          DRAGGABLE_JOB_STATES.includes(line.state) || line.state === 'WAITING',
      ),
    };
  }
}
