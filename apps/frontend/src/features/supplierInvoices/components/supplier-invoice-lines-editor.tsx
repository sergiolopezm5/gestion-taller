import { Package } from 'lucide-react'
import { useFormContext, useWatch } from 'react-hook-form'
import type { UseFieldArrayReturn } from 'react-hook-form'
import { FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import {
  emptyInvoiceLine,
  invoiceLineAmounts,
  type SupplierInvoiceFormValues,
} from '@/features/supplierInvoices/model/supplier-invoice-form-schema'
import { MaterialLookupInput } from '@/features/workOrderServices/components/material-lookup-input'
import { ReorderableEditableTable } from '@/features/workOrderServices/components/reorderable-editable-table'
import { findMovedIndexes } from '@/features/supplierInvoices/model/reorder'

type LineFieldName = keyof SupplierInvoiceFormValues['lines'][number]

const READONLY_CELL = 'block h-8 rounded-md border bg-muted/20 px-2 py-1.5 text-xs'

function TextCell({ index, name, label, max }: { index: number; name: LineFieldName; label: string; max: number }) {
  return (
    <FormField
      name={`lines.${index}.${name}`}
      render={({ field }) => (
        <FormItem className="space-y-0.5">
          <FormControl>
            <Input
              name={field.name}
              ref={field.ref}
              value={field.value ?? ''}
              onChange={field.onChange}
              onBlur={field.onBlur}
              maxLength={max}
              aria-label={`${label} de la línea ${index + 1}`}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

function NumberCell({ index, name, label }: { index: number; name: LineFieldName; label: string }) {
  return (
    <FormField
      name={`lines.${index}.${name}`}
      render={({ field }) => (
        <FormItem className="space-y-0.5">
          <FormControl>
            <Input
              {...field}
              value={field.value ?? ''}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              aria-label={`${label} de la línea ${index + 1}`}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

/** Celda del buscador de materiales (referencia o nombre) enlazada a su campo del formulario. */
function LookupCell({ index, kind }: { index: number; kind: 'sku' | 'name' }) {
  const form = useFormContext<SupplierInvoiceFormValues>()
  const name = kind === 'sku' ? 'oemReferenceSnapshot' : 'nameSnapshot'
  const set = (field: LineFieldName, value: string, validate = false) =>
    form.setValue(`lines.${index}.${field}`, value, { shouldDirty: true, shouldValidate: validate })

  return (
    <FormField
      name={`lines.${index}.${name}`}
      render={({ field }) => (
        <FormItem className="space-y-0.5">
          <FormControl>
            <MaterialLookupInput
              value={field.value ?? ''}
              searchBy={kind}
              dropdownWidth={kind === 'sku' ? 360 : 420}
              multiline={kind === 'name'}
              maxLength={kind === 'sku' ? L.reference : L.lineName}
              onInputChange={field.onChange}
              onFreeTextChange={field.onChange}
              onBlurCommit={field.onBlur}
              onPick={(item) => {
                set('materialId', item.materialId)
                set('oemReferenceSnapshot', item.sku)
                if (kind === 'name') set('nameSnapshot', item.name, true)
                else if (!form.getValues(`lines.${index}.nameSnapshot`)) set('nameSnapshot', item.name, true)
              }}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

function OriginCell({ index }: { index: number }) {
  const { control } = useFormContext<SupplierInvoiceFormValues>()
  const origin = useWatch({ control, name: `lines.${index}.goodsReceiptInternalNumber` })
  return <span className={READONLY_CELL}>{origin || '-'}</span>
}

function AmountCell({ index, kind }: { index: number; kind: 'unitNet' | 'totalNet' | 'totalGross' }) {
  const { control } = useFormContext<SupplierInvoiceFormValues>()
  const line = useWatch({ control, name: `lines.${index}` })
  const amounts = invoiceLineAmounts(line ?? emptyInvoiceLine())
  return <span className={READONLY_CELL}>{amounts[kind].toFixed(2)}</span>
}

/**
 * Líneas de la factura. El array lo crea el formulario (`useFieldArray`) porque también lo
 * reemplaza al cambiar de proveedor o de albaranes; aquí solo se pintan, se añaden, se borran y se reordenan.
 */
export function SupplierInvoiceLinesEditor({ array }: { array: UseFieldArrayReturn<SupplierInvoiceFormValues, 'lines'> }) {
  const { fields, append, remove, move } = array

  return (
    <div className="space-y-2">
      <ReorderableEditableTable
        icon={<Package className="h-4 w-4" />}
        columns={[
          { key: 'ref', header: 'Referencia', width: '12%', minWidthPx: 150 },
          { key: 'name', header: 'Material', width: '18%', minWidthPx: 220, multiline: true, cellClassName: 'min-w-0' },
          { key: 'origin', header: 'Albarán origen', width: '11%', minWidthPx: 140 },
          { key: 'supplierRef', header: 'Ref. proveedor', width: '11%', minWidthPx: 140 },
          { key: 'qty', header: 'Cantidad', width: '7%', minWidthPx: 90 },
          { key: 'cost', header: 'Precio', width: '8%', minWidthPx: 100 },
          { key: 'discount', header: 'Dto %', width: '6%', minWidthPx: 80 },
          { key: 'tax', header: 'IVA %', width: '6%', minWidthPx: 80 },
          { key: 'unitNet', header: 'P. unit. neto', width: '9%', minWidthPx: 120 },
          { key: 'totalNet', header: 'Total neto', width: '9%', minWidthPx: 120 },
          { key: 'totalGross', header: 'Total bruto', width: '9%', minWidthPx: 120 },
        ]}
        rows={fields.map((field, index) => ({
          id: field.id,
          onDelete: () => remove(index),
          cells: [
            <LookupCell key="ref" index={index} kind="sku" />,
            <LookupCell key="name" index={index} kind="name" />,
            <OriginCell key="origin" index={index} />,
            <TextCell key="supplierRef" index={index} name="supplierReferenceSnapshot" label="Ref. proveedor" max={L.reference} />,
            <NumberCell key="qty" index={index} name="quantity" label="Cantidad" />,
            <NumberCell key="cost" index={index} name="unitCost" label="Precio" />,
            <NumberCell key="discount" index={index} name="supplierDiscountPercent" label="Descuento" />,
            <NumberCell key="tax" index={index} name="supplierTaxPercent" label="IVA" />,
            <AmountCell key="unitNet" index={index} kind="unitNet" />,
            <AmountCell key="totalNet" index={index} kind="totalNet" />,
            <AmountCell key="totalGross" index={index} kind="totalGross" />,
          ],
        }))}
        onReorder={(orderedIds) => {
          const moved = findMovedIndexes(
            fields.map((field) => field.id),
            orderedIds,
          )
          if (moved) move(moved.from, moved.to)
        }}
        addLabel="Añadir Material"
        onAdd={() => append(emptyInvoiceLine(), { shouldFocus: false })}
      />
    </div>
  )
}
