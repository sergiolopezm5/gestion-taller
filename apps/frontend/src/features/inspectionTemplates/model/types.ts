export type InspectionRating = 'OK' | 'NEED_ATTENTION' | 'URGENT' | 'NOT_INSPECTED' | 'NA'

export type WorkOrderInspectionStatus = 'IN_PROGRESS' | 'COMPLETED'

export type InspectionTemplateItem = {
  id: string
  tenantId: string
  sectionId: string
  title: string
  description: string | null
  position: number
  createdAt: string
  updatedAt: string
}

export type InspectionTemplateSection = {
  id: string
  tenantId: string
  templateId: string
  title: string
  description: string | null
  position: number
  createdAt: string
  updatedAt: string
  items?: InspectionTemplateItem[]
}

export type InspectionTemplate = {
  id: string
  tenantId: string
  name: string
  description: string | null
  isArchived: boolean
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  sections?: InspectionTemplateSection[]
  _count?: {
    sections: number
  }
}

export type CreateInspectionTemplateDto = {
  name: string
  description?: string | null
}

export type UpdateInspectionTemplateDto = Partial<CreateInspectionTemplateDto>

export type CreateInspectionTemplateSectionDto = {
  title: string
  description?: string | null
  position?: number
}

export type UpdateInspectionTemplateSectionDto = Partial<CreateInspectionTemplateSectionDto>

export type CreateInspectionTemplateItemDto = {
  title: string
  description?: string | null
  position?: number
}

export type UpdateInspectionTemplateItemDto = Partial<CreateInspectionTemplateItemDto>

export type ReorderEntityDto = {
  id: string
  position: number
}
