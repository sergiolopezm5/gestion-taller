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

export function linkSupplierInvoiceReceiptsRequest(
  id: string,
  payload: { goodsReceiptIds: string[] },
) {
  return httpRequest<SupplierInvoice>(`/supplier-invoices/${id}/link-receipts`, {
    method: 'POST',
    body: payload,
  })
}
