import { httpRequest } from '@/shared/api/http-client'
import type { SupplierReturn } from '@/features/supplierReturns/model/types'

export function getSupplierReturnsRequest() {
  return httpRequest<SupplierReturn[]>('/supplier-returns')
}

export function getSupplierReturnRequest(id: string) {
  return httpRequest<SupplierReturn>(`/supplier-returns/${id}`)
}

export function createSupplierReturnRequest(payload: Record<string, unknown>) {
  return httpRequest<SupplierReturn>('/supplier-returns', {
    method: 'POST',
    body: payload,
  })
}

export function updateSupplierReturnRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<SupplierReturn>(`/supplier-returns/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function confirmSupplierReturnRequest(id: string) {
  return httpRequest<SupplierReturn>(`/supplier-returns/${id}/confirm`, {
    method: 'POST',
  })
}

export function deleteSupplierReturnRequest(id: string) {
  return httpRequest<{ id: string; deleted: boolean }>(`/supplier-returns/${id}`, {
    method: 'DELETE',
  })
}
