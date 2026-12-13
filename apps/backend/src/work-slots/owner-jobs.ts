import { Prisma, WorkOrderServiceStatus, WorkSlotStatus } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  CoverageJob,
  CoverageVisit,
  isServiceDone,
  remainingMinutes,
} from './job-coverage';

type Db = Prisma.TransactionClient;

/** Dueño de una visita: la OT si la tiene (también la cita ya recibida); si no, la cita. */
export type JobOwner =
  | { kind: 'WORK_ORDER'; id: string }
  | { kind: 'APPOINTMENT'; id: string };

export function ownerOf(slot: {
  workOrderId: string | null;
  appointmentId: string | null;
}): JobOwner {
  if (slot.workOrderId) return { kind: 'WORK_ORDER', id: slot.workOrderId };
  if (slot.appointmentId)
    return { kind: 'APPOINTMENT', id: slot.appointmentId };
  throw new Error('La visita no pertenece a ninguna cita ni orden');
}

export type OwnerJob = CoverageJob & { position: number };

export type OwnerVisit = CoverageVisit & {
  label: string;
  mechanicId: string | null;
  bayId: string | null;
  requiresBay: boolean;
  appointmentId: string | null;
  workOrderId: string | null;
};

export const OWNER_VISIT_SELECT = {
  id: true,
  status: true,
  startAt: true,
  endAt: true,
  scheduledDate: true,
  durationMinutes: true,
  waitingReason: true,
  completedAt: true,
  label: true,
  mechanicId: true,
  bayId: true,
  requiresBay: true,
  appointmentId: true,
  workOrderId: true,
} satisfies Prisma.WorkSlotSelect;

export const SERVICE_JOB_SELECT = {
  id: true,
  name: true,
  status: true,
  position: true,
  estimatedMinutes: true,
  workedMinutes: true,
  workSlotId: true,
  createdAt: true,
  labors: { select: { status: true } },
} satisfies Prisma.WorkOrderServiceSelect;

export const APPOINTMENT_JOB_SELECT = {
  id: true,
  name: true,
  position: true,
  durationMinutes: true,
  workSlotId: true,
  createdAt: true,
} satisfies Prisma.AppointmentJobSelect;

export function serviceAsJob(
  service: Prisma.WorkOrderServiceGetPayload<{
    select: typeof SERVICE_JOB_SELECT;
  }>,
): OwnerJob {
  return {
    id: service.id,
    name: service.name,
    done: isServiceDone(service),
    workSlotId: service.workSlotId,
    remainingMinutes: remainingMinutes(
      service.estimatedMinutes,
      service.workedMinutes,
    ),
    createdAt: service.createdAt,
    position: service.position,
  };
}

export function appointmentJobAsJob(
  job: Prisma.AppointmentJobGetPayload<{
    select: typeof APPOINTMENT_JOB_SELECT;
  }>,
): OwnerJob {
  return {
    id: job.id,
    name: job.name,
    done: false,
    workSlotId: job.workSlotId,
    remainingMinutes: job.durationMinutes > 0 ? job.durationMinutes : null,
    createdAt: job.createdAt,
    position: job.position,
  };
}

/** OT sin servicios: un único trabajo, la OT entera. */
export function wholeWorkOrderJob(order: {
  title: string | null;
  estimatedMinutes: number;
  workedMinutes: number;
  createdAt: Date;
}): OwnerJob {
  return {
    id: null,
    name: order.title?.trim() || 'Reparación',
    done: false,
    workSlotId: null,
    remainingMinutes: remainingMinutes(
      order.estimatedMinutes,
      order.workedMinutes,
    ),
    createdAt: order.createdAt,
    position: 0,
  };
}

/** Cita sin trabajos detallados: un único trabajo, la cita entera. */
export function wholeAppointmentJob(appointment: {
  title: string;
  createdAt: Date;
}): OwnerJob {
  return {
    id: null,
    name: appointment.title.trim() || 'Cita',
    done: false,
    workSlotId: null,
    remainingMinutes: null,
    createdAt: appointment.createdAt,
    position: 0,
  };
}

/** Trabajos y visitas (no anuladas) de una OT o de una cita. */
export async function loadOwnerJobs(db: Db, tenantId: string, owner: JobOwner) {
  if (owner.kind === 'WORK_ORDER') {
    const order = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: owner.id }),
      select: {
        id: true,
        title: true,
        estimatedMinutes: true,
        workedMinutes: true,
        createdAt: true,
        workOrderServices: {
          where: { status: { not: WorkOrderServiceStatus.CANCELLED } },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: SERVICE_JOB_SELECT,
        },
        workSlots: {
          where: { tenantId, status: { not: WorkSlotStatus.CANCELLED } },
          select: OWNER_VISIT_SELECT,
        },
      },
    });
    if (!order) return null;
    const jobs = order.workOrderServices.length
      ? order.workOrderServices.map(serviceAsJob)
      : [wholeWorkOrderJob(order)];
    return {
      owner,
      jobs,
      visits: order.workSlots as OwnerVisit[],
      hasDetailedJobs: order.workOrderServices.length > 0,
    };
  }
  const appointment = await db.appointment.findFirst({
    where: TenantPrisma.where(tenantId, { id: owner.id }),
    select: {
      id: true,
      title: true,
      createdAt: true,
      jobs: {
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: APPOINTMENT_JOB_SELECT,
      },
      slots: {
        where: { tenantId, status: { not: WorkSlotStatus.CANCELLED } },
        select: OWNER_VISIT_SELECT,
      },
    },
  });
  if (!appointment) return null;
  const jobs = appointment.jobs.length
    ? appointment.jobs.map(appointmentJobAsJob)
    : [wholeAppointmentJob(appointment)];
  return {
    owner,
    jobs,
    visits: appointment.slots as OwnerVisit[],
    hasDetailedJobs: appointment.jobs.length > 0,
  };
}

/** Enlaza (o desenlaza, con null) trabajos a una visita. */
export async function setJobsVisit(
  db: Db,
  tenantId: string,
  owner: JobOwner,
  jobIds: string[],
  workSlotId: string | null,
) {
  if (jobIds.length === 0) return;
  if (owner.kind === 'WORK_ORDER') {
    await db.workOrderService.updateMany({
      where: TenantPrisma.where(tenantId, {
        workOrderId: owner.id,
        id: { in: jobIds },
      }),
      data: { workSlotId },
    });
  } else {
    await db.appointmentJob.updateMany({
      where: TenantPrisma.where(tenantId, {
        appointmentId: owner.id,
        id: { in: jobIds },
      }),
      data: { workSlotId },
    });
  }
}
