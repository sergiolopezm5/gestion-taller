import { httpRequest } from '@/shared/api/http-client'
import type { SupplierRectificationInvoice } from '@/features/supplierRectificationInvoices/model/types'

export function getSupplierRectificationInvoicesRequest() {
  return httpRequest<SupplierRectificationInvoice[]>('/supplier-rectification-invoices')
}

export function createSupplierRectificationInvoiceRequest(payload: Record<string, unknown>) {
  return httpRequest<SupplierRectificationInvoice>('/supplier-rectification-invoices', {
    method: 'POST',
    body: payload,
  })
}

export function updateSupplierRectificationInvoiceRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<SupplierRectificationInvoice>(`/supplier-rectification-invoices/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteSupplierRectificationInvoiceRequest(id: string) {
  return httpRequest<{ id: string; deleted: boolean }>(
    `/supplier-rectification-invoices/${id}`,
    {
      method: 'DELETE',
    },
  )
}
