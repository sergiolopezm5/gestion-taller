import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import { Prisma, WorkOrderServiceStatus, WorkSlotStatus } from '@prisma/client';
import { isServiceDone } from './job-coverage';
import {
  appointmentTiming,
  scheduledDateString,
  slotTiming,
} from './slot-timing';

/**
 * Vista plana de un slot (sin dependencias de Nest) para que la puedan usar
 * tanto el servicio de slots como el de capacidad sin importaciones circulares.
 */
export const ACTIVE_SLOT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.IN_PROGRESS,
  WorkSlotStatus.DONE,
];

export const WORK_SLOT_INCLUDE = {
  mechanic: {
    select: { id: true, displayName: true, email: true, calendarColor: true },
  },
  bay: { select: { id: true, name: true, type: true } },
  appointment: {
    select: {
      id: true,
      status: true,
      title: true,
      notes: true,
      startAt: true,
      scheduledDate: true,
      customerContactName: true,
      customerContactPhone: true,
      vehiclePlateText: true,
      vehicleBrandText: true,
      vehicleModelText: true,
      workOrderId: true,
      customer: { select: { id: true, name: true, phone: true } },
      vehicle: { select: { id: true, plate: true, brand: true, model: true } },
      jobs: {
        select: {
          id: true,
          name: true,
          durationMinutes: true,
          workSlotId: true,
        },
        orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
      },
    },
  },
  // Trabajos que cubre la visita (enlazados).
  workOrderServices: {
    where: { status: { not: WorkOrderServiceStatus.CANCELLED } },
    select: {
      id: true,
      name: true,
      status: true,
      labors: { select: { status: true } },
    },
    orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  appointmentJobs: {
    select: { id: true, name: true },
    orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  workOrder: {
    select: {
      id: true,
      internalNumber: true,
      status: true,
      priority: true,
      promisedAt: true,
      checkedInAt: true,
      checkedOutAt: true,
      customerContactName: true,
      customerContactPhone: true,
      vehiclePlateText: true,
      vehicleBrandText: true,
      vehicleModelText: true,
      customer: { select: { id: true, name: true, phone: true } },
      vehicle: { select: { id: true, plate: true, brand: true, model: true } },
      // Servicios pendientes sin visita propia (los cubre la visita general de la OT).
      _count: {
        select: {
          workOrderServices: {
            where: {
              workSlotId: null,
              status: {
                notIn: [
                  WorkOrderServiceStatus.DONE,
                  WorkOrderServiceStatus.CANCELLED,
                ],
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.WorkSlotInclude;

export type WorkSlotWithRelations = Prisma.WorkSlotGetPayload<{
  include: typeof WORK_SLOT_INCLUDE;
}>;

function personName(
  user: { displayName: string | null; email: string } | null,
) {
  return user ? user.displayName?.trim() || user.email : null;
}

/** Vista plana de un slot para el calendario, la vista Hoy y la TV. */
export function toWorkSlotView(slot: WorkSlotWithRelations) {
  const parentVehicle =
    slot.workOrder?.vehicle ?? slot.appointment?.vehicle ?? null;
  const plate =
    parentVehicle?.plate ??
    slot.workOrder?.vehiclePlateText ??
    slot.appointment?.vehiclePlateText ??
    null;
  const customer =
    slot.workOrder?.customer ?? slot.appointment?.customer ?? null;
  // Trabajos de la visita: los de la OT si la tiene; si no, los de la cita.
  // (Las consultas que no los incluyen los dejan vacíos.)
  const linkedServices = slot.workOrderServices ?? [];
  const linkedJobs = slot.appointmentJobs ?? [];
  const jobs = slot.workOrderId
    ? linkedServices.map((service) => ({
        id: service.id,
        name: service.name,
        done: isServiceDone(service),
      }))
    : linkedJobs.map((job) => ({ id: job.id, name: job.name, done: false }));
  const pendingLinked = jobs.filter((job) => !job.done).length;
  const unlinkedPending = slot.workOrderId
    ? (slot.workOrder?._count?.workOrderServices ?? 0)
    : (slot.appointment?.jobs?.filter((job) => !job.workSlotId).length ?? 0);
  return {
    id: slot.id,
    label: slot.label,
    startAt: slot.startAt,
    endAt: slot.endAt,
    /** Día de una visita sin hora ('AAAA-MM-DD'); null si tiene hora o no tiene día. */
    scheduledDate: scheduledDateString(slot),
    /** TIMED (con hora), DAY_ONLY (solo el día) o UNSCHEDULED (sin fecha). */
    timing: slotTiming(slot),
    durationMinutes: slot.durationMinutes,
    status: slot.status,
    isPinned: slot.isPinned,
    waitingReason: slot.waitingReason,
    requiresBay: slot.requiresBay,
    notes: slot.notes,
    /** Trabajos enlazados a la visita (sin ninguno: visita general de su cita u orden). */
    jobs,
    /** Cuántos trabajos se separarían con "Separar por trabajos". */
    splittableJobs: jobs.length > 0 ? pendingLinked : unlinkedPending,
    startedAt: slot.startedAt,
    completedAt: slot.completedAt,
    appointmentId: slot.appointmentId,
    workOrderId: slot.workOrderId,
    mechanic: slot.mechanic
      ? {
          id: slot.mechanic.id,
          name: personName(slot.mechanic),
          color: slot.mechanic.calendarColor,
        }
      : null,
    bay: slot.bay
      ? { id: slot.bay.id, name: slot.bay.name, type: slot.bay.type }
      : null,
    vehicle: {
      plate,
      label: parentVehicle
        ? [parentVehicle.brand, parentVehicle.model]
            .filter(Boolean)
            .join(' ') || null
        : (temporaryVehicleLabel(
            slot.workOrder?.vehicleBrandText,
            slot.workOrder?.vehicleModelText,
          ) ??
          temporaryVehicleLabel(
            slot.appointment?.vehicleBrandText,
            slot.appointment?.vehicleModelText,
          )),
    },
    customer: {
      name:
        customer?.name ??
        slot.workOrder?.customerContactName ??
        slot.appointment?.customerContactName ??
        null,
      phone:
        customer?.phone ??
        slot.workOrder?.customerContactPhone ??
        slot.appointment?.customerContactPhone ??
        null,
    },
    appointment: slot.appointment
      ? {
          id: slot.appointment.id,
          status: slot.appointment.status,
          title: slot.appointment.title,
          notes: slot.appointment.notes,
          startAt: slot.appointment.startAt,
          scheduledDate: scheduledDateString(slot.appointment),
          timing: appointmentTiming(slot.appointment),
          jobs: (slot.appointment.jobs ?? []).map((job) => ({
            id: job.id,
            name: job.name,
            durationMinutes: job.durationMinutes,
          })),
        }
      : null,
    workOrder: slot.workOrder
      ? {
          id: slot.workOrder.id,
          internalNumber: slot.workOrder.internalNumber,
          status: slot.workOrder.status,
          priority: slot.workOrder.priority,
          promisedAt: slot.workOrder.promisedAt,
          isOnSite:
            Boolean(slot.workOrder.checkedInAt) && !slot.workOrder.checkedOutAt,
        }
      : null,
  };
}

export type WorkSlotView = ReturnType<typeof toWorkSlotView>;
