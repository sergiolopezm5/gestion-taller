import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'

export function InventoryScopeSettingsCard({
  title,
  description,
  value,
  disabled,
  onChange,
}: {
  title: string
  description: string
  value: {
    taxPercent: string
    marginPercent: string
    discountPercent: string
    minStock: string
  }
  disabled?: boolean
  onChange: (patch: Partial<typeof value>) => void
}) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="IVA %">
          <Input
            disabled={disabled}
            inputMode="decimal"
            value={value.taxPercent}
            onChange={(event) => onChange({ taxPercent: event.target.value })}
          />
        </Field>
        <Field label="Margen %">
          <Input
            disabled={disabled}
            inputMode="decimal"
            value={value.marginPercent}
            onChange={(event) => onChange({ marginPercent: event.target.value })}
          />
        </Field>
        <Field label="Descuento %">
          <Input
            disabled={disabled}
            inputMode="decimal"
            value={value.discountPercent}
            onChange={(event) => onChange({ discountPercent: event.target.value })}
          />
        </Field>
        <Field label="Stock minimo">
          <Input
            disabled={disabled}
            inputMode="decimal"
            value={value.minStock}
            onChange={(event) => onChange({ minStock: event.target.value })}
          />
        </Field>
      </div>
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
