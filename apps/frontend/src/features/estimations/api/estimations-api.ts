import { httpRequest } from '@/shared/api/http-client'
import type { AiSettings, EstimateRequest, EstimateResponse, UpdateAiSettingsDto } from '@/features/estimations/model/types'

export function estimateJobsRequest(payload: EstimateRequest) {
  return httpRequest<EstimateResponse>('/estimations', { method: 'POST', body: payload })
}

export function getAiSettingsRequest() {
  return httpRequest<AiSettings>('/ai-settings')
}

export function updateAiSettingsRequest(payload: UpdateAiSettingsDto) {
  return httpRequest<AiSettings>('/ai-settings', { method: 'PATCH', body: payload })
}

export function testAiSettingsRequest() {
  return httpRequest<{ ok: boolean; message: string }>('/ai-settings/test', { method: 'POST' })
}
