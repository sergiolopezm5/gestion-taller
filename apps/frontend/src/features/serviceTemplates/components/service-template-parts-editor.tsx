import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { getInventorySearchRequest } from '@/features/inventory/api/inventory-api'
import { ServiceTemplatePartRow } from '@/features/serviceTemplates/components/service-template-part-row'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import {
  emptyPartDraft,
  partDraftToPayload,
  serviceTemplatePartDraftSchema,
  type ServiceTemplatePartDraftValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import type {
  CreateServiceTemplatePartDto,
  ServiceTemplatePart,
  UpdateServiceTemplatePartDto,
} from '@/features/serviceTemplates/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { useReportRowDirty, type ReportRowDirty } from '@/shared/forms/use-dirty-rows'
import { NumberFormField } from '@/shared/ui/number-form-field'

/** Materiales de la plantilla: filas que guardan al salir del campo y un borrador (inventario o placeholder) para añadir. */
export function ServiceTemplatePartsEditor({
  parts,
  disabled,
  onCreate,
  onUpdate,
  onDelete,
  onError,
  onDirtyChange,
}: {
  parts: ServiceTemplatePart[]
  disabled?: boolean
  onCreate: (payload: CreateServiceTemplatePartDto) => Promise<unknown>
  onUpdate: (partId: string, payload: UpdateServiceTemplatePartDto) => Promise<ServiceTemplatePart>
  onDelete: (partId: string) => void
  onError: (message: string) => void
  onDirtyChange: ReportRowDirty
}) {
  const form = useForm<ServiceTemplatePartDraftValues>({
    resolver: zodResolver(serviceTemplatePartDraftSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: emptyPartDraft,
  })
  useReportRowDirty(onDirtyChange, 'part-draft', form.formState.isDirty)

  const isPlaceholder = useWatch({ control: form.control, name: 'isPlaceholder' })
  const inventoryQueryText = useWatch({ control: form.control, name: 'inventoryQuery' })
  const selectedInventoryId = useWatch({ control: form.control, name: 'inventoryItemId' })
  const inventorySearch = useQuery({
    queryKey: queryKeys.inventorySearch(inventoryQueryText, 8),
    queryFn: () => getInventorySearchRequest({ q: inventoryQueryText, limit: 8 }),
    enabled: !isPlaceholder && !selectedInventoryId && inventoryQueryText.trim().length >= 2,
  })

  const add = form.handleSubmit(
    async (values) => {
      if (disabled) return
      try {
        await onCreate(partDraftToPayload(values))
        form.reset(emptyPartDraft)
      } catch (error) {
        const banner = applyServerErrors(form, error)
        if (banner) onError(banner)
        else void focusFirstError()
      }
    },
    () => void focusFirstError(),
  )

  function chooseMode(placeholder: boolean) {
    form.setValue('isPlaceholder', placeholder)
    if (placeholder) {
      form.setValue('inventoryItemId', '')
      form.setValue('inventoryQuery', '')
    }
    form.clearErrors(['inventoryItemId', 'placeholderLabel'])
  }

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Materiales</h3>
        <p className="text-xs text-muted-foreground">Define materiales de inventario o placeholders.</p>
      </div>

      <div className="space-y-3">
        {parts.map((part) => (
          <ServiceTemplatePartRow
            key={part.id}
            part={part}
            onUpdate={onUpdate}
            onDelete={onDelete}
            onError={onError}
            onDirtyChange={onDirtyChange}
          />
        ))}
      </div>

      <Form {...form}>
        <div
          className="space-y-3 rounded-lg border border-dashed p-3"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
              event.preventDefault()
              void add()
            }
          }}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={isPlaceholder ? 'outline' : 'default'}
              onClick={() => chooseMode(false)}
            >
              Inventario
            </Button>
            <Button
              type="button"
              size="sm"
              variant={isPlaceholder ? 'default' : 'outline'}
              onClick={() => chooseMode(true)}
            >
              Placeholder
            </Button>
          </div>

          {!isPlaceholder ? (
            <FormField
              name="inventoryItemId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Buscar inventario</FormLabel>
                  <FormControl>
                    <Input
                      name="inventoryQuery"
                      value={inventoryQueryText}
                      maxLength={200}
                      placeholder="Buscar por SKU o nombre..."
                      onBlur={field.onBlur}
                      onChange={(event) => {
                        form.setValue('inventoryQuery', event.target.value)
                        if (field.value) field.onChange('')
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                  {inventorySearch.data?.length ? (
                    <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
                      {inventorySearch.data.map((item) => (
                        <button
                          key={item.inventoryItemId}
                          type="button"
                          className="block min-h-11 w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted lg:min-h-0"
                          onClick={() => {
                            field.onChange(item.inventoryItemId)
                            form.setValue('inventoryQuery', item.name)
                            form.setValue('nameSnapshot', item.name.slice(0, L.partName), { shouldValidate: true })
                            form.setValue('referenceSnapshot', item.sku.slice(0, L.reference), { shouldValidate: true })
                            form.setValue('unit', item.unit.slice(0, L.unit), { shouldValidate: true })
                          }}
                        >
                          <span className="font-medium text-foreground">{item.name}</span>
                          <span className="ml-2 text-xs text-muted-foreground">{item.sku}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </FormItem>
              )}
            />
          ) : (
            <div className="grid items-start gap-3 md:grid-cols-3">
              <FormField
                name="placeholderLabel"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel required>Etiqueta placeholder</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        maxLength={L.placeholderLabel}
                        onChange={(event) => {
                          const next = event.target.value
                          // El nombre sigue a la etiqueta mientras no se haya tocado a mano (vacío o igual a ella).
                          const currentName = form.getValues('nameSnapshot')
                          const followsLabel = !currentName || currentName === field.value.slice(0, L.partName)
                          field.onChange(next)
                          if (followsLabel) form.setValue('nameSnapshot', next.slice(0, L.partName))
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <TextFormField name="placeholderCategory" label="Categoría" max={L.placeholderCategory} />
              <FormField
                name="placeholderRequired"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Requerido</FormLabel>
                    <Button
                      type="button"
                      variant={field.value ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      aria-pressed={field.value}
                      onClick={() => field.onChange(!field.value)}
                    >
                      {field.value ? 'Sí' : 'No'}
                    </Button>
                  </FormItem>
                )}
              />
            </div>
          )}

          <div className="grid items-start gap-3 md:grid-cols-6">
            <TextFormField name="nameSnapshot" label="Nombre" max={L.partName} required />
            <TextFormField name="referenceSnapshot" label="Referencia" max={L.reference} />
            <NumberFormField name="quantity" label="Cantidad" />
            <TextFormField name="unit" label="Unidad" max={L.unit} />
            <NumberFormField name="unitPriceSnapshot" label="Precio" />
            <NumberFormField name="discountAmount" label="Descuento" />
          </div>

          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={disabled || form.formState.isSubmitting} onClick={() => void add()}>
              Añadir material
            </Button>
          </div>
        </div>
      </Form>
    </section>
  )
}
