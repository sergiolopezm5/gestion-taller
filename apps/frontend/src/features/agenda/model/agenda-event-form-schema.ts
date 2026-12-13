import { z } from 'zod'
import { AGENDA_LIMITS as L } from '@/features/agenda/model/limits'
import type {
  AgendaEvent,
  AgendaEventType,
  CreateAgendaEventDto,
  UpdateAgendaEventDto,
} from '@/features/agenda/model/types'
import { toDateTimeLocalValue } from '@/shared/lib/date-time'
import '@/shared/forms/zod-es'

const TYPES_THAT_BLOCK: AgendaEventType[] = ['ABSENCE', 'CLOSURE', 'MEDICAL', 'COURSE']

export function eventTypeBlocksCapacity(type: AgendaEventType) {
  return TYPES_THAT_BLOCK.includes(type)
}

export function toDateInput(value: string) {
  return value ? value.slice(0, 10) : ''
}

/** Día (o fecha y hora) de inicio y fin tal como los valida el formulario: con «todo el día» solo cuenta la fecha. */
function effectiveRange(values: { allDay: boolean; startLocal: string; endLocal: string }) {
  const { allDay, startLocal, endLocal } = values
  return {
    start: allDay ? toDateInput(startLocal) : startLocal,
    end: allDay ? toDateInput(endLocal || startLocal) : endLocal,
  }
}

/**
 * Esquema del evento de agenda (mismas reglas que `CreateAgendaEventDto`). Con `metadataOnly`
 * (eventos de un calendario externo) solo se editan tipo, alcance y capacidad: no se pide título ni fechas.
 */
export function agendaEventFormSchema(metadataOnly: boolean) {
  return z
    .object({
      eventType: z.string(),
      scope: z.string(),
      title: z.string().max(L.title),
      allDay: z.boolean(),
      startLocal: z.string(),
      endLocal: z.string(),
      blocksCapacity: z.boolean(),
      notes: z.string().max(L.notes),
    })
    .superRefine((values, ctx) => {
      if (metadataOnly) return
      if (!values.title.trim()) ctx.addIssue({ code: 'custom', path: ['title'], message: 'Obligatorio' })
      const { start, end } = effectiveRange(values)
      if (!start) ctx.addIssue({ code: 'custom', path: ['startLocal'], message: 'Obligatorio' })
      if (!end) {
        ctx.addIssue({ code: 'custom', path: ['endLocal'], message: 'Obligatorio' })
        return
      }
      if (!start) return
      const invalid = values.allDay ? end < start : new Date(start).getTime() >= new Date(end).getTime()
      if (invalid) {
        ctx.addIssue({
          code: 'custom',
          path: ['endLocal'],
          message: values.allDay ? 'El último día no puede ser anterior al primero.' : 'El final debe ser posterior al inicio.',
        })
      }
    })
}

export type AgendaEventFormValues = z.infer<ReturnType<typeof agendaEventFormSchema>>

export function agendaEventFormDefaults(opts: {
  initialEvent?: AgendaEvent
  defaultStartLocal?: string
  defaultEndLocal?: string
}): AgendaEventFormValues {
  const { initialEvent, defaultStartLocal, defaultEndLocal } = opts
  return {
    eventType: initialEvent?.eventType ?? 'ABSENCE',
    scope: initialEvent?.userId ? `user:${initialEvent.userId}` : initialEvent?.bayId ? `bay:${initialEvent.bayId}` : 'shop',
    title: initialEvent?.title ?? '',
    allDay: initialEvent?.allDay ?? false,
    startLocal: initialEvent ? toDateTimeLocalValue(initialEvent.startAt) : (defaultStartLocal ?? ''),
    endLocal: initialEvent ? toDateTimeLocalValue(initialEvent.endAt) : (defaultEndLocal ?? ''),
    blocksCapacity: initialEvent?.blocksCapacity ?? true,
    notes: initialEvent?.notes ?? '',
  }
}

/** Cuerpo para el servidor. El fin de un evento de todo el día es el día siguiente a medianoche (fin exclusivo). */
export function agendaEventPayload(
  values: AgendaEventFormValues,
  metadataOnly: boolean,
): CreateAgendaEventDto | UpdateAgendaEventDto {
  const userId = values.scope.startsWith('user:') ? values.scope.slice(5) : null
  const bayId = values.scope.startsWith('bay:') ? values.scope.slice(4) : null
  const eventType = values.eventType as AgendaEventType
  if (metadataOnly) return { eventType, blocksCapacity: values.blocksCapacity, userId }
  const { start, end } = effectiveRange(values)
  const startAt = values.allDay ? new Date(`${start}T00:00:00`) : new Date(start)
  const endAt = values.allDay
    ? new Date(new Date(`${end}T00:00:00`).getTime() + 24 * 60 * 60 * 1000)
    : new Date(end)
  return {
    title: values.title.trim(),
    notes: values.notes.trim() || null,
    startAt: startAt.toISOString(),
    endAt: endAt.toISOString(),
    allDay: values.allDay,
    eventType,
    blocksCapacity: values.blocksCapacity,
    userId,
    bayId,
  }
}

/** Ruta del DTO → campo del formulario; en eventos externos solo hay tipo, alcance y capacidad. */
export function mapAgendaServerPath(path: string, metadataOnly: boolean): string | null | undefined {
  switch (path) {
    case 'startAt':
      return metadataOnly ? null : 'startLocal'
    case 'endAt':
      return metadataOnly ? null : 'endLocal'
    case 'userId':
    case 'bayId':
      return 'scope'
    case 'title':
    case 'notes':
      return metadataOnly ? null : path
    case 'allDay':
      return metadataOnly ? null : 'allDay'
    default:
      // Sin decidir: `applyServerErrors` la pone en su campo si existe y, si no, en el banner.
      return undefined
  }
}
