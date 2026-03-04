import { httpRequest } from '@/shared/api/http-client'
import type { CreateSupplierDto, Supplier } from '@/features/suppliers/model/types'

export function getSuppliersRequest(active: 'true' | 'false' | 'all' = 'true') {
  return httpRequest<Supplier[]>(`/suppliers?active=${active}`)
}

export function createSupplierRequest(payload: CreateSupplierDto) {
  return httpRequest<Supplier>('/suppliers', {
    method: 'POST',
    body: payload,
  })
}
