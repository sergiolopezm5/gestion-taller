import type { InventorySubcategory } from '@/features/inventory/model/types'
import {
  emptyToNumberOrUndefined,
  emptyToUndefined,
  sortSubcategories,
  valueToInput,
} from '@/features/inventory/lib/ui'
import type { CreateMaterialDto, Material } from '@/features/materials/model/types'

export const UNIT_OPTIONS = [
  { value: 'ud', label: 'Unidad (ud)' },
  { value: 'par', label: 'Par' },
  { value: 'juego', label: 'Juego' },
  { value: 'caja', label: 'Caja' },
  { value: 'rollo', label: 'Rollo' },
  { value: 'kg', label: 'Kilogramo (kg)' },
  { value: 'g', label: 'Gramo (g)' },
  { value: 'L', label: 'Litro (L)' },
  { value: 'mL', label: 'Mililitro (mL)' },
  { value: 'm', label: 'Metro (m)' },
  { value: 'cm', label: 'Centímetro (cm)' },
  { value: 'mm', label: 'Milímetro (mm)' },
]

export type MaterialFormMode = 'STANDARD' | 'TIRE'

export type BaseMaterialFormState = {
  ean: string
  manufacturerRef: string
  name: string
  brand: string
  unit: string
  categoryId: string
  subcategoryId: string
  location: string
  description: string
  salePriceBase: string
  marginOverridePercent: string
  taxOverridePercent: string
  discountOverridePercent: string
  discountOverrideAmount: string
  minStockOverride: string
}

export type StandardMaterialFormState = BaseMaterialFormState & {
  type: 'STANDARD'
}

export type TireMaterialFormState = BaseMaterialFormState & {
  type: 'TIRE'
  tireWidth: string
  tireProfile: string
  tireRim: string
  tireLoadIndex: string
  tireSpeedIndex: string
  tireSeason: '' | 'SUMMER' | 'WINTER' | 'ALL_SEASON'
}

export type MaterialFormState = StandardMaterialFormState | TireMaterialFormState

export function createEmptyMaterialFormState(mode: MaterialFormMode): MaterialFormState {
  const base: BaseMaterialFormState = {
    ean: '',
    manufacturerRef: '',
    name: '',
    brand: '',
    unit: 'ud',
    categoryId: '',
    subcategoryId: '',
    location: '',
    description: '',
    salePriceBase: '',
    marginOverridePercent: '',
    taxOverridePercent: '',
    discountOverridePercent: '',
    discountOverrideAmount: '',
    minStockOverride: '',
  }

  if (mode === 'TIRE') {
    return {
      ...base,
      type: 'TIRE',
      tireWidth: '',
      tireProfile: '',
      tireRim: '',
      tireLoadIndex: '',
      tireSpeedIndex: '',
      tireSeason: '',
    }
  }

  return {
    ...base,
    type: 'STANDARD',
  }
}

export function materialToFormState(material: Material): MaterialFormState {
  const base: BaseMaterialFormState = {
    ean: material.ean ?? '',
    manufacturerRef: material.manufacturerRef ?? '',
    name: material.name ?? '',
    brand: material.brand ?? '',
    unit: material.unit ?? '',
    categoryId: material.categoryId ?? '',
    subcategoryId: material.subcategoryId ?? '',
    location: material.location ?? '',
    description: material.description ?? '',
    salePriceBase: valueToInput(material.salePriceBase),
    marginOverridePercent: valueToInput(material.marginOverridePercent),
    taxOverridePercent: valueToInput(material.taxOverridePercent),
    discountOverridePercent: valueToInput(material.discountOverridePercent),
    discountOverrideAmount: valueToInput(material.discountOverrideAmount),
    minStockOverride: valueToInput(material.minStockOverride),
  }

  if (material.type === 'TIRE') {
    return {
      ...base,
      type: 'TIRE',
      tireWidth: valueToInput(material.tireWidth),
      tireProfile: valueToInput(material.tireProfile),
      tireRim: valueToInput(material.tireRim),
      tireLoadIndex: valueToInput(material.tireLoadIndex),
      tireSpeedIndex: material.tireSpeedIndex ?? '',
      tireSeason: material.tireSeason ?? '',
    }
  }

  return {
    ...base,
    type: 'STANDARD',
  }
}

export function materialFormStateToPayload(state: MaterialFormState): CreateMaterialDto {
  const base = {
    ean: state.ean.trim() || undefined,
    manufacturerRef: state.manufacturerRef.trim() || undefined,
    name: state.name.trim(),
    brand: state.brand.trim(),
    unit: state.unit.trim(),
    categoryId: state.categoryId || null,
    subcategoryId: state.subcategoryId || null,
    location: state.location.trim() || undefined,
    description: state.description.trim() || undefined,
    type: state.type,
    salePriceBase: emptyToUndefined(state.salePriceBase),
    marginOverridePercent: emptyToUndefined(state.marginOverridePercent),
    taxOverridePercent: emptyToUndefined(state.taxOverridePercent),
    discountOverridePercent: emptyToUndefined(state.discountOverridePercent),
    discountOverrideAmount: emptyToUndefined(state.discountOverrideAmount),
    minStockOverride: emptyToUndefined(state.minStockOverride),
  }

  if (state.type === 'TIRE') {
    return {
      ...base,
      tireWidth: emptyToNumberOrUndefined(state.tireWidth),
      tireProfile: emptyToNumberOrUndefined(state.tireProfile),
      tireRim: emptyToNumberOrUndefined(state.tireRim),
      tireLoadIndex: emptyToNumberOrUndefined(state.tireLoadIndex),
      tireSpeedIndex: state.tireSpeedIndex.trim() || undefined,
      tireSeason: state.tireSeason || undefined,
    }
  }

  return base
}

export function getScopedSubcategories(
  subcategories: InventorySubcategory[],
  categoryId: string,
) {
  return categoryId ? sortSubcategories(subcategories, categoryId) : []
}

export function getSkuPreviewRequestPayload(state: MaterialFormState) {
  const base = {
    type: state.type,
    brand: state.brand.trim() || undefined,
    categoryId: state.categoryId || null,
    subcategoryId: state.subcategoryId || null,
  }
  if (state.type === 'TIRE') {
    const tire = state as TireMaterialFormState
    return {
      ...base,
      tireWidth: emptyToNumberOrUndefined(tire.tireWidth),
      tireProfile: emptyToNumberOrUndefined(tire.tireProfile),
      tireRim: emptyToNumberOrUndefined(tire.tireRim),
    }
  }
  return base
}

export function getSkuPreviewPlaceholder(mode: MaterialFormMode) {
  return mode === 'TIRE' ? 'NEU-GEN-0001' : 'MAT-GEN-0001'
}
