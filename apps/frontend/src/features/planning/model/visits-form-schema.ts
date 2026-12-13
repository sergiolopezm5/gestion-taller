import type { FieldErrors } from 'react-hook-form'
import { z } from 'zod'
import { WORK_SLOT_LIMITS } from '@/features/planning/model/limits'
import { validateVisits, type VisitDraft } from '@/features/planning/lib/visits'
import '@/shared/forms/zod-es'


/** Lo que edita un diálogo de visitas: la lista de visitas (la pinta `VisitsEditor`, controlado). */
export type VisitsFormValues = { visits: VisitDraft[] }

/**
 * Reglas de las visitas (mismas que `WorkSlotInputDto`): duración mínima y fecha, con el error en
 * `visits.N`; nombre máximo en `visits.N.label` (y obligatorio con `requireLabel`) y notas en `visits.N.notes`.
 */
export function visitsFormSchema({ requireLabel = false }: { requireLabel?: boolean } = {}) {
  return z
    .object({ visits: z.array(z.custom<VisitDraft>()) })
    .superRefine((values, ctx) => {
      const visitErrors = validateVisits(values.visits)
      values.visits.forEach((visit, index) => {
        const message = visitErrors[visit.key]
        if (message) ctx.addIssue({ code: 'custom', path: ['visits', index], message })
        if (requireLabel && !visit.label.trim()) {
          ctx.addIssue({ code: 'custom', path: ['visits', index, 'label'], message: 'Ponle un nombre (p. ej. "Reparación").' })
        } else if (visit.label.length > WORK_SLOT_LIMITS.label) {
          ctx.addIssue({ code: 'custom', path: ['visits', index, 'label'], message: `Máximo ${WORK_SLOT_LIMITS.label} caracteres` })
        }
        if ((visit.notes ?? '').length > WORK_SLOT_LIMITS.notes) {
          ctx.addIssue({ code: 'custom', path: ['visits', index, 'notes'], message: `Máximo ${WORK_SLOT_LIMITS.notes} caracteres` })
        }
      })
    })
}

type VisitFieldError = { message?: string; label?: { message?: string } } | undefined

/** Errores de `visits.N` / `visits.N.label` de react-hook-form en la forma que lee `VisitsEditor` (por clave de visita). */
export function visitEditorErrors(visits: VisitDraft[], formErrors: FieldErrors<VisitsFormValues>) {
  const list = (Array.isArray(formErrors.visits) ? formErrors.visits : []) as VisitFieldError[]
  const byKey = (read: (error: NonNullable<VisitFieldError>) => string | undefined) =>
    Object.fromEntries(
      visits.flatMap((visit, index) => {
        const error = list[index]
        const message = error ? read(error) : undefined
        return message ? [[visit.key, message]] : []
      }),
    )
  return { errors: byKey((error) => error.message), labelErrors: byKey((error) => error.label?.message) }
}

const SLOT_FIELDS = new Set(['label', 'durationMinutes', 'startAt', 'scheduledDate', 'mechanicId', 'bayId', 'requiresBay', 'notes'])

/**
 * Ruta del DTO → campo del formulario. `slots.i.label` va al nombre de la visita; el resto de
 * `slots.i.*` a la propia visita. En el diálogo de una sola visita (`single`) las rutas planas del
 * DTO de un slot (`label`, `durationMinutes`…) van a la visita 0.
 */
export function mapVisitsServerPath(path: string, options: { single?: boolean } = {}): string | null {
  const slot = /^slots\.(\d+)(?:\.(\w+))?$/.exec(path)
  if (slot) return slot[2] === 'label' ? `visits.${slot[1]}.label` : `visits.${slot[1]}`
  if (options.single && SLOT_FIELDS.has(path)) return path === 'label' ? 'visits.0.label' : 'visits.0'
  return null
}
