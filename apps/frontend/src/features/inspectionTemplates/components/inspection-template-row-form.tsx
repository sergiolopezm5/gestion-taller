import { useMemo } from 'react'
import type { ReactNode } from 'react'
import type { z } from 'zod'
import { Form, TextFormField } from '@/components/ui/form'
import {
  inspectionRowFieldPayload,
  inspectionRowToValues,
  type InspectionRowValues,
} from '@/features/inspectionTemplates/model/inspection-template-form-schema'
import type { ReportRowDirty } from '@/shared/forms/use-dirty-rows'
import { useInlineRowForm } from '@/shared/forms/use-inline-row-form'

/**
 * Cabecera editable de una sección o de un punto de la plantilla: su propio formulario, que
 * guarda al salir del campo solo si es válido y cambió (D-383). `actions` son los botones de la fila.
 */
export function InspectionTemplateRowForm({
  rowId,
  row,
  schema,
  limits,
  noun,
  onUpdate,
  onError,
  onDirtyChange,
  actions,
}: {
  rowId: string
  row: { title: string; description: string | null }
  schema: z.ZodType
  limits: { title: number; description: number }
  /** «sección» o «punto», para las etiquetas accesibles. */
  noun: string
  onUpdate: (payload: { title?: string; description?: string | null }) => Promise<{ title: string; description: string | null }>
  onError: (message: string) => void
  onDirtyChange: ReportRowDirty
  actions: ReactNode
}) {
  const values = useMemo(() => inspectionRowToValues(row), [row])
  const { form, rowProps } = useInlineRowForm<InspectionRowValues>({
    schema,
    values,
    rowId,
    save: async (name, value) => inspectionRowToValues(await onUpdate(inspectionRowFieldPayload(name, String(value)))),
    onError,
    onDirtyChange,
  })

  return (
    <Form {...form}>
      <div {...rowProps} className="grid items-start gap-3 md:grid-cols-[1fr_1fr_auto]">
        <TextFormField
          name="title"
          label={<span className="sr-only">Título de la {noun}</span>}
          placeholder="Título"
          max={limits.title}
        />
        <TextFormField
          name="description"
          label={<span className="sr-only">Descripción de la {noun}</span>}
          placeholder="Descripción"
          max={limits.description}
        />
        <div className="flex gap-2">{actions}</div>
      </div>
    </Form>
  )
}
