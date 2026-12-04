import type { Plan, PlanCreateInput, PlanEditInput } from '@/features/plans/model/types'
import { httpRequest } from '@/shared/api/http-client'

const path = (id: string) => `/plans/${encodeURIComponent(id)}`

export function listPlans() {
  return httpRequest<Plan[]>('/plans')
}

export function createPlan(input: PlanCreateInput) {
  return httpRequest<Plan>('/plans', { method: 'POST', body: input })
}

export function updatePlan(input: { id: string; data: PlanEditInput }) {
  return httpRequest<Plan>(path(input.id), { method: 'PATCH', body: input.data })
}

export function deactivatePlan(id: string) {
  return httpRequest<unknown>(`${path(id)}/deactivate`, { method: 'POST' })
}

export function reactivatePlan(id: string) {
  return httpRequest<unknown>(`${path(id)}/reactivate`, { method: 'POST' })
}
