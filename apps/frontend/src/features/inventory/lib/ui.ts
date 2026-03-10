import type {
  InventoryCategory,
  InventoryItem,
  InventoryScopeSettings,
  InventorySubcategory,
  SupplierProduct,
  TenantInventorySettings,
} from '@/features/inventory/model/types'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import type { PurchaseOrderStatus } from '@/features/purchaseOrders/model/types'

export type PurchaseOrderFormState = {
  supplierId: string
  supplierOrderNumber: string
  status: PurchaseOrderStatus
  notes: string
  orderedAt: string
  lines: Array<{
    materialId: string
    estimatedReferenceSnapshot: string
    quantity: string
    unitCost: string
    supplierDiscountPercent: string
    supplierTaxPercent: string
    supplierReferenceSnapshot: string
    nameSnapshot: string
  }>
}

export type GoodsReceiptFormState = {
  supplierId: string
  purchaseOrderId: string
  supplierDeliveryNoteNumber: string
  receivedAt: string
  lines: Array<{
    materialId: string
    purchaseOrderLineId: string
    purchaseRequestLineId: string
    oemReferenceSnapshot: string
    quantity: string
    unitCost: string
    supplierDiscountPercent: string
    supplierTaxPercent: string
    supplierReferenceSnapshot: string
    nameSnapshot: string
    isUnexpected: boolean
  }>
}

export type SupplierInvoiceFormState = {
  supplierId: string
  invoiceNumber: string
  invoiceDate: string
}

export function normalizeInventorySettingsForm(
  value: TenantInventorySettings | null | undefined,
) {
  return {
    defaultTaxPercent: valueToInput(value?.defaultTaxPercent),
    defaultMarginPercent: valueToInput(value?.defaultMarginPercent),
    defaultDiscountPercent: valueToInput(value?.defaultDiscountPercent),
    defaultMinStock: valueToInput(value?.defaultMinStock),
  }
}

export function normalizeInventoryScopeSettingsForm(
  value: InventoryScopeSettings | null | undefined,
) {
  return {
    taxPercent: valueToInput(value?.taxPercent),
    marginPercent: valueToInput(value?.marginPercent),
    discountPercent: valueToInput(value?.discountPercent),
    minStock: valueToInput(value?.minStock),
  }
}

export function sortSubcategories(
  subcategories: InventorySubcategory[],
  categoryId: string,
) {
  return subcategories
    .filter((item) => item.categoryId === categoryId)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}

export function getInventoryRowSearchText(item: InventoryItem) {
  return [
    item.material.sku ?? '',
    item.material.ean ?? '',
    item.material.manufacturerRef ?? '',
    item.material.name ?? '',
    item.material.brand ?? '',
  ]
    .join(' ')
    .toLowerCase()
}

export function isLowStockItem(item: InventoryItem) {
  const min = item.effectiveMinStock ?? null
  const onHand = item.onHand ?? item.quantity
  return min !== null && min !== undefined && onHand <= min
}

export function createEmptySupplierProductForm(materialId: string) {
  return {
    supplierId: '',
    materialId,
    supplierReference: '',
    lastCost: '',
    lastDiscountPercent: '',
    preferred: false,
  }
}

export function supplierProductToFormState(item: SupplierProduct) {
  return {
    supplierId: item.supplierId,
    materialId: item.materialId,
    supplierReference: item.supplierReference ?? '',
    lastCost: valueToInput(item.lastCost),
    lastDiscountPercent: valueToInput(item.lastDiscountPercent),
    preferred: item.preferred,
  }
}

export function createEmptyPurchaseOrderForm(): PurchaseOrderFormState {
  return {
    supplierId: '',
    supplierOrderNumber: '',
    status: 'DRAFT' as const,
    notes: '',
    orderedAt: new Date().toISOString().slice(0, 10),
    lines: [
      {
        materialId: '',
        estimatedReferenceSnapshot: '',
        quantity: '1',
        unitCost: '',
        supplierDiscountPercent: '',
        supplierTaxPercent: '',
        supplierReferenceSnapshot: '',
        nameSnapshot: '',
      },
    ],
  }
}

