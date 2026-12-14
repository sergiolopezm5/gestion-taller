import { buildAppointmentTitle, sumAppointmentJobMinutes } from '@/features/appointments/lib/appointment-display'
import type { AppointmentFormValues } from '@/features/appointments/model/appointment-form-schema'
import type { Appointment, AppointmentJobInput } from '@/features/appointments/model/types'
import {
  isVisitLocked,
  isVisitPlaced,
  newVisit,
  sortVisits,
  visitFromSlot,
  visitToSyncItem,
  type VisitDraft,
} from '@/features/planning/lib/visits'
import type { SlotSyncItem } from '@/features/planning/model/types'
import {
  createPlannedServiceDraft,
  normalizePlannedServices,
  type PlannedServiceDraft,
} from '@/features/workOrderServices/lib/planned-services'

export function diffMinutes(start: string, end: string) {
  const minutes = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000)
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 60
}

/** Primera visita de una cita nueva (fecha/hora del hueco elegido en el calendario). */
export function initialCreateVisits(defaultStartLocal?: string, defaultEndLocal?: string, defaultDayOnly = false): VisitDraft[] {
  return [
    newVisit({
      label: '',
      date: defaultStartLocal ? defaultStartLocal.slice(0, 10) : '',
      time: !defaultDayOnly && defaultStartLocal && defaultStartLocal.length >= 16 ? defaultStartLocal.slice(11, 16) : '',
      durationMinutes: defaultStartLocal && defaultEndLocal ? diffMinutes(defaultStartLocal, defaultEndLocal) : 60,
      durationTouched: false,
    }),
  ]
}

export function mergeUniqueById<T extends { id: string }>(base: T[], extra: T[]) {
  const map = new Map<string, T>()
  for (const item of base) map.set(item.id, item)
  for (const item of extra) map.set(item.id, item)
  return Array.from(map.values())
}

export type AppointmentDefaultsInput = {
  mode: 'create' | 'edit'
  initialAppointment?: Appointment
  defaultStartLocal?: string
  defaultEndLocal?: string
  defaultDayOnly?: boolean
  defaultTitle?: string
  defaultNotes?: string
}

/** Valores iniciales del formulario: los de la cita al editar, o los del hueco elegido al crear. */
export function buildAppointmentDefaults({
  mode,
  initialAppointment,
  defaultStartLocal,
  defaultEndLocal,
  defaultDayOnly = false,
  defaultTitle,
  defaultNotes,
}: AppointmentDefaultsInput): AppointmentFormValues {
  if (mode === 'edit' && initialAppointment) {
    const jobs =
      initialAppointment.jobs && initialAppointment.jobs.length > 0
        ? initialAppointment.jobs.map((job) =>
            createPlannedServiceDraft({
              sourceId: job.id,
              name: job.name,
              durationMinutes: job.durationMinutes,
              description: job.description ?? '',
            }),
          )
        : [
            createPlannedServiceDraft({
              name: initialAppointment.title,
              durationMinutes: diffMinutes(initialAppointment.startAt, initialAppointment.endAt),
              description: initialAppointment.notes ?? '',
            }),
          ]
    return {
      jobs,
      visits: sortVisits((initialAppointment.slots ?? []).filter((slot) => slot.status !== 'CANCELLED')).map(visitFromSlot),
      customerId: initialAppointment.customerId ?? '',
      vehicleId: initialAppointment.vehicleId ?? '',
      customerContactName: initialAppointment.customerContactName ?? '',
      customerContactPhone: initialAppointment.customerContactPhone ?? '',
      vehiclePlateText: initialAppointment.vehiclePlateText ?? '',
      vehicleBrandText: initialAppointment.vehicleBrandText ?? '',
      vehicleModelText: initialAppointment.vehicleModelText ?? '',
      notes: initialAppointment.notes ?? '',
    }
  }

  const defaultDuration = defaultStartLocal && defaultEndLocal ? diffMinutes(defaultStartLocal, defaultEndLocal) : 60
  return {
    visits: initialCreateVisits(defaultStartLocal, defaultEndLocal, defaultDayOnly),
    jobs: [createPlannedServiceDraft({ name: defaultTitle ?? '', durationMinutes: defaultDuration })],
    customerId: '',
    vehicleId: '',
    customerContactName: '',
    customerContactPhone: '',
    vehiclePlateText: '',
    vehicleBrandText: '',
    vehicleModelText: '',
    notes: defaultNotes ?? '',
  }
}

