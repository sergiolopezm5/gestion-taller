export type DecimalLike = string | number

export type ServiceTemplate = {
  id: string
  tenantId: string
  name: string
  description: string | null
  isArchived: boolean
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  labors?: ServiceTemplateLabor[]
  parts?: ServiceTemplatePart[]
}

export type ServiceTemplateLabor = {
  id: string
  tenantId: string
  templateId: string
  name: string
  description: string | null
  estimatedMinutes: number | null
  billedMinutes: number | null
  rateSnapshot: DecimalLike | null
  discountPercent: DecimalLike | null
  discountAmount: DecimalLike | null
  createdAt: string
  updatedAt: string
}

export type ServiceTemplatePart = {
  id: string
  tenantId: string
  templateId: string
  isPlaceholder: boolean
  inventoryItemId: string | null
  placeholderLabel: string | null
  placeholderCategory: string | null
  placeholderRequired: boolean
  nameSnapshot: string
  referenceSnapshot: string | null
  quantity: DecimalLike
  unit: string | null
  unitPriceSnapshot: DecimalLike | null
  discountAmount: DecimalLike | null
  createdAt: string
  updatedAt: string
  inventoryItem?: {
    id: string
    onHand?: DecimalLike | null
    reserved?: DecimalLike | null
    material?: {
      id: string
      sku: string
      name: string
      brand?: string
      unit?: string
    }
  } | null
}

export type CreateServiceTemplateDto = {
  name: string
  description?: string | null
}

export type UpdateServiceTemplateDto = Partial<{
  name: string
  description: string | null
}>

export type CreateServiceTemplateLaborDto = {
  name: string
  description?: string | null
  estimatedMinutes?: number | null
  billedMinutes?: number | null
  rateSnapshot?: DecimalLike | null
  discountPercent?: DecimalLike | null
  discountAmount?: DecimalLike | null
}

export type UpdateServiceTemplateLaborDto = Partial<CreateServiceTemplateLaborDto>

export type CreateServiceTemplatePartDto = {
  isPlaceholder: boolean
  inventoryItemId?: string | null
  placeholderLabel?: string | null
  placeholderCategory?: string | null
  placeholderRequired?: boolean
  nameSnapshot: string
  referenceSnapshot?: string | null
  quantity: DecimalLike
  unit?: string | null
  unitPriceSnapshot?: DecimalLike | null
  discountAmount?: DecimalLike | null
}

export type UpdateServiceTemplatePartDto = Partial<CreateServiceTemplatePartDto>

export type ApplyServiceTemplateDto = {
  templateId: string
}

export type SaveServiceAsTemplateDto = {
  name?: string
  description?: string | null
}
