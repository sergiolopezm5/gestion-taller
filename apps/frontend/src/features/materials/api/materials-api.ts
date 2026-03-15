import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateMaterialDto,
  Material,
  PreviewMaterialSkuDto,
  PreviewMaterialSkuResponse,
  UpdateMaterialDto,
} from '@/features/materials/model/types'

export function getMaterialsRequest(active: 'true' | 'false' | 'all' = 'true') {
  return httpRequest<Material[]>(`/materials?active=${active}`)
}

export function createMaterialRequest(payload: CreateMaterialDto) {
  return httpRequest<Material>('/materials', {
    method: 'POST',
    body: payload,
  })
}

export function previewMaterialSkuRequest(payload: PreviewMaterialSkuDto) {
  return httpRequest<PreviewMaterialSkuResponse>('/materials/sku-preview', {
    method: 'POST',
    body: payload,
  })
}

export function updateMaterialRequest(id: string, payload: UpdateMaterialDto) {
  return httpRequest<Material>(`/materials/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteMaterialRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/materials/${id}`, { method: 'DELETE' })
}
