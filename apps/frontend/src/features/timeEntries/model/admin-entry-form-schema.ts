import { z } from 'zod'
import { TIME_ENTRY_LIMITS } from '@/features/timeEntries/model/limits'
import type { AdminCreateEntryPayload, TimeEntry, UpdateEntryPayload } from '@/features/timeEntries/model/types'
import { toDateTimeLocalValue } from '@/shared/lib/date-time'
import '@/shared/forms/zod-es'

/**
 * Esquema de «Crear / Editar fichaje» (mismas reglas que `AdminCreateEntryDto` y `UpdateEntryDto`).
 * Al crear, mecánico, OT y servicio son obligatorios; al editar solo cambian servicio, horas y notas.
 * El fin, si se pone, es posterior al inicio y el error sale en el campo del fin.
 */
export function adminEntryFormSchema(isEditing: boolean) {
  return z
    .object({
      userId: z.string(),
      workOrderId: z.string(),
      serviceId: z.string(),
      startedAt: z.string().min(1, 'Obligatorio'),
      finishedAt: z.string(),
      notes: z.string().max(TIME_ENTRY_LIMITS.notes),
    })
    .superRefine((values, ctx) => {
      if (!isEditing) {
        if (!values.userId) ctx.addIssue({ code: 'custom', path: ['userId'], message: 'Selecciona un mecánico' })
        if (!values.workOrderId) ctx.addIssue({ code: 'custom', path: ['workOrderId'], message: 'Selecciona una orden de trabajo' })
        else if (!values.serviceId) ctx.addIssue({ code: 'custom', path: ['serviceId'], message: 'Selecciona un servicio' })
      }
      if (values.startedAt && values.finishedAt && new Date(values.finishedAt).getTime() <= new Date(values.startedAt).getTime()) {
        ctx.addIssue({ code: 'custom', path: ['finishedAt'], message: 'El fin debe ser posterior al inicio.' })
      }
    })
}

export type AdminEntryFormValues = z.infer<ReturnType<typeof adminEntryFormSchema>>

export function adminEntryDefaults(editingEntry?: TimeEntry | null): AdminEntryFormValues {
  return {
    userId: editingEntry?.userId ?? '',
    workOrderId: editingEntry?.workOrderId ?? '',
    serviceId: editingEntry?.workOrderServiceId ?? '',
    startedAt: toDateTimeLocalValue(editingEntry ? editingEntry.startedAt : new Date()),
    finishedAt: editingEntry?.finishedAt ? toDateTimeLocalValue(editingEntry.finishedAt) : '',
    notes: editingEntry?.notes ?? '',
  }
}

export function adminCreatePayload(values: AdminEntryFormValues): AdminCreateEntryPayload {
  return {
    userId: values.userId,
    workOrderId: values.workOrderId,
    workOrderServiceId: values.serviceId,
    startedAt: new Date(values.startedAt).toISOString(),
    finishedAt: values.finishedAt ? new Date(values.finishedAt).toISOString() : undefined,
    notes: values.notes.trim() || undefined,
  }
}

export function adminUpdatePayload(values: AdminEntryFormValues): UpdateEntryPayload {
  return {
    workOrderServiceId: values.serviceId || null,
    startedAt: new Date(values.startedAt).toISOString(),
    finishedAt: values.finishedAt ? new Date(values.finishedAt).toISOString() : null,
    notes: values.notes.trim() || null,
  }
}

/** Ruta del DTO → campo del formulario. */
export function mapAdminEntryServerPath(path: string): string | undefined {
  return path === 'workOrderServiceId' ? 'serviceId' : undefined
}
