import { z } from 'zod'
import { WORKFLOW_LIMITS } from '@/features/workflow/model/limits'
import type { WorkflowColumn } from '@/features/workflow/model/types'
import { formatMinutesShort } from '@/shared/lib/status-alert'
import '@/shared/forms/zod-es'

/**
 * Fila de una columna del tablero (`UpdateWorkOrderColumnDto`): nombre y aviso por tiempo en el
 * estado. `alertAfterMinutes` es texto (como lo da `DurationInput`); vacío = sin aviso.
 */
export const workflowColumnSchema = z
  .object({
    name: z.string().trim().min(1, 'Obligatorio').max(WORKFLOW_LIMITS.columnName),
    alertAfterMinutes: z.string(),
  })
  .superRefine((values, ctx) => {
    const raw = values.alertAfterMinutes.trim()
    if (raw === '') return
    const minutes = Number(raw)
    const issue = (message: string) => ctx.addIssue({ code: 'custom', path: ['alertAfterMinutes'], message })
    if (!Number.isInteger(minutes)) issue('El aviso debe ser un número entero de minutos')
    else if (minutes < WORKFLOW_LIMITS.alertMinMinutes) issue(`El aviso mínimo es de ${WORKFLOW_LIMITS.alertMinMinutes} minutos`)
    else if (minutes > WORKFLOW_LIMITS.alertMaxMinutes) {
      issue(`El aviso máximo es de ${formatMinutesShort(WORKFLOW_LIMITS.alertMaxMinutes)}`)
    }
  })

export type WorkflowColumnValues = z.infer<typeof workflowColumnSchema>

export function workflowColumnToValues(column: WorkflowColumn): WorkflowColumnValues {
  return { name: column.name, alertAfterMinutes: column.alertAfterMinutes ? String(column.alertAfterMinutes) : '' }
}

/** Cuerpo del PATCH para un solo campo de la fila. */
export function workflowColumnFieldPayload(name: keyof WorkflowColumnValues, value: string) {
  if (name === 'name') return { name: value.trim() }
  const raw = value.trim()
  return { alertAfterMinutes: raw === '' ? null : Number(raw) }
}

export const workflowColumnNumericFields = ['alertAfterMinutes'] as const
