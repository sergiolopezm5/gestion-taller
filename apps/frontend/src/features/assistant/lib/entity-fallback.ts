import { hasEntityEditor } from '@/features/assistant/lib/entity-editable'
import { readJobs, resolvedNumber } from '@/features/assistant/lib/draft-edits'
import { ACTION_TYPES, isEditableAction, resolvedText } from '@/features/assistant/lib/draft-rules'
import { readAppointment, readAppointmentJobs, readMechanicId, readMechanicLabel, readNewStatus, readNotes, STATUS_CHANGES } from '@/features/assistant/lib/appointment-edits'
import { quantityText } from '@/features/assistant/lib/target-edits'
import type { DraftAction, DraftEntity, EntityKind } from '@/features/assistant/model/types'
import { formatMinutes } from '@/shared/lib/format'

type Item = {
  slot: string
  kind: EntityKind
  field: string | null
  label: string | null
  doubts: (field: string) => boolean
  /** Texto de la fila cuando el dato no existe y se puede poner («Sin tarifa», «Añadir nota»…). */
  empty?: string
  /** Con el dato vacío la fila sale con aviso (se abre sola): «Sin tarifa». */
  emptyWarns?: boolean
}

const none = () => false
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null

function minutesText(value: number | null): string | null {
  return value === null || value <= 0 ? null : formatMinutes(value)
}

function workOrder(action: DraftAction): Item {
  return {
    slot: 'workOrder',
    kind: 'WORK_ORDER',
    field: 'workOrderId',
    label: resolvedText(action, 'workOrderLabel'),
    doubts: (f) => f === 'workOrderId',
  }
}

function vehicle(action: DraftAction): Item {
  const plate = resolvedText(action, 'vehiclePlateText')
  const brandModel = [resolvedText(action, 'vehicleBrandText'), resolvedText(action, 'vehicleModelText')].filter(Boolean).join(' ')
  const temporary = plate ? `${[plate, brandModel].filter(Boolean).join(' · ')} (sin dar de alta)` : null
  return {
    slot: 'plate',
    kind: 'PLATE',
    field: resolvedText(action, 'vehicleId') || !plate ? 'vehicleId' : 'vehiclePlateText',
    label: resolvedText(action, 'vehicleLabel') ?? temporary,
    doubts: (f) => f === 'vehicleId',
    empty: 'Sin vehículo',
  }
}

function contact(action: DraftAction): Item[] {
  return [
    { slot: 'person', kind: 'PERSON', field: 'customerContactName', label: resolvedText(action, 'customerContactName'), doubts: none },
    { slot: 'phone', kind: 'PHONE', field: 'customerContactPhone', label: resolvedText(action, 'customerContactPhone'), doubts: none },
  ]
}

function jobs(list: ReadonlyArray<{ name: string; estimatedMinutes: number | null }>, withDuration: boolean): Item[] {
  return list.flatMap((job, index): Item[] => {
    const doubts = (f: string) => f === `jobs[${index}].estimatedMinutes`
    const base: Item = { slot: `jobs.${index}`, kind: 'JOB', field: 'jobs', label: job.name || null, doubts }
    return withDuration
      ? [base, { slot: `jobs.${index}.minutes`, kind: 'DURATION', field: 'jobs', label: minutesText(job.estimatedMinutes), doubts }]
      : [base]
  })
}

/** Fila para añadir trabajos cuando no hay ninguno (o hay una duda `jobs` sin índice). */
function noJobs(empty: string): Item {
  return { slot: 'jobs', kind: 'JOB', field: 'jobs', label: null, doubts: (f) => f.startsWith('jobs'), empty }
}

function slotItems(action: DraftAction): Item[] {
  const slot = record(action.resolved?.slot)
  const startAt = typeof slot?.startAt === 'string'
  const day = (typeof slot?.dayLabel === 'string' && slot.dayLabel) || (typeof slot?.label === 'string' && slot.label) || null
  const time = (typeof slot?.timeLabel === 'string' && slot.timeLabel) || (typeof slot?.label === 'string' && slot.label) || null
  const isSlot = (f: string) => f === 'slot'
  return [
    { slot: 'day', kind: 'DAY', field: 'slotId', label: slot ? day : null, doubts: isSlot, empty: 'Falta día y hora' },
    ...(startAt ? [{ slot: 'time', kind: 'TIME' as const, field: 'slotId', label: time, doubts: isSlot }] : []),
  ]
}

