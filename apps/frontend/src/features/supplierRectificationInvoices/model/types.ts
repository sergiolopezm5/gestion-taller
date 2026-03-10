export type SupplierRectificationType = 'TOTAL' | 'PARTIAL'

export type SupplierRectificationInvoiceLine = {
  id: string
  tenantId: string
  supplierRectificationInvoiceId: string
  supplierInvoiceLineId?: string | null
  supplierReturnLineId?: string | null
  materialId?: string | null
  quantity: string | number
  unitCost?: string | number | null
  supplierDiscountPercent?: string | number | null
  supplierTaxPercent?: string | number | null
  totalNet?: string | number | null
  nameSnapshot: string
  createdAt: string
}

export type SupplierRectificationInvoice = {
  id: string
  tenantId: string
  supplierId: string
  supplierInvoiceId: string
  supplierReturnId?: string | null
  internalNumber: string
  supplierRectificationNumber?: string | null
  type: SupplierRectificationType
  invoiceDate: string
  totalNet?: string | number | null
  totalTax?: string | number | null
  totalGross?: string | number | null
  notes?: string | null
  createdAt: string
  updatedAt: string
  supplier?: {
    id: string
    name: string
  }
  supplierInvoice?: {
    id: string
    internalNumber: string
    invoiceNumber?: string | null
  }
  supplierReturn?: {
    id: string
    internalNumber: string
  } | null
  lines: SupplierRectificationInvoiceLine[]
}
