import { httpRequest } from '@/shared/api/http-client'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'

export function getSupplierInvoicesRequest() {
  return httpRequest<SupplierInvoice[]>('/supplier-invoices')
}

export function getSupplierInvoiceRequest(id: string) {
  return httpRequest<SupplierInvoice>(`/supplier-invoices/${id}`)
}

export function createSupplierInvoiceRequest(payload: Record<string, unknown>) {
  return httpRequest<SupplierInvoice>('/supplier-invoices', {
    method: 'POST',
    body: payload,
  })
}

export function updateSupplierInvoiceRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<SupplierInvoice>(`/supplier-invoices/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function linkSupplierInvoiceReceiptsRequest(
  id: string,
  payload: { goodsReceiptIds: string[] },
) {
  return httpRequest<SupplierInvoice>(`/supplier-invoices/${id}/link-receipts`, {
    method: 'POST',
    body: payload,
  })
}

export function reconcileSupplierInvoiceRequest(id: string) {
  return httpRequest<SupplierInvoice>(`/supplier-invoices/${id}/reconcile`, {
    method: 'POST',
  })
}

export function deleteSupplierInvoiceRequest(id: string) {
  return httpRequest<{ id: string; deleted: boolean }>(`/supplier-invoices/${id}`, {
    method: 'DELETE',
  })
}
