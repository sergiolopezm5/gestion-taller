export type Material = {
  id: string
  tenantId: string
  sku: string
  ean?: string | null
  manufacturerRef?: string | null
  name: string
  nameNormalized?: string | null
  brand: string
  unit: string
  categoryId?: string | null
  subcategoryId?: string | null
  location?: string | null
  description?: string | null
  type?: 'STANDARD' | 'TIRE'
  salePriceBase?: string | number | null
  marginOverridePercent?: string | number | null
  taxOverridePercent?: string | number | null
  discountOverridePercent?: string | number | null
  discountOverrideAmount?: string | number | null
  minStockOverride?: string | number | null
  tireWidth?: number | null
  tireProfile?: number | null
  tireRim?: number | null
  tireLoadIndex?: number | null
  tireSpeedIndex?: string | null
  tireSeason?: 'SUMMER' | 'WINTER' | 'ALL_SEASON' | null
  pendingNormalization?: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type CreateMaterialDto = {
  sku?: string
  ean?: string | null
  manufacturerRef?: string | null
  name: string
  brand: string
  unit: string
  categoryId?: string | null
  subcategoryId?: string | null
  location?: string | null
  description?: string | null
  type?: 'STANDARD' | 'TIRE'
  salePriceBase?: string | number | null
  marginOverridePercent?: string | number | null
  taxOverridePercent?: string | number | null
  discountOverridePercent?: string | number | null
  discountOverrideAmount?: string | number | null
  minStockOverride?: string | number | null
  tireWidth?: number | null
  tireProfile?: number | null
  tireRim?: number | null
  tireLoadIndex?: number | null
  tireSpeedIndex?: string | null
  tireSeason?: 'SUMMER' | 'WINTER' | 'ALL_SEASON' | null
}

export type UpdateMaterialDto = Partial<CreateMaterialDto>

export type PreviewMaterialSkuDto = {
  type?: 'STANDARD' | 'TIRE'
  brand?: string
  categoryId?: string | null
  subcategoryId?: string | null
  tireWidth?: number | null
  tireProfile?: number | null
  tireRim?: number | null
}

export type PreviewMaterialSkuResponse = {
  sku: string
}
