import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import type { computedTotals } from '@/features/supplierInvoices/model/supplier-invoice-form-schema'

const TOTALS = [
  { name: 'totalNet', label: 'Total neto' },
  { name: 'totalTax', label: 'Total impuesto' },
  { name: 'totalGross', label: 'Total bruto' },
] as const

/**
 * «Aplicar stock» y totales. Con líneas los totales salen de ellas y los campos se bloquean;
 * sin líneas se escriben a mano (decimal, o vacío).
 */
export function SupplierInvoiceTotalsFields({
  hasLines,
  canApplyStock,
  totals,
}: {
  hasLines: boolean
  canApplyStock: boolean
  totals: ReturnType<typeof computedTotals>
}) {
  return (
    <div className="grid gap-3 rounded-xl border bg-muted/10 p-3 md:grid-cols-4">
      <FormField
        name="applyStock"
        render={({ field }) => (
          <FormItem className="flex items-center gap-2 space-y-0 self-end pb-2">
            <FormControl>
              <Switch checked={Boolean(field.value)} disabled={!canApplyStock} onCheckedChange={field.onChange} />
            </FormControl>
            <FormLabel>Aplicar stock sin albarán</FormLabel>
          </FormItem>
        )}
      />
      {TOTALS.map(({ name, label }) => (
        <FormField
          key={name}
          name={name}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{label}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  value={hasLines ? totals[name] : (field.value ?? '')}
                  disabled={hasLines}
                  type="number"
                  inputMode="decimal"
                  step="any"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      ))}
    </div>
  )
}
