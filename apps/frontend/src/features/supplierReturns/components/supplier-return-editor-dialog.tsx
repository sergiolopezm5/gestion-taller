import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray, useForm } from 'react-hook-form'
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
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { getMaterialsRequest } from '@/features/materials/api/materials-api'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import {
  createSupplierReturnRequest,
  updateSupplierReturnRequest,
} from '@/features/supplierReturns/api/supplier-returns-api'
import {
  buildSupplierReturnPayload,
  emptyReturnLine,
  supplierReturnDefaults,
  supplierReturnFormSchema,
  type SupplierReturnFormValues,
} from '@/features/supplierReturns/model/supplier-return-form-schema'
import type { SupplierReturn } from '@/features/supplierReturns/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'supplier-return-form'

export function SupplierReturnEditorDialog({
  open,
  canWrite,
  item,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  item?: SupplierReturn | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const initialValues = useMemo(() => supplierReturnDefaults(item), [item])
  const form = useForm<SupplierReturnFormValues>({
    resolver: zodResolver(supplierReturnFormSchema),
    defaultValues: initialValues,
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const linesArray = useFieldArray({ control: form.control, name: 'lines' })
  const [serverMessage, setServerMessage] = useState<string>()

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
  const materialsQuery = useQuery({
    queryKey: queryKeys.materials('true'),
    queryFn: () => getMaterialsRequest('true'),
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: (values: SupplierReturnFormValues) => {
      const payload = buildSupplierReturnPayload(values)
      return item ? updateSupplierReturnRequest(item.id, payload) : createSupplierReturnRequest(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierReturns })
      await queryClient.invalidateQueries({ queryKey: queryKeys.inventory })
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

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Editar devolución proveedor' : 'Nueva devolución proveedor'}
      description="Documento logístico de salida de material al proveedor."
      formId={FORM_ID}
      submitLabel={item ? 'Guardar cambios' : 'Crear devolución'}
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
              name="workOrderId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>WO ID</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="vehicleId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Vehicle ID</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField name="supplierReturnNumber" label="Nº devolución proveedor" max={L.documentNumber} />
            <TextFormField name="notes" label="Notas" multiline rows={3} max={L.notes} className="md:col-span-4" />
          </div>

          <div className="space-y-2">
            {linesArray.fields.map((line, index) => (
              <div key={line.id} className="grid items-start gap-2 rounded-lg border p-3 md:grid-cols-12">
                <FormField
                  name={`lines.${index}.materialId`}
                  render={({ field }) => (
                    <FormItem className="md:col-span-4">
                      <FormLabel className="sr-only">Material de la línea {index + 1}</FormLabel>
                      <FormControl>
                        <Select {...field}>
                          <option value="">Material</option>
                          {(materialsQuery.data ?? []).map((material) => (
                            <option key={material.id} value={material.id}>
                              {material.sku ?? '-'} · {material.name}
                            </option>
                          ))}
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  name={`lines.${index}.nameSnapshot`}
                  render={({ field }) => (
                    <FormItem className="md:col-span-3">
                      <FormLabel className="sr-only">Nombre de la línea {index + 1}</FormLabel>
                      <FormControl>
                        <Input {...field} maxLength={L.lineName} placeholder="Nombre línea" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  name={`lines.${index}.quantity`}
                  render={({ field }) => (
                    <FormItem className="md:col-span-1">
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
                <TextFormField
                  name={`lines.${index}.supplierReferenceSnapshot`}
                  label={<span className="sr-only">Referencia proveedor de la línea {index + 1}</span>}
                  max={L.reference}
                  placeholder="Referencia proveedor"
                  className="md:col-span-12"
                />
              </div>
            ))}
          </div>

          <Button type="button" variant="outline" onClick={() => linesArray.append(emptyReturnLine(), { shouldFocus: false })}>
            Añadir línea
          </Button>
        </form>
      </Form>
    </FormModal>
  )
}