export function purchaseOrderToFormState(order: PurchaseOrder): PurchaseOrderFormState {
  return {
    supplierId: order.supplierId ?? '',
    supplierOrderNumber: order.supplierOrderNumber ?? '',
    status: order.status,
    notes: order.notes ?? '',
    orderedAt: order.orderedAt.slice(0, 10),
    lines:
      order.lines.length > 0
        ? order.lines.map((line) => ({
            materialId: line.materialId ?? '',
            estimatedReferenceSnapshot:
              line.estimatedReferenceSnapshot ?? line.oemReferenceSnapshot ?? '',
            quantity: valueToInput(line.quantity),
            unitCost: valueToInput(line.unitCost),
            supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
            supplierTaxPercent: valueToInput(line.supplierTaxPercent),
            supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
            nameSnapshot: line.nameSnapshot,
          }))
        : createEmptyPurchaseOrderForm().lines,
  }
}

export function createEmptyGoodsReceiptForm(): GoodsReceiptFormState {
  return {
    supplierId: '',
    purchaseOrderId: '',
    supplierDeliveryNoteNumber: '',
    receivedAt: new Date().toISOString().slice(0, 10),
    lines: [
      {
        materialId: '',
        purchaseOrderLineId: '',
        purchaseRequestLineId: '',
        oemReferenceSnapshot: '',
        quantity: '1',
        unitCost: '',
        supplierDiscountPercent: '',
        supplierTaxPercent: '',
        supplierReferenceSnapshot: '',
        nameSnapshot: '',
        isUnexpected: false,
      },
    ],
  }
}

export function goodsReceiptToFormState(receipt: GoodsReceipt): GoodsReceiptFormState {
  return {
    supplierId: receipt.supplierId ?? '',
    purchaseOrderId: receipt.purchaseOrderId ?? '',
    supplierDeliveryNoteNumber: receipt.supplierDeliveryNoteNumber ?? receipt.receiptNumber ?? '',
    receivedAt: receipt.receivedAt.slice(0, 10),
    lines:
      receipt.lines.length > 0
        ? receipt.lines.map((line) => ({
            materialId: line.materialId ?? '',
            purchaseOrderLineId: line.purchaseOrderLineId ?? '',
            purchaseRequestLineId: line.purchaseRequestLineId ?? '',
            oemReferenceSnapshot: line.oemReferenceSnapshot ?? '',
            quantity: valueToInput(line.quantity),
            unitCost: valueToInput(line.unitCost),
            supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
            supplierTaxPercent: valueToInput(line.supplierTaxPercent),
            supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
            nameSnapshot: line.nameSnapshot,
            isUnexpected: Boolean(line.isUnexpected),
          }))
        : createEmptyGoodsReceiptForm().lines,
  }
}

export function createEmptySupplierInvoiceForm(): SupplierInvoiceFormState {
  return {
    supplierId: '',
    invoiceNumber: '',
    invoiceDate: new Date().toISOString().slice(0, 10),
  }
}

export function supplierInvoiceToFormState(invoice: SupplierInvoice): SupplierInvoiceFormState {
  return {
    supplierId: invoice.supplierId,
    invoiceNumber: invoice.invoiceNumber ?? '',
    invoiceDate: invoice.invoiceDate.slice(0, 10),
  }
}

export function valueToInput(value: string | number | null | undefined) {
  if (value === null || value === undefined) return ''
  return String(value)
}

export function emptyToUndefined(value: string) {
  return value.trim() ? value.trim() : undefined
}

export function emptyToNull(value: string) {
  return value.trim() ? value.trim() : null
}

export function emptyToNumberOrUndefined(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function inventoryCategoryLabel(
  item: InventoryCategory,
  subcategories: InventorySubcategory[],
) {
  const count = subcategories.filter((sub) => sub.categoryId === item.id).length
  return `${item.name}${count ? ` · ${count} subcategorias` : ''}`
}
