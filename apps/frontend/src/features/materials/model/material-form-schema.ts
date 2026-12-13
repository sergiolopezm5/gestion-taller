import { z } from 'zod'
import { MATERIAL_LIMITS as L } from '@/features/materials/model/limits'
import type { Material } from '@/features/materials/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import { intString } from '@/shared/forms/number-fields'
import '@/shared/forms/zod-es'

const optionalText = (max: number) => z.string().max(max)

/**
 * Esquema único del alta y la edición de material (y neumático): mismas reglas que
 * `CreateMaterialDto` / `UpdateMaterialDto`. Los números se guardan como texto y se convierten al
 * enviar. Las medidas de neumático y el stock inicial viven siempre en el esquema; el formulario
 * solo pinta las que aplican a su modo y las demás se quedan con su valor por defecto (vacío / 0).
 */
export const materialFormSchema = z.object({
  name: z.string().trim().min(1, 'Obligatorio').max(L.name),
  brand: z.string().trim().min(1, 'Obligatorio').max(L.brand),
  unit: z.string().trim().min(1, 'Indica la unidad').max(L.unit),
  ean: optionalText(L.ean),
  manufacturerRef: optionalText(L.manufacturerRef),
  categoryId: z.string(),
  subcategoryId: z.string(),
  location: optionalText(L.location),
  description: optionalText(L.description),
  salePriceBase: decimalString({ min: 0 }),
  marginOverridePercent: decimalString({ min: 0 }),
  taxOverridePercent: decimalString({ min: 0, max: 100 }),
  discountOverridePercent: decimalString({ min: 0, max: 100 }),
  discountOverrideAmount: decimalString({ min: 0 }),
  minStockOverride: decimalString({ min: 0 }),
  tireWidth: intString({ min: 1 }),
  tireProfile: intString({ min: 1 }),
  tireRim: intString({ min: 1 }),
  tireLoadIndex: intString({ min: 1 }),
  tireSpeedIndex: optionalText(L.tireSpeedIndex),
  tireSeason: z.enum(['', 'SUMMER', 'WINTER', 'ALL_SEASON']),
  initialStock: decimalString({ min: 0 }),
})

export type MaterialFormValues = z.infer<typeof materialFormSchema>

const input = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value))

export function materialFormDefaults(material?: Material, initialName?: string): MaterialFormValues {
  return {
    name: material?.name ?? initialName ?? '',
    brand: material?.brand ?? '',
    unit: material ? (material.unit ?? '') : 'ud',
    ean: material?.ean ?? '',
    manufacturerRef: material?.manufacturerRef ?? '',
    categoryId: material?.categoryId ?? '',
    subcategoryId: material?.subcategoryId ?? '',
    location: material?.location ?? '',
    description: material?.description ?? '',
    salePriceBase: input(material?.salePriceBase),
    marginOverridePercent: input(material?.marginOverridePercent),
    taxOverridePercent: input(material?.taxOverridePercent),
    discountOverridePercent: input(material?.discountOverridePercent),
    discountOverrideAmount: input(material?.discountOverrideAmount),
    minStockOverride: input(material?.minStockOverride),
    tireWidth: input(material?.tireWidth),
    tireProfile: input(material?.tireProfile),
    tireRim: input(material?.tireRim),
    tireLoadIndex: input(material?.tireLoadIndex),
    tireSpeedIndex: material?.tireSpeedIndex ?? '',
    tireSeason: material?.tireSeason ?? '',
    initialStock: '0',
  }
}
