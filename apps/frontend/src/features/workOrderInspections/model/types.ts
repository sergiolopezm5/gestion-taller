import type {
  InspectionRating,
  WorkOrderInspectionStatus,
} from '@/features/inspectionTemplates/model/types'

export type WorkOrderInspectionItem = {
  id: string
  tenantId: string
  inspectionSectionId: string
  titleSnapshot: string
  descriptionSnapshot: string | null
  position: number
  rating: InspectionRating | null
  note: string | null
  internalNote: string | null
  completedAt: string | null
  completedById: string | null
  completedBy: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

export type WorkOrderInspectionSection = {
  id: string
  tenantId: string
  inspectionId: string
  titleSnapshot: string
  descriptionSnapshot: string | null
  position: number
  createdAt: string
  updatedAt: string
  items: WorkOrderInspectionItem[]
}

export type WorkOrderInspectionSummary = {
  counts: Record<InspectionRating, number>
  missingCount: number
  isAllRated: boolean
  totalItems: number
}

export type WorkOrderInspection = {
  id: string
  tenantId: string
  workOrderId: string
  templateId: string | null
  nameSnapshot: string
  descriptionSnapshot: string | null
  status: WorkOrderInspectionStatus
  completedAt: string | null
  completedById: string | null
  note: string | null
  internalNote: string | null
  createdAt: string
  updatedAt: string
  completedBy: { id: string; name: string } | null
  linkedServices: Array<{ id: string; name: string }>
  sections: WorkOrderInspectionSection[]
} & WorkOrderInspectionSummary

export type UpdateWorkOrderInspectionDto = Partial<{
  note: string | null
  internalNote: string | null
}>

export type UpdateWorkOrderInspectionItemDto = Partial<{
  rating: InspectionRating | null
  note: string | null
  internalNote: string | null
}>
