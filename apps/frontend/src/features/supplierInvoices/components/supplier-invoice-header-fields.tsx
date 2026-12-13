import { FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import type { Supplier } from '@/features/suppliers/model/types'

/** Cabecera de la factura: proveedor (con confirmación al cambiar), número y fecha. */
export function SupplierInvoiceHeaderFields({
  suppliers,
  onSupplierChange,
}: {
  suppliers: Supplier[]
  onSupplierChange: (supplierId: string) => void
}) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <FormField
        name="supplierId"
        render={({ field }) => (
          <FormItem>
            <FormLabel required>Proveedor</FormLabel>
            <FormControl>
              <Select
                name={field.name}
                ref={field.ref}
                value={field.value ?? ''}
                onBlur={field.onBlur}
                onChange={(event) => onSupplierChange(event.target.value)}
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
      <TextFormField name="invoiceNumber" label="Nº factura proveedor" max={L.documentNumber} />
      <FormField
        name="invoiceDate"
        render={({ field }) => (
          <FormItem>
            <FormLabel required>Fecha factura</FormLabel>
            <FormControl>
              <Input {...field} value={field.value ?? ''} type="date" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  )
}
