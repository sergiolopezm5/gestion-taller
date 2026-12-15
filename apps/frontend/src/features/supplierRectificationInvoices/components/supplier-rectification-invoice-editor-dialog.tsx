import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { DateInput } from '@/shared/ui/date-input'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { getSupplierInvoicesRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import {
  createSupplierRectificationInvoiceRequest,
  updateSupplierRectificationInvoiceRequest,
} from '@/features/supplierRectificationInvoices/api/supplier-rectification-invoices-api'
import {
  buildSupplierRectificationPayload,
  emptyRectificationLine,
  supplierRectificationDefaults,
  supplierRectificationFormSchema,
  type SupplierRectificationFormValues,
} from '@/features/supplierRectificationInvoices/model/supplier-rectification-form-schema'
import type { SupplierRectificationInvoice } from '@/features/supplierRectificationInvoices/model/types'
import { getSupplierReturnsRequest } from '@/features/supplierReturns/api/supplier-returns-api'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'supplier-rectification-form'

export function SupplierRectificationInvoiceEditorDialog({
  open,
  canWrite,
  item,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  item?: SupplierRectificationInvoice | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const initialValues = useMemo(() => supplierRectificationDefaults(item), [item])
  const form = useForm<SupplierRectificationFormValues>({
    resolver: zodResolver(supplierRectificationFormSchema),
    defaultValues: initialValues,
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const linesArray = useFieldArray({ control: form.control, name: 'lines' })
  const [serverMessage, setServerMessage] = useState<string>()
  const supplierId = useWatch({ control: form.control, name: 'supplierId' })

  useEffect(() => {
    if (!open) return
    form.reset(initialValues)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
  }, [open, initialValues, form])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })
  const invoicesQuery = useQuery({
    queryKey: queryKeys.supplierInvoices,
    queryFn: getSupplierInvoicesRequest,
    enabled: open,
  })
  const returnsQuery = useQuery({
    queryKey: queryKeys.supplierReturns,
    queryFn: getSupplierReturnsRequest,
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: (values: SupplierRectificationFormValues) => {
      const payload = buildSupplierRectificationPayload(values)
      return item
        ? updateSupplierRectificationInvoiceRequest(item.id, payload)
        : createSupplierRectificationInvoiceRequest(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierRectificationInvoices })
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  const ofSupplier = <T extends { supplierId: string | null }>(rows: T[] | undefined) =>
    (rows ?? []).filter((row) => !supplierId || row.supplierId === supplierId)

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Editar factura rectificativa' : 'Nueva factura rectificativa'}
      description="Rectificación total o parcial sobre factura proveedor."
      formId={FORM_ID}
      submitLabel={item ? 'Guardar cambios' : 'Crear rectificativa'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite}
      errorMessage={serverMessage}
      isDirty={form.formState.isDirty}
      maxWidthClassName="sm:max-w-5xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 md:grid-cols-4">
            <FormField
              name="supplierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>Proveedor</FormLabel>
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
            <FormField
              name="supplierInvoiceId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>Factura proveedor</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">Seleccionar</option>
                      {ofSupplier(invoicesQuery.data).map((invoice) => (
                        <option key={invoice.id} value={invoice.id}>
                          {invoice.internalNumber} · {invoice.invoiceNumber ?? '-'}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="supplierReturnId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Devolución (opcional)</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">Sin devolución</option>
                      {ofSupplier(returnsQuery.data).map((supplierReturn) => (
                        <option key={supplierReturn.id} value={supplierReturn.id}>
                          {supplierReturn.internalNumber}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tipo</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="PARTIAL">Parcial</option>
                      <option value="TOTAL">Total</option>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField
              name="supplierRectificationNumber"
              label="Nº rectificativa proveedor"
              max={L.documentNumber}
            />
            <FormField
              name="invoiceDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>Fecha</FormLabel>
                  <FormControl>
                    <DateInput {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField name="notes" label="Notas" multiline rows={3} max={L.notes} className="md:col-span-4" />
          </div>

          <div className="space-y-2">
            {linesArray.fields.map((line, index) => (
              <div key={line.id} className="grid items-start gap-2 rounded-lg border p-3 md:grid-cols-12">
                <FormField
                  name={`lines.${index}.nameSnapshot`}
                  render={({ field }) => (
                    <FormItem className="md:col-span-6">
                      <FormLabel className="sr-only">Descripción de la línea {index + 1}</FormLabel>
                      <FormControl>
                        <Input {...field} maxLength={L.lineName} placeholder="Descripción" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  name={`lines.${index}.quantity`}
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel className="sr-only">Cantidad de la línea {index + 1}</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" inputMode="decimal" min={0} step="any" placeholder="Cantidad" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  name={`lines.${index}.unitCost`}
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel className="sr-only">Coste de la línea {index + 1}</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" inputMode="decimal" min={0} step="any" placeholder="Coste" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  className="md:col-span-2"
                  type="button"
                  variant="outline"
                  disabled={linesArray.fields.length === 1}
                  onClick={() => linesArray.remove(index)}
                >
                  Eliminar
                </Button>
              </div>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => linesArray.append(emptyRectificationLine(), { shouldFocus: false })}
          >
            Añadir línea
          </Button>
        </form>
      </Form>
    </FormModal>
  )
}
