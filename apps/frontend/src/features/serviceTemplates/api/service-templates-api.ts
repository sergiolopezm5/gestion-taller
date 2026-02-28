import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateServiceTemplateDto,
  CreateServiceTemplateLaborDto,
  CreateServiceTemplatePartDto,
  ServiceTemplate,
  ServiceTemplateLabor,
  ServiceTemplatePart,
  UpdateServiceTemplateDto,
  UpdateServiceTemplateLaborDto,
  UpdateServiceTemplatePartDto,
} from '@/features/serviceTemplates/model/types'

export function getServiceTemplatesRequest(params?: { archived?: 'true' | 'false' | 'all' }) {
  const query = new URLSearchParams()
  if (params?.archived) query.set('archived', params.archived)
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return httpRequest<ServiceTemplate[]>(`/service-templates${suffix}`).then((templates) =>
    Promise.all(templates.map((template) => getServiceTemplateByIdRequest(template.id))),
  )
}

export function getServiceTemplateByIdRequest(id: string) {
  return httpRequest<ServiceTemplate>(`/service-templates/${id}`)
}

export function createServiceTemplateRequest(payload: CreateServiceTemplateDto) {
  return httpRequest<ServiceTemplate>('/service-templates', {
    method: 'POST',
    body: payload,
  })
}

export function updateServiceTemplateRequest(id: string, payload: UpdateServiceTemplateDto) {
  return httpRequest<ServiceTemplate>(`/service-templates/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function duplicateServiceTemplateRequest(id: string) {
  return httpRequest<ServiceTemplate>(`/service-templates/${id}/duplicate`, {
    method: 'POST',
  })
}

export function archiveServiceTemplateRequest(id: string) {
  return httpRequest<ServiceTemplate>(`/service-templates/${id}/archive`, {
    method: 'POST',
  })
}

export function unarchiveServiceTemplateRequest(id: string) {
  return httpRequest<ServiceTemplate>(`/service-templates/${id}/unarchive`, {
    method: 'POST',
  })
}

export function deleteServiceTemplateRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/service-templates/${id}`, {
    method: 'DELETE',
  })
}

export function createServiceTemplateLaborRequest(
  templateId: string,
  payload: CreateServiceTemplateLaborDto,
) {
  return httpRequest<ServiceTemplateLabor>(`/service-templates/${templateId}/labors`, {
    method: 'POST',
    body: payload,
  })
}

export function updateServiceTemplateLaborRequest(
  templateId: string,
  laborId: string,
  payload: UpdateServiceTemplateLaborDto,
) {
  return httpRequest<ServiceTemplateLabor>(
    `/service-templates/${templateId}/labors/${laborId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function deleteServiceTemplateLaborRequest(templateId: string, laborId: string) {
  return httpRequest<{ success: boolean }>(
    `/service-templates/${templateId}/labors/${laborId}`,
    {
      method: 'DELETE',
    },
  )
}

export function createServiceTemplatePartRequest(
  templateId: string,
  payload: CreateServiceTemplatePartDto,
) {
  return httpRequest<ServiceTemplatePart>(`/service-templates/${templateId}/parts`, {
    method: 'POST',
    body: payload,
  })
}

export function updateServiceTemplatePartRequest(
  templateId: string,
  partId: string,
  payload: UpdateServiceTemplatePartDto,
) {
  return httpRequest<ServiceTemplatePart>(`/service-templates/${templateId}/parts/${partId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteServiceTemplatePartRequest(templateId: string, partId: string) {
  return httpRequest<{ success: boolean }>(`/service-templates/${templateId}/parts/${partId}`, {
    method: 'DELETE',
  })
}
