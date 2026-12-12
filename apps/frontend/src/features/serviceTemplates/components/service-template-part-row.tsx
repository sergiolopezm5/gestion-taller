import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Form, TextFormField } from '@/components/ui/form'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import {
  partFieldPayload,
  partNumericFields,
  partToValues,
  serviceTemplatePartRowSchema,
  type ServiceTemplatePartRowValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import type { ServiceTemplatePart, UpdateServiceTemplatePartDto } from '@/features/serviceTemplates/model/types'
import type { ReportRowDirty } from '@/shared/forms/use-dirty-rows'
import { useInlineRowForm } from '@/shared/forms/use-inline-row-form'
import { NumberFormField } from '@/shared/ui/number-form-field'

/**
 * Fila de material ya guardada: un formulario propio que guarda al salir de cada campo,
 * solo si es válido y cambió (D-383). El error del servidor va a su campo.
 */
export function ServiceTemplatePartRow({
  part,
  onUpdate,
  onDelete,
  onError,
  onDirtyChange,
}: {
  part: ServiceTemplatePart
  onUpdate: (partId: string, payload: UpdateServiceTemplatePartDto) => Promise<ServiceTemplatePart>
  onDelete: (partId: string) => void
  onError: (message: string) => void
  onDirtyChange: ReportRowDirty
}) {
  const values = useMemo(() => partToValues(part), [part])
  const { form, rowProps } = useInlineRowForm<ServiceTemplatePartRowValues>({
    schema: serviceTemplatePartRowSchema,
    values,
    rowId: `part:${part.id}`,
    numericFields: partNumericFields,
    save: async (name, value) => partToValues(await onUpdate(part.id, partFieldPayload(name, String(value)))),
    onError,
    onDirtyChange,
  })

  return (
    <Form {...form}>
      <div {...rowProps} className="grid items-start gap-3 rounded-lg border bg-muted/30 p-3 md:grid-cols-7">
        <TextFormField name="nameSnapshot" label="Nombre" max={L.partName} />
        <TextFormField name="referenceSnapshot" label="Referencia" max={L.reference} />
        <NumberFormField name="quantity" label="Cantidad" />
        <TextFormField name="unit" label="Unidad" max={L.unit} />
        <NumberFormField name="unitPriceSnapshot" label="Precio" />
        <NumberFormField name="discountAmount" label="Descuento" />
        <div className="space-y-2">
          <p className="text-sm font-medium">Tipo</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-card px-3 py-1.5 text-xs font-medium text-foreground">
              {part.isPlaceholder ? 'Placeholder' : 'Inventario'}
            </span>
            <Button variant="outline" size="sm" type="button" onClick={() => onDelete(part.id)}>
              Eliminar
            </Button>
          </div>
        </div>
      </div>
    </Form>
  )
}