/** Trabajos tal como los espera el servidor (con la procedencia de la estimación). */
export function buildAppointmentJobs(jobs: PlannedServiceDraft[]): AppointmentJobInput[] {
  return normalizePlannedServices(jobs).map((job, index) => {
    const estimate = jobs[index]?.estimate
    return {
      ...job,
      position: index,
      ...(estimate
        ? {
            estimateId: estimate.estimateId,
            // Si se cambió el tiempo sugerido, cuenta como manual.
            estimateSource: estimate.minutes === job.durationMinutes ? estimate.source : 'MANUAL',
            estimateConfidence: estimate.confidence,
            requiresBay: estimate.requiresBay,
          }
        : {}),
    }
  })
}

/** La primera visita dura lo que suman los servicios, salvo que se cambie a mano. */
export function withDerivedFirstVisitDuration(visits: VisitDraft[], totalDurationMinutes: number): VisitDraft[] {
  return visits.map((visit, index) =>
    index === 0 && !visit.id && !visit.durationTouched
      ? { ...visit, durationMinutes: Math.max(5, totalDurationMinutes || 60) }
      : visit,
  )
}

/**
 * Al editar, cuando cambia el total de los servicios en `delta` minutos, la única visita editable
 * (ni empezada ni terminada) crece o mengua esa diferencia, nunca por debajo de 5 min. Si hay varias,
 * o se cambió su duración a mano, no se toca: el editor avisa de lo que falta o sobra.
 */
export function followServicesDelta(visits: VisitDraft[], delta: number): VisitDraft[] {
  if (!delta) return visits
  const editable = visits.filter((visit) => !isVisitLocked(visit))
  if (editable.length !== 1 || editable[0].durationTouched) return visits
  const target = editable[0]
  const base =
    target.followMinutes !== undefined && Math.max(5, target.followMinutes) === target.durationMinutes
      ? target.followMinutes
      : target.durationMinutes
  const raw = base + delta
  return visits.map((visit) => (visit === target ? { ...visit, durationMinutes: Math.max(5, raw), followMinutes: raw } : visit))
}

export function appointmentTitleAndMinutes(jobs: AppointmentJobInput[]) {
  return { title: buildAppointmentTitle(jobs), totalDurationMinutes: sumAppointmentJobMinutes(jobs) }
}

/**
 * Visitas para guardar. Al crear, la primera con fecha (con hora o solo de día) es la de llegada
 * del vehículo, así que se reordenan; `originalIndex[k]` dice de qué visita del formulario viene
 * la `k`-ésima enviada (los errores del servidor llegan como `slots.k`).
 */
export function buildVisitSlots(
  visits: VisitDraft[],
  title: string,
  mode: 'create' | 'edit',
): { slots: SlotSyncItem[]; originalIndex: number[] } {
  const slots = visits.map((visit, index) => visitToSyncItem(visit, index === 0 ? title || 'Cita' : 'Trabajo'))
  const identity = slots.map((_, index) => index)
  if (mode === 'edit') return { slots, originalIndex: identity }
  const order = identity
    .map((index) => ({ index, dated: isVisitPlaced(visits[index]) }))
    .sort((a, b) => Number(b.dated) - Number(a.dated))
    .map(({ index }) => index)
  return { slots: order.map((index) => slots[index]), originalIndex: order }
}

const VEHICLE_FIELDS = new Set(['vehicleId', 'vehiclePlateText', 'vehicleBrandText', 'vehicleModelText'])
const CUSTOMER_FIELDS = new Set(['customerId', 'customerContactName', 'customerContactPhone'])

/**
 * Ruta del servidor → campo del formulario. `slots.k.*` pasa a `visits.<índice original>`;
 * `jobs.i.durationMinutes` a `jobs.i.duration`; los datos de vehículo y de cliente, a su campo
 * de grupo. `null`: sin campo (p. ej. `title`), va al banner.
 */
export function mapAppointmentServerPath(path: string, originalIndex: number[] = []): string | null {
  const slot = /^slots\.(\d+)(?:\..+)?$/.exec(path)
  if (slot) return `visits.${originalIndex[Number(slot[1])] ?? Number(slot[1])}`

  const job = /^jobs\.(\d+)\.(\w+)$/.exec(path)
  if (job) {
    if (job[2] === 'name' || job[2] === 'description') return `jobs.${job[1]}.${job[2]}`
    if (job[2] === 'durationMinutes') return `jobs.${job[1]}.duration`
    return null
  }

  if (VEHICLE_FIELDS.has(path)) return 'vehicleId'
  if (CUSTOMER_FIELDS.has(path)) return 'customerId'
  if (path === 'notes') return 'notes'
  return null
}
