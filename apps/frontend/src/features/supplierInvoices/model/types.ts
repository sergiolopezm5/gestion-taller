export type SupplierInvoice = {
  id: string
  tenantId: string
  supplierId: string
  invoiceNumber: string
  invoiceDate: string
  createdAt: string
  receipts?: Array<{
    id: string
    goodsReceiptId: string
    supplierInvoiceId: string
  }>
}
