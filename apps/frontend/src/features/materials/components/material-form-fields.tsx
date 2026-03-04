import type { ReactNode } from 'react'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import type { InventoryCategory, InventorySubcategory } from '@/features/inventory/model/types'
import {
  getScopedSubcategories,
  type MaterialFormMode,
  type MaterialFormState,
  type TireMaterialFormState,
} from '@/features/materials/lib/material-form'
import { MaterialTypeFields } from '@/features/materials/components/material-type-fields'

export function MaterialFormFields({
  mode,
  value,
  skuValue,
  skuHelperText,
  categories,
  subcategories,
  initialStock,
  onInitialStockChange,
  onChange,
}: {
  mode: MaterialFormMode
  value: MaterialFormState
  skuValue: string
  skuHelperText?: string
  categories: InventoryCategory[]
  subcategories: InventorySubcategory[]
  initialStock?: string
  onInitialStockChange?: (value: string) => void
  onChange: (patch: Partial<MaterialFormState>) => void
}) {
  const scopedSubcategories = getScopedSubcategories(subcategories, value.categoryId)

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">Identidad</h3>
          <p className="text-xs text-muted-foreground">
            El SKU se genera automaticamente con la jerarquia y la marca. Es una vista previa hasta guardar.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="SKU previsto">
            <Input value={skuValue} readOnly />
            {skuHelperText ? <p className="text-xs text-muted-foreground">{skuHelperText}</p> : null}
          </Field>
          <Field label="EAN">
            <Input value={value.ean} onChange={(event) => onChange({ ean: event.target.value })} />
          </Field>
          <Field label="Ref. fabricante">
            <Input
              value={value.manufacturerRef}
              onChange={(event) => onChange({ manufacturerRef: event.target.value })}
            />
          </Field>
          <Field label="Unidad">
            <Input
              required
              value={value.unit}
              onChange={(event) => onChange({ unit: event.target.value })}
            />
          </Field>
          <Field label="Nombre" className="md:col-span-2">
            <Input
              required
              value={value.name}
              onChange={(event) => onChange({ name: event.target.value })}
            />
          </Field>
          <Field label="Marca" className="md:col-span-2">
            <Input
              required
              value={value.brand}
              onChange={(event) => onChange({ brand: event.target.value })}
            />
          </Field>
          {typeof initialStock === 'string' ? (
            <Field label="Stock inicial" className="md:col-span-2">
              <Input
                inputMode="decimal"
                min="0"
                value={initialStock}
                onChange={(event) => onInitialStockChange?.(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Si informas una cantidad distinta de 0, se aplicara un ajuste automatico al crear.
              </p>
            </Field>
          ) : null}
        </div>
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">Clasificacion</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Categoria">
            <Select
              value={value.categoryId}
              onChange={(event) =>
                onChange({
                  categoryId: event.target.value,
                  subcategoryId:
                    event.target.value && event.target.value === value.categoryId ? value.subcategoryId : '',
                })
              }
            >
              <option value="">Sin categoria</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Subcategoria">
            <Select
              value={value.subcategoryId}
              onChange={(event) => onChange({ subcategoryId: event.target.value })}
              disabled={!value.categoryId}
            >
              <option value="">Sin subcategoria</option>
              {scopedSubcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>
                  {subcategory.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo">
            <Input value={mode === 'TIRE' ? 'Neumatico' : 'Material'} readOnly />
          </Field>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">Detalles</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Ubicacion">
            <Input value={value.location} onChange={(event) => onChange({ location: event.target.value })} />
          </Field>
          <Field label="Descripcion" className="md:col-span-2">
            <textarea
              value={value.description}
              onChange={(event) => onChange({ description: event.target.value })}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </Field>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">Pricing</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Precio base venta">
            <Input
              inputMode="decimal"
              value={value.salePriceBase}
              onChange={(event) => onChange({ salePriceBase: event.target.value })}
            />
          </Field>
          <Field label="Margen %">
            <Input
              inputMode="decimal"
              value={value.marginOverridePercent}
              onChange={(event) => onChange({ marginOverridePercent: event.target.value })}
            />
          </Field>
          <Field label="IVA %">
            <Input
              inputMode="decimal"
              value={value.taxOverridePercent}
              onChange={(event) => onChange({ taxOverridePercent: event.target.value })}
            />
          </Field>
          <Field label="Descuento %">
            <Input
              inputMode="decimal"
              value={value.discountOverridePercent}
              onChange={(event) => onChange({ discountOverridePercent: event.target.value })}
            />
          </Field>
          <Field label="Descuento €">
            <Input
              inputMode="decimal"
              value={value.discountOverrideAmount}
              onChange={(event) => onChange({ discountOverrideAmount: event.target.value })}
            />
          </Field>
          <Field label="Stock minimo">
            <Input
              inputMode="decimal"
              value={value.minStockOverride}
              onChange={(event) => onChange({ minStockOverride: event.target.value })}
            />
          </Field>
        </div>
      </section>

      {mode === 'TIRE' ? (
        <MaterialTypeFields
          value={value as TireMaterialFormState}
          onChange={(patch) => onChange(patch as Partial<MaterialFormState>)}
        />
      ) : null}
    </div>
  )
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
