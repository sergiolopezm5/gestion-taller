import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createPurchaseOrderRequest,
  updatePurchaseOrderRequest,
} from '@/features/purchaseOrders/api/purchase-orders-api'
import { PurchaseOrderLinesEditor } from '@/features/purchaseOrders/components/purchase-order-lines-editor'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { readLineErrors } from '@/features/purchaseOrders/model/line-fields'
import {
  mapPurchaseOrderServerPath,
  PURCHASE_ORDER_LINE_FIELDS,
  PURCHASE_ORDER_STATUS_LABELS,
  purchaseOrderFormDefaults,
  purchaseOrderFormSchema,
  purchaseOrderPayload,
  type PurchaseOrderFormValues,
} from '@/features/purchaseOrders/model/purchase-order-form-schema'
import type { PurchaseOrder, PurchaseOrderStatus } from '@/features/purchaseOrders/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { hasDirtyFields } from '@/shared/forms/dirty-fields'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'purchase-order-form'

export function PurchaseOrderEditorDialog({
  open,
  canWrite,
  order,
  initialMaterialId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  order: PurchaseOrder | null
  initialMaterialId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const form = useForm<PurchaseOrderFormValues>({
    resolver: zodResolver(purchaseOrderFormSchema),
    defaultValues: purchaseOrderFormDefaults({}),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const { errors, isDirty, dirtyFields, isSubmitted, touchedFields } = form.formState
  // En la edición las líneas solo viajan si se tocaron (se lee en el render para que RHF siga los cambios).
  const linesChanged = hasDirtyFields(dirtyFields.lines)
  const status = useWatch({ control: form.control, name: 'status' })
  const [serverMessage, setServerMessage] = useState<string>()

  useEffect(() => {
    if (!open) return
    form.reset(purchaseOrderFormDefaults({ order, initialMaterialId }))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
  }, [form, open, order, initialMaterialId])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: (values: PurchaseOrderFormValues) => {
      if (order) {
        return updatePurchaseOrderRequest(order.id, purchaseOrderPayload(values, linesChanged))
      }
      return createPurchaseOrderRequest(purchaseOrderPayload(values, true))
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders })
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, mapPurchaseOrderServerPath))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  const linesError = errors.lines?.root?.message ?? errors.lines?.message

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={order ? 'Editar pedido de compra' : 'Nuevo pedido de compra'}
      description="Pedido mínimo para preparar albaranes posteriores."
      formId={FORM_ID}
      submitLabel={order ? 'Guardar cambios' : 'Crear pedido'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite}
      errorMessage={serverMessage}
      isDirty={isDirty}
      maxWidthClassName="sm:max-w-5xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-4" onSubmit={submit}>
          {order ? (
            <p className="text-xs text-muted-foreground">
              Número interno: <span className="font-medium text-foreground">{order.internalNumber}</span>
            </p>
          ) : null}
          <div className="grid gap-3 md:grid-cols-4">
            <FormField
              name="supplierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required={status === 'CONFIRMED'}>Proveedor</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">Seleccionar</option>
                      {(suppliersQuery.data ?? []).map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField name="supplierOrderNumber" label="Nº pedido proveedor" max={L.documentNumber} />
            <FormField
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Estado</FormLabel>
                  <FormControl>
                    <Select
                      {...field}
                      onChange={(event) => {
                        field.onChange(event)
                        // El proveedor pasa a ser obligatorio (o deja de serlo): se revisa su aviso.
                        if (isSubmitted || touchedFields.supplierId) void form.trigger('supplierId')
                      }}
                    >
                      {(Object.keys(PURCHASE_ORDER_STATUS_LABELS) as PurchaseOrderStatus[]).map((value) => (
                        <option key={value} value={value}>
                          {PURCHASE_ORDER_STATUS_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="orderedAt"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>Fecha</FormLabel>
                  <FormControl>
                    <Input {...field} type="date" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField name="notes" label="Notas" multiline rows={3} max={L.notes} className="md:col-span-4" />
          </div>

          <div className="space-y-2">
            <Controller
              control={form.control}
              name="lines"
              render={({ field }) => (
                <PurchaseOrderLinesEditor
                  lines={field.value}
                  onChange={field.onChange}
                  errors={field.value.map((_, index) => readLineErrors(errors.lines?.[index], PURCHASE_ORDER_LINE_FIELDS))}
                  onFieldBlur={(index, name) => void form.trigger(`lines.${index}.${name}`)}
                />
              )}
            />
            {linesError ? (
              <p data-invalid role="alert" className="text-xs text-destructive">
                {linesError}
              </p>
            ) : null}
          </div>
        </form>
      </Form>
    </FormModal>
  )
}