function mechanic(action: DraftAction, empty: string): Item {
  const label = readMechanicLabel(action) ?? (readMechanicId(action) ? 'Asignado por la agenda' : null)
  return { slot: 'mechanic', kind: 'MECHANIC', field: 'mechanicId', label, doubts: (f) => f === 'mechanicId', empty }
}

function appointment(action: DraftAction): Item {
  return { slot: 'appointment', kind: 'APPOINTMENT', field: 'appointmentId', label: readAppointment(action)?.label ?? null, doubts: (f) => f === 'appointmentId', empty: 'Falta cita' }
}

function note(label: string | null, field: string): Item {
  return { slot: 'note', kind: 'NOTE', field, label, doubts: none, empty: 'Añadir nota' }
}

function itemsOf(action: DraftAction): Item[] {
  const identified = readAppointment(action) !== null
  switch (action.type) {
    case 'CLOCK_START': {
      const service = resolvedText(action, 'workOrderServiceName')
      const labor = resolvedText(action, 'workOrderServiceLaborName')
      return [
        workOrder(action),
        {
          slot: 'job',
          kind: 'JOB',
          field: 'workOrderServiceId',
          label: service && labor ? `${service} · ${labor}` : service,
          doubts: (f) => f === 'workOrderServiceId' || f === 'workOrderServiceLaborId',
          empty: 'Falta trabajo',
        },
        note(resolvedText(action, 'notes'), 'notes'),
      ]
    }
    case 'CLOCK_STOP':
      return [workOrder(action)]
    case 'ADD_LABOR': {
      const created = resolvedText(action, 'newServiceName')
      const rate = resolvedText(action, 'rateSnapshot')
      return [
        workOrder(action),
        {
          slot: 'job',
          kind: 'JOB',
          field: 'serviceId',
          label: resolvedText(action, 'serviceName') ?? (created ? `${created} (nuevo)` : null),
          doubts: (f) => f === 'serviceId',
          empty: 'Falta trabajo',
        },
        {
          slot: 'minutes',
          kind: 'DURATION',
          field: 'minutes',
          label: minutesText(resolvedNumber(action, 'minutes')),
          doubts: (f) => f === 'minutes',
          empty: 'Falta tiempo',
        },
        {
          slot: 'rate',
          kind: 'RATE',
          field: 'rateSnapshot',
          label: rate ? `${rate.replace('.', ',')} €/h` : null,
          doubts: none,
          empty: 'Sin tarifa',
          emptyWarns: true,
        },
        note(resolvedText(action, 'note'), 'note'),
      ]
    }
    case 'ADD_MATERIAL': {
      const placeholder = action.resolved?.isPlaceholder === true
      const material = placeholder
        ? `${resolvedText(action, 'placeholderLabel') ?? 'Sin nombre'} (pendiente de pedir)`
        : resolvedText(action, 'materialLabel')
      return [
        workOrder(action),
        {
          slot: 'job',
          kind: 'JOB',
          field: 'serviceId',
          label: resolvedText(action, 'serviceName') ?? (action.resolved?.noService === true ? 'Sin trabajo concreto' : null),
          doubts: (f) => f === 'serviceId',
          empty: 'Falta trabajo',
        },
        { slot: 'material', kind: 'MATERIAL', field: 'inventoryItemId', label: material, doubts: (f) => f === 'inventoryItemId', empty: 'Falta material' },
        { slot: 'quantity', kind: 'QUANTITY', field: 'quantity', label: quantityText(action), doubts: (f) => f === 'quantity', empty: 'Falta cantidad' },
      ]
    }
    case ACTION_TYPES.createWorkOrder: {
      const list = readJobs(action)
      return [vehicle(action), ...contact(action), ...jobs(list, false), ...(list.length === 0 ? [noJobs('Añadir trabajo')] : [])]
    }
    case ACTION_TYPES.createAppointment: {
      const list = readAppointmentJobs(action)
      return [
        vehicle(action),
        ...contact(action),
        ...jobs(list, true),
        ...(list.length === 0 ? [noJobs('Falta trabajo')] : []),
        ...slotItems(action),
        mechanic(action, 'Sin mecánico'),
        note(readNotes(action) || null, 'notes'),
      ]
    }
    case ACTION_TYPES.rescheduleAppointment:
      return [appointment(action), ...(identified ? slotItems(action) : []), ...(identified ? [mechanic(action, 'Sin mecánico')] : [])]
    case ACTION_TYPES.setAppointmentStatus: {
      const status = readNewStatus(action)
      const label = status ? (STATUS_CHANGES.find((change) => change.id === status)?.label ?? null) : null
      return [appointment(action), { slot: 'status', kind: 'STATUS', field: 'newStatus', label, doubts: none, empty: 'Falta estado' }]
    }
    case ACTION_TYPES.addAppointmentJobs: {
      const list = readAppointmentJobs(action)
      return [appointment(action), ...jobs(list, true), ...(identified && list.length === 0 ? [noJobs('Falta trabajo')] : [])]
    }
    case ACTION_TYPES.assignAppointmentMechanic:
      return [appointment(action), ...(identified ? [mechanic(action, 'Falta mecánico')] : [])]
    default:
      return []
  }
}

