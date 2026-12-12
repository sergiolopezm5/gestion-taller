import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  createSupplierProductRequest,
  updateSupplierProductRequest,
} from '@/features/inventory/api/inventory-api'
import { INVENTORY_LIMITS } from '@/features/inventory/model/limits'
import type { SupplierProduct } from '@/features/inventory/model/types'
import {
  supplierProductDefaults,
  supplierProductFormSchema,
  supplierProductPayload,
  type SupplierProductFormValues,
} from '@/features/inventory/model/supplier-product-form-schema'
import type { Supplier } from '@/features/suppliers/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { NumberFormField } from '@/shared/ui/number-form-field'

/** Alta o edición del proveedor de un material (coste, descuento, referencia y «preferido»). */
export function SupplierProductForm({
  materialId,
  editing,
  suppliers,
  onDone,
}: {
  materialId: string
  /** Vínculo en edición; `null` para uno nuevo. Quien lo usa cambia la `key` al cambiar de vínculo. */
  editing: SupplierProduct | null
  suppliers: Supplier[]
  /** Tras guardar o cancelar la edición. */
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [banner, setBanner] = useState<string>()
  const form = useForm<SupplierProductFormValues>({
    resolver: zodResolver(supplierProductFormSchema),
    defaultValues: supplierProductDefaults(editing),
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const mutation = useMutation({
    mutationFn: (payload: ReturnType<typeof supplierProductPayload>) =>
      editing
        ? updateSupplierProductRequest(materialId, editing.id, payload)
        : createSupplierProductRequest(materialId, payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryItemSupplierLinks(materialId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      ])
      form.reset(supplierProductDefaults())
      onDone()
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    if (mutation.isPending) return
    setBanner(undefined)
    try {
      await mutation.mutateAsync(supplierProductPayload(values))
    } catch (error) {
      setBanner(applyServerErrors(form, error))
      void focusFirstError(document.getElementById('supplier-product-form'))
    }
  })

  return (
    <Form {...form}>
      <form id="supplier-product-form" noValidate className="space-y-3 rounded-surface border bg-card p-4" onSubmit={submit}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            {editing ? 'Editar proveedor del producto' : 'Nuevo proveedor del producto'}
          </h3>
          {editing ? (
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancelar
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <FormField
            name="supplierId"
            render={({ field }) => (
              <FormItem>
                <FormLabel required>Proveedor</FormLabel>
                <FormControl>
                  <Select
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    disabled={Boolean(editing)}
                  >
                    <option value="">Seleccionar</option>
                    {suppliers.map((supplier) => (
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
          <TextFormField
            name="supplierReference"
            label="Referencia proveedor"
            max={INVENTORY_LIMITS.supplierReference}
          />
          <NumberFormField name="lastCost" label="Último coste" />
          <NumberFormField name="lastDiscountPercent" label="Descuento %" max={100} />
        </div>

        <FormField
          name="preferred"
          render={({ field }) => (
            <FormItem className="flex items-center gap-3 space-y-0">
              <FormControl>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </FormControl>
              <FormLabel className="cursor-pointer">Marcar como proveedor preferido</FormLabel>
            </FormItem>
          )}
        />

        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Guardando...' : editing ? 'Guardar cambios' : 'Agregar proveedor'}
        </Button>
        {banner ? (
          <p role="alert" className="text-sm text-destructive">
            {banner}
          </p>
        ) : null}
      </form>
    </Form>
  )
}
