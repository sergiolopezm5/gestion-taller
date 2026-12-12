import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Form, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import {
  laborFieldPayload,
  laborNumericFields,
  laborToValues,
  serviceTemplateLaborSchema,
  type ServiceTemplateLaborValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import type { ServiceTemplateLabor, UpdateServiceTemplateLaborDto } from '@/features/serviceTemplates/model/types'
import type { ReportRowDirty } from '@/shared/forms/use-dirty-rows'
import { useInlineRowForm } from '@/shared/forms/use-inline-row-form'
import { DurationInput } from '@/shared/ui/duration-input'
import { NumberFormField } from '@/shared/ui/number-form-field'

/**
 * Fila de mano de obra ya guardada: un formulario propio que guarda al salir de cada campo,
 * solo si es válido y cambió (D-383). El error del servidor va a su campo.
 */
export function ServiceTemplateLaborRow({
  labor,
  onUpdate,
  onDelete,
  onError,
  onDirtyChange,
}: {
  labor: ServiceTemplateLabor
  onUpdate: (laborId: string, payload: UpdateServiceTemplateLaborDto) => Promise<ServiceTemplateLabor>
  onDelete: (laborId: string) => void
  onError: (message: string) => void
  onDirtyChange: ReportRowDirty
}) {
  const values = useMemo(() => laborToValues(labor), [labor])
  const { form, commit, rowProps } = useInlineRowForm<ServiceTemplateLaborValues>({
    schema: serviceTemplateLaborSchema,
    values,
    rowId: `labor:${labor.id}`,
    numericFields: laborNumericFields,
    save: async (name, value) => laborToValues(await onUpdate(labor.id, laborFieldPayload(name, String(value)))),
    onError,
    onDirtyChange,
  })

  return (
    <Form {...form}>
      <div {...rowProps} className="grid items-start gap-3 rounded-lg border bg-muted/30 p-3 md:grid-cols-6">
        <TextFormField name="name" label="Nombre" max={L.laborName} />
        <TextFormField name="description" label="Descripción" max={L.laborDescription} />
        <NumberFormField name="estimatedMinutes" label="Est. min" integer step="1" />
        <FormField
          name="billedMinutes"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>Tiempo facturado</FormLabel>
              <DurationInput
                compact
                value={field.value}
                invalid={Boolean(fieldState.error)}
                onChange={(minutes) => field.onChange(minutes === null ? '' : String(minutes))}
                onCommit={() => {
                  field.onBlur()
                  void commit('billedMinutes')
                }}
              />
              <FormMessage />
            </FormItem>
          )}
        />
        <NumberFormField name="rateSnapshot" label="Tarifa" />
        <div className="space-y-2">
          <NumberFormField name="discountPercent" label="Descuento %" max={100} />
          <Button variant="outline" size="sm" type="button" onClick={() => onDelete(labor.id)}>
            Eliminar
          </Button>
        </div>
      </div>
    </Form>
  )
}
