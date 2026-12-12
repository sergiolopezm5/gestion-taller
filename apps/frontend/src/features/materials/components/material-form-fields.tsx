import { useMemo } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { FolderOpen, Info, Package, Tag } from 'lucide-react'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import type { InventoryCategory, InventorySubcategory } from '@/features/inventory/model/types'
import { getScopedSubcategories, UNIT_OPTIONS, type MaterialFormMode } from '@/features/materials/lib/material-form'
import { MaterialTypeFields } from '@/features/materials/components/material-type-fields'
import { MATERIAL_LIMITS as L } from '@/features/materials/model/limits'
import type { MaterialFormValues } from '@/features/materials/model/material-form-schema'
import { formatCurrency } from '@/shared/lib/format'
import { NumberFormField } from '@/shared/ui/number-form-field'

const OTHER_UNIT = '__other__'

/**
 * Campos del formulario de material y de neumático (alta y edición). Va dentro de un `<Form>` con
 * `MaterialFormValues`: cada campo lee su valor y su error del formulario.
 */
export function MaterialFormFields({
  mode,
  skuValue,
  skuHelperText,
  categories,
  subcategories,
  showInitialStock,
}: {
  mode: MaterialFormMode
  skuValue: string
  skuHelperText?: string
  categories: InventoryCategory[]
  subcategories: InventorySubcategory[]
  /** Solo en el alta: stock con el que nace el material. */
  showInitialStock?: boolean
}) {
  const { control, setValue } = useFormContext<MaterialFormValues>()
  const categoryId = useWatch({ control, name: 'categoryId' })
  const scopedSubcategories = useMemo(() => getScopedSubcategories(subcategories, categoryId), [subcategories, categoryId])

  const salePriceBase = useWatch({ control, name: 'salePriceBase' })
  const marginOverridePercent = useWatch({ control, name: 'marginOverridePercent' })
  // Vista previa del PVP en el cliente (aproximación, sin IVA).
  const previewSalePrice = (() => {
    const base = Number(salePriceBase)
    const margin = Number(marginOverridePercent)
    if (!salePriceBase || !base || Number.isNaN(base)) return null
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
          <div className="space-y-1">
            <Label htmlFor="material-sku-preview">SKU previsto</Label>
            <Input id="material-sku-preview" value={skuValue} readOnly />
            {skuHelperText ? <p className="text-xs text-muted-foreground">{skuHelperText}</p> : null}
          </div>
          <TextFormField name="ean" label="EAN" max={L.ean} />
          <TextFormField name="manufacturerRef" label="Ref. fabricante" max={L.manufacturerRef} />
          <FormField
            name="unit"
            render={({ field, fieldState }) => {
              const isKnownUnit = UNIT_OPTIONS.some((option) => option.value === field.value)
              return (
                <FormItem>
                  <FormLabel required>Unidad</FormLabel>
                  <FormControl>
                    <Select
                      name={field.name}
                      ref={field.ref}
                      value={isKnownUnit ? field.value : OTHER_UNIT}
                      onChange={(event) => field.onChange(event.target.value === OTHER_UNIT ? '' : event.target.value)}
                      onBlur={field.onBlur}
                      // En «Otra unidad» el error es del texto de debajo, no del selector.
                      aria-invalid={isKnownUnit ? undefined : false}
                    >
                      {UNIT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                      <option value={OTHER_UNIT}>Otra unidad...</option>
                    </Select>
                  </FormControl>
                  {!isKnownUnit ? (
                    <Input
                      aria-label="Otra unidad"
                      placeholder="Escribe la unidad"
                      value={field.value}
                      onChange={(event) => field.onChange(event.target.value)}
                      onBlur={field.onBlur}
                      maxLength={L.unit}
                      aria-invalid={fieldState.error ? true : undefined}
                      className="mt-1"
                    />
                  ) : null}
                  <FormDescription>Tipo de unidad de medida del producto</FormDescription>
                  <FormMessage />
                </FormItem>
              )
            }}
          />
          <TextFormField name="name" label="Nombre" required max={L.name} className="md:col-span-2" />
          <TextFormField name="brand" label="Marca" required max={L.brand} className="md:col-span-2" />

          {/* Medidas del neumático dentro de Identidad */}
          {mode === 'TIRE' ? (
            <div className="md:col-span-2">
              <MaterialTypeFields />
            </div>
          ) : null}

          {showInitialStock ? (
            <NumberFormField
              name="initialStock"
              label="Stock inicial"
              description="Si informas una cantidad distinta de 0, se aplicará un ajuste automático al crear."
              className="md:col-span-2"
            />
          ) : null}
        </div>
      </section>

      {/* Clasificación */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Clasificación</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <FormField
            name="categoryId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Categoría</FormLabel>
                <FormControl>
                  <Select
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={(event) => {
                      field.onChange(event.target.value)
                      // La subcategoría pertenece a su categoría: al cambiarla se reinicia.
                      setValue('subcategoryId', '', { shouldDirty: true })
                    }}
                    onBlur={field.onBlur}
                  >
                    <option value="">Sin categoría</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            name="subcategoryId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Subcategoría</FormLabel>
                <FormControl>
                  <Select
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    disabled={!categoryId}
                  >
                    <option value="">Sin subcategoría</option>
                    {scopedSubcategories.map((subcategory) => (
                      <option key={subcategory.id} value={subcategory.id}>
                        {subcategory.name}
                      </option>
                    ))}
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      </section>

      {/* Detalles */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Detalles</h3>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <TextFormField
            name="location"
            label="Ubicación"
            max={L.location}
            description="Ej: Estantería A3, Almacén B"
          />
          <TextFormField
            name="description"
            label="Descripción"
            multiline
            rows={3}
            max={L.description}
            className="md:col-span-2"
          />
        </div>
      </section>

      {/* Precios y stock */}
      <section className="space-y-3 rounded-surface border bg-card p-3">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-muted-foreground" />
          <div>
            <h3 className="text-sm font-semibold">Precios y stock</h3>
            <p className="text-xs text-muted-foreground">
              Los valores propios anulan la configuración global y por categoría.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <NumberFormField
            name="salePriceBase"
            label="Precio base venta"
            description="Precio manual; si se deja vacío se calcula con coste + margen"
          />
          <NumberFormField
            name="marginOverridePercent"
            label="Margen % propio"
            description="Anula el margen configurado en la categoría"
          />
          <NumberFormField
            name="taxOverridePercent"
            label="IVA % propio"
            max={100}
            description="Anula el IVA de la categoría (defecto 21%)"
          />
          <NumberFormField name="discountOverridePercent" label="Descuento % propio" max={100} />
          <NumberFormField name="discountOverrideAmount" label="Descuento € fijo" />
          <NumberFormField
            name="minStockOverride"
            label="Stock mínimo propio"
            description="Anula el mínimo global/categoría"
          />
        </div>

        {previewSalePrice !== null ? (
          <p className="text-xs font-medium text-success">
            PVP previsto ≈ {formatCurrency(previewSalePrice)} (sin IVA aplicado)
          </p>
        ) : null}
      </section>
    </div>
  )
}
