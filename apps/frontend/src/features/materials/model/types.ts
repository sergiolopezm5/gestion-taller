export type Material = {
  id: string
  tenantId: string
  sku: string
  name: string
  brand: string
  unit: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type CreateMaterialDto = {
  sku: string
  name: string
  brand: string
  unit: string
}

export type UpdateMaterialDto = Partial<CreateMaterialDto>