function toEntity(action: DraftAction, item: Item, withEmpty: boolean): DraftEntity | null {
  const doubts = (action.doubts ?? []).filter((doubt) => doubt.kind !== 'CHOICE')
  const doubt = doubts.some((d) => item.doubts(d.field))
  let label = item.label
  let status: DraftEntity['status'] = doubt ? 'DOUBT' : 'OK'
  let empty = false
  if (label === null && !doubt) {
    // Un dato sin valor solo sale si hay una duda («Falta…») o, en una acción editable, como fila para ponerlo.
    if (!withEmpty || !item.empty || !hasEntityEditor(action, item.kind)) return null
    label = item.empty
    empty = true
    if (item.emptyWarns) status = 'WARNING'
  }
  return { id: `${action.key}.${item.slot}`, kind: item.kind, field: item.field, start: null, end: null, source: 'INFERRED', label, status, edited: false, ...(empty ? { empty: true } : {}) }
}

/**
 * Catálogo de datos de una acción desde `resolved`: los mismos que mostraban los resúmenes de las
 * tarjetas. Todos `INFERRED` (sin marcar en la frase). Un dato sin valor sale solo si hay una duda
 * sobre él (`DOUBT`, «Falta…») o, si la acción es editable, como fila vacía para poder ponerlo
 * («Sin tarifa», «Añadir nota», «Sin mecánico»…).
 */
export function fallbackEntities(action: DraftAction): DraftEntity[] {
  const withEmpty = isEditableAction(action)
  return itemsOf(action).flatMap((item) => toEntity(action, item, withEmpty) ?? [])
}

/** Familias de dato: dos del mismo tipo (o la matrícula y la orden, que son la misma pregunta) no se repiten. */
const familyOf = (kind: EntityKind): string => (kind === 'PLATE' || kind === 'WORK_ORDER' ? 'ORDER' : kind)

/**
 * Datos de la acción para la lista (D-235): los del backend más los huecos editables que falten
 * (filas vacías `INFERRED`, solo en la lista, nunca en la frase). No duplica lo que ya viene: se
 * descarta lo del catálogo si el backend ya trae ese `id` o un dato de su misma familia. Sin
 * `entities` (borrador antiguo o fallo, D-234) es el catálogo entero.
 */
export function completeEntities(action: DraftAction, entities: ReadonlyArray<DraftEntity>): DraftEntity[] {
  if (entities.length === 0) return fallbackEntities(action)
  const ids = new Set(entities.map((entity) => entity.id))
  const families = new Set(entities.map((entity) => familyOf(entity.kind)))
  const extra = fallbackEntities(action).filter((entity) => !ids.has(entity.id) && !families.has(familyOf(entity.kind)))
  return [...entities, ...extra]
}

/** Datos de la acción para la lista: `completeEntities` con los que trae el backend. */
export function actionEntities(action: DraftAction): DraftEntity[] {
  return completeEntities(action, action.entities ?? [])
}
