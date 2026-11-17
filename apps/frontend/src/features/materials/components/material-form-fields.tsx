import type { ReactNode } from 'react'
import { FolderOpen, Info, Package, Tag } from 'lucide-react'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import type { InventoryCategory, InventorySubcategory } from '@/features/inventory/model/types'
import {
  getScopedSubcategories,
  UNIT_OPTIONS,
  type MaterialFormMode,
  type MaterialFormState,
  type TireMaterialFormState,
} from '@/features/materials/lib/material-form'
import { MaterialTypeFields } from '@/features/materials/components/material-type-fields'
import { formatCurrency } from '@/shared/lib/format'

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
  const isKnownUnit = UNIT_OPTIONS.some((o) => o.value === value.unit)

  // Real-time sale price preview (client-side approximation)
  const previewSalePrice = (() => {
    const base = Number(value.salePriceBase)
    const margin = Number(value.marginOverridePercent)
    if (!value.salePriceBase || !base || Number.isNaN(base)) return null
    return margin && !Number.isNaN(margin) ? base * (1 + margin / 100) : base
  })()

  return (
    <div className="space-y-3">
      {/* Identidad */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-muted-foreground" />
          <div>
            <h3 className="text-sm font-semibold">Identidad</h3>
            <p className="text-xs text-muted-foreground">
              El SKU se genera automáticamente con la jerarquía y la marca. Es una vista previa hasta guardar.
            </p>
          </div>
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
          <Field label="Unidad" helperText="Tipo de unidad de medida del producto">
            <Select
              value={isKnownUnit ? value.unit : '__other__'}
              onChange={(event) => {
                if (event.target.value === '__other__') {
                  onChange({ unit: '' })
                } else {
                  onChange({ unit: event.target.value })
                }
              }}
            >
              {UNIT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              <option value="__other__">Otra unidad...</option>
            </Select>
            {!isKnownUnit ? (
              <Input
                placeholder="Escribe la unidad"
                value={value.unit}
                onChange={(event) => onChange({ unit: event.target.value })}
                className="mt-1"
              />
            ) : null}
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

          {/* Tire dimensions inline in Identidad for TIRE mode */}
          {mode === 'TIRE' ? (
            <div className="md:col-span-2">
              <MaterialTypeFields
                value={value as TireMaterialFormState}
                onChange={(patch) => onChange(patch as Partial<MaterialFormState>)}
              />
            </div>
          ) : null}

          {typeof initialStock === 'string' ? (
            <Field label="Stock inicial" className="md:col-span-2">
              <Input
                inputMode="decimal"
                min="0"
                value={initialStock}
                onChange={(event) => onInitialStockChange?.(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Si informas una cantidad distinta de 0, se aplicará un ajuste automático al crear.
              </p>
            </Field>
          ) : null}
        </div>
      </section>

      {/* Clasificacion */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Clasificación</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Categoría">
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
              <option value="">Sin categoría</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Subcategoría">
            <Select
              value={value.subcategoryId}
              onChange={(event) => onChange({ subcategoryId: event.target.value })}
              disabled={!value.categoryId}
            >
              <option value="">Sin subcategoría</option>
              {scopedSubcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>
                  {subcategory.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </section>

      {/* Detalles */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Detalles</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Ubicación" helperText="Ej: Estantería A3, Almacén B">
            <Input value={value.location} onChange={(event) => onChange({ location: event.target.value })} />
          </Field>
          <Field label="Descripción" className="md:col-span-2">
            <textarea
              value={value.description}
              onChange={(event) => onChange({ description: event.target.value })}
              rows={3}
              className="min-h-20 w-full rounded-control border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:shadow-focus lg:text-sm"
            />
          </Field>
        </div>
      </section>

      {/* Pricing */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-muted-foreground" />
          <div>
            <h3 className="text-sm font-semibold">Pricing y stock</h3>
            <p className="text-xs text-muted-foreground">
              Los overrides anulan la configuración global y por categoría.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Field
            label="Precio base venta"
            helperText="Precio manual; si se deja vacío se calcula con coste + margen"
          >
            <Input
              inputMode="decimal"
              value={value.salePriceBase}
              onChange={(event) => onChange({ salePriceBase: event.target.value })}
            />
          </Field>
          <Field label="Margen % override" helperText="Anula el margen configurado en la categoría">
            <Input
              inputMode="decimal"
              value={value.marginOverridePercent}
              onChange={(event) => onChange({ marginOverridePercent: event.target.value })}
            />
          </Field>
          <Field label="IVA % override" helperText="Anula el IVA de la categoría (defecto 21%)">
            <Input
              inputMode="decimal"
              value={value.taxOverridePercent}
              onChange={(event) => onChange({ taxOverridePercent: event.target.value })}
            />
          </Field>
          <Field label="Descuento % override">
            <Input
              inputMode="decimal"
              value={value.discountOverridePercent}
              onChange={(event) => onChange({ discountOverridePercent: event.target.value })}
            />
          </Field>
          <Field label="Descuento € fijo">
            <Input
              inputMode="decimal"
              value={value.discountOverrideAmount}
              onChange={(event) => onChange({ discountOverrideAmount: event.target.value })}
            />
          </Field>
          <Field label="Stock mínimo override" helperText="Anula el mínimo global/categoría">
            <Input
              inputMode="decimal"
              value={value.minStockOverride}
              onChange={(event) => onChange({ minStockOverride: event.target.value })}
            />
          </Field>
        </div>

        {previewSalePrice !== null ? (
          <p className="text-xs font-medium text-emerald-700">
            Preview PVP ≈ {formatCurrency(previewSalePrice)} (sin IVA aplicado)
          </p>
        ) : null}
      </section>
    </div>
  )
}

function Field({
  label,
  helperText,
  className,
  children,
}: {
  label: string
  helperText?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <label className="text-[13px] font-medium">{label}</label>
      {children}
      {helperText ? <p className="text-xs text-muted-foreground">{helperText}</p> : null}
    </div>
  )
}
