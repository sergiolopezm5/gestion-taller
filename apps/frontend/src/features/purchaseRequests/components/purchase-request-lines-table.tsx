import { Package } from 'lucide-react'
import { useFormContext } from 'react-hook-form'
import { FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import {
  emptyPurchaseRequestLine,
  type PurchaseRequestFormValues,
} from '@/features/purchaseRequests/model/purchase-request-form-schema'
import { MaterialLookupInput } from '@/features/workOrderServices/components/material-lookup-input'
import { ReorderableEditableTable } from '@/features/workOrderServices/components/reorderable-editable-table'

const COLUMNS = [
  { key: 'ref', header: 'Referencia', width: '20%', minWidthPx: 160 },
  { key: 'name', header: 'Material', width: '34%', minWidthPx: 240, multiline: true, cellClassName: 'min-w-0' },
  { key: 'qty', header: 'Cantidad', width: '12%', minWidthPx: 88 },
  { key: 'notes', header: 'Notas', width: '34%', minWidthPx: 240, multiline: true, cellClassName: 'min-w-0' },
]

/**
 * Tabla de líneas de la solicitud (escritorio). Cada celda es un `FormField` de `lines.N.campo`
 * con su mensaje de error debajo; va dentro del `<Form>` del diálogo.
 */
export function PurchaseRequestLinesTable({
  rowIds,
  onAppend,
  onRemove,
  onReorder,
}: {
  /** Ids estables de las filas (los de `useFieldArray`), en el orden actual. */
  rowIds: string[]
  onAppend: (line: ReturnType<typeof emptyPurchaseRequestLine>) => void
  onRemove: (index: number) => void
  onReorder: (orderedIds: string[]) => void
}) {
  const form = useFormContext<PurchaseRequestFormValues>()

  return (
    <ReorderableEditableTable
      icon={<Package className="h-4 w-4" />}
      columns={COLUMNS}
      rows={rowIds.map((rowId, index) => ({
        id: rowId,
        onDelete: () => onRemove(index),
        cells: [
          <FormField
            key="ref"
            name={`lines.${index}.estimatedReference`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <MaterialLookupInput
                    value={field.value}
                    searchBy="sku"
                    dropdownWidth={360}
                    maxLength={L.reference}
                    onInputChange={field.onChange}
                    onFreeTextChange={field.onChange}
                    onBlurCommit={field.onBlur}
                    onPick={(item) => {
                      form.setValue(`lines.${index}.materialId`, item.materialId, { shouldDirty: true })
                      form.setValue(`lines.${index}.estimatedReference`, item.sku ?? '', {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                      if (!form.getValues(`lines.${index}.description`)) {
                        form.setValue(`lines.${index}.description`, item.name, {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />,
          <FormField
            key="name"
            name={`lines.${index}.description`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <MaterialLookupInput
                    value={field.value}
                    searchBy="name"
                    multiline
                    dropdownWidth={420}
                    maxLength={L.lineName}
                    onInputChange={field.onChange}
                    onFreeTextChange={field.onChange}
                    onBlurCommit={field.onBlur}
                    onPick={(item) => {
                      form.setValue(`lines.${index}.materialId`, item.materialId, { shouldDirty: true })
                      form.setValue(`lines.${index}.estimatedReference`, item.sku ?? '', {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                      form.setValue(`lines.${index}.description`, item.name, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />,
          <FormField
            key="qty"
            name={`lines.${index}.quantity`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input {...field} inputMode="decimal" aria-label="Cantidad" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />,
          <FormField
            key="notes"
            name={`lines.${index}.notes`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input {...field} maxLength={L.notes} aria-label="Notas de la línea" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />,
        ],
      }))}
      onReorder={onReorder}
      addLabel="Añadir Material"
      onAdd={() => onAppend(emptyPurchaseRequestLine())}
    />
  )
}
