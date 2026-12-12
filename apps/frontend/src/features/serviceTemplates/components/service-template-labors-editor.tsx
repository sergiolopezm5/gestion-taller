import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { ServiceTemplateLaborRow } from '@/features/serviceTemplates/components/service-template-labor-row'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import {
  emptyLaborValues,
  laborValuesToPayload,
  serviceTemplateLaborSchema,
  type ServiceTemplateLaborValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import type {
  CreateServiceTemplateLaborDto,
  ServiceTemplateLabor,
  UpdateServiceTemplateLaborDto,
} from '@/features/serviceTemplates/model/types'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { useReportRowDirty, type ReportRowDirty } from '@/shared/forms/use-dirty-rows'
import { DurationInput } from '@/shared/ui/duration-input'
import { NumberFormField } from '@/shared/ui/number-form-field'

/** Mano de obra de la plantilla: filas que guardan al salir del campo y una fila de borrador para añadir. */
export function ServiceTemplateLaborsEditor({
  labors,
  disabled,
  onCreate,
  onUpdate,
  onDelete,
  onError,
  onDirtyChange,
}: {
  labors: ServiceTemplateLabor[]
  disabled?: boolean
  onCreate: (payload: CreateServiceTemplateLaborDto) => Promise<unknown>
  onUpdate: (laborId: string, payload: UpdateServiceTemplateLaborDto) => Promise<ServiceTemplateLabor>
  onDelete: (laborId: string) => void
  onError: (message: string) => void
  onDirtyChange: ReportRowDirty
}) {
  const form = useForm<ServiceTemplateLaborValues>({
    resolver: zodResolver(serviceTemplateLaborSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: emptyLaborValues,
  })
  useReportRowDirty(onDirtyChange, 'labor-draft', form.formState.isDirty)

  const add = form.handleSubmit(
    async (values) => {
      if (disabled) return
      try {
        await onCreate(laborValuesToPayload(values))
        form.reset(emptyLaborValues)
      } catch (error) {
        const banner = applyServerErrors(form, error)
        if (banner) onError(banner)
        else void focusFirstError()
      }
    },
    () => void focusFirstError(),
  )

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Labores</h3>
        <p className="text-xs text-muted-foreground">Gestiona mano de obra incluida en la plantilla.</p>
      </div>

      <div className="space-y-3">
        {labors.map((labor) => (
          <ServiceTemplateLaborRow
            key={labor.id}
            labor={labor}
            onUpdate={onUpdate}
            onDelete={onDelete}
            onError={onError}
            onDirtyChange={onDirtyChange}
          />
        ))}
      </div>

      <Form {...form}>
        <div
          className="grid items-start gap-3 rounded-lg border border-dashed p-3 md:grid-cols-6"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
              event.preventDefault()
              void add()
            }
          }}
        >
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
                  onCommit={() => field.onBlur()}
                />
                <FormMessage />
              </FormItem>
            )}
          />
          <NumberFormField name="rateSnapshot" label="Tarifa" />
          <div className="space-y-2">
            <NumberFormField name="discountPercent" label="Descuento %" max={100} />
            <Button type="button" size="sm" disabled={disabled || form.formState.isSubmitting} onClick={() => void add()}>
              Añadir
            </Button>
          </div>
        </div>
      </Form>
    </section>
  )
}
