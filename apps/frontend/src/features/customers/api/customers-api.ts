import { httpRequest } from '@/shared/api/http-client'
import type { CreateCustomerDto, Customer, UpdateCustomerDto } from '@/features/customers/model/types'

export function getCustomersRequest(params?: { search?: string; active?: string }) {
  const query = new URLSearchParams()
  if (params?.search) query.set('search', params.search)
  if (params?.active) query.set('active', params.active)
  const qs = query.toString()
  return httpRequest<Customer[]>(`/customers${qs ? `?${qs}` : ''}`)
}

export function getCustomerRequest(id: string) {
  return httpRequest<Customer>(`/customers/${id}`)
}

export function createCustomerRequest(payload: CreateCustomerDto) {
  return httpRequest<Customer>('/customers', {
    method: 'POST',
    body: payload,
  })
}

export function updateCustomerRequest(id: string, payload: UpdateCustomerDto) {
  return httpRequest<Customer>(`/customers/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteCustomerRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/customers/${id}`, {
    method: 'DELETE',
  })
}
