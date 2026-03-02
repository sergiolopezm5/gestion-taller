import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateInspectionTemplateDto,
  CreateInspectionTemplateItemDto,
  CreateInspectionTemplateSectionDto,
  InspectionTemplate,
  InspectionTemplateItem,
  InspectionTemplateSection,
  ReorderEntityDto,
  UpdateInspectionTemplateDto,
  UpdateInspectionTemplateItemDto,
  UpdateInspectionTemplateSectionDto,
} from '@/features/inspectionTemplates/model/types'

export function getInspectionTemplatesRequest(params?: { archived?: 'true' | 'false' | 'all' }) {
  const query = new URLSearchParams()
  if (params?.archived) query.set('archived', params.archived)
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return httpRequest<InspectionTemplate[]>(`/inspection-templates${suffix}`)
}

export function getInspectionTemplateByIdRequest(id: string) {
  return httpRequest<InspectionTemplate>(`/inspection-templates/${id}`)
}

export function createInspectionTemplateRequest(payload: CreateInspectionTemplateDto) {
  return httpRequest<InspectionTemplate>('/inspection-templates', {
    method: 'POST',
    body: payload,
  })
}

export function updateInspectionTemplateRequest(
  id: string,
  payload: UpdateInspectionTemplateDto,
) {
  return httpRequest<InspectionTemplate>(`/inspection-templates/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function archiveInspectionTemplateRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/inspection-templates/${id}/archive`, {
    method: 'POST',
  })
}

export function unarchiveInspectionTemplateRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/inspection-templates/${id}/unarchive`, {
    method: 'POST',
  })
}

export function deleteInspectionTemplateRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/inspection-templates/${id}`, {
    method: 'DELETE',
  })
}

export function createInspectionTemplateSectionRequest(
  templateId: string,
  payload: CreateInspectionTemplateSectionDto,
) {
  return httpRequest<InspectionTemplateSection>(`/inspection-templates/${templateId}/sections`, {
    method: 'POST',
    body: payload,
  })
}

export function updateInspectionTemplateSectionRequest(
  templateId: string,
  sectionId: string,
  payload: UpdateInspectionTemplateSectionDto,
) {
  return httpRequest<InspectionTemplateSection>(
    `/inspection-templates/${templateId}/sections/${sectionId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function deleteInspectionTemplateSectionRequest(templateId: string, sectionId: string) {
  return httpRequest<{ success: boolean }>(
    `/inspection-templates/${templateId}/sections/${sectionId}`,
    {
      method: 'DELETE',
    },
  )
}

export function reorderInspectionTemplateSectionsRequest(
  templateId: string,
  items: ReorderEntityDto[],
) {
  return httpRequest<{ success: boolean }>(`/inspection-templates/${templateId}/sections/reorder`, {
    method: 'POST',
    body: { items },
  })
}

export function createInspectionTemplateItemRequest(
  sectionId: string,
  payload: CreateInspectionTemplateItemDto,
) {
  return httpRequest<InspectionTemplateItem>(`/inspection-template-sections/${sectionId}/items`, {
    method: 'POST',
    body: payload,
  })
}

export function updateInspectionTemplateItemRequest(
  itemId: string,
  payload: UpdateInspectionTemplateItemDto,
) {
  return httpRequest<InspectionTemplateItem>(`/inspection-template-items/${itemId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteInspectionTemplateItemRequest(itemId: string) {
  return httpRequest<{ success: boolean }>(`/inspection-template-items/${itemId}`, {
    method: 'DELETE',
  })
}

export function reorderInspectionTemplateItemsRequest(
  sectionId: string,
  items: ReorderEntityDto[],
) {
  return httpRequest<{ success: boolean }>(`/inspection-template-sections/${sectionId}/items/reorder`, {
    method: 'POST',
    body: { items },
  })
}
