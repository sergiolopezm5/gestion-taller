/** Documentos de compra que un superadministrador puede borrar a la fuerza. */
export type ForceDeletableDocumentType =
  | 'purchase-requests'
  | 'purchase-orders'
  | 'goods-receipts'
  | 'supplier-invoices'
  | 'supplier-returns'
  | 'supplier-rectification-invoices'

export type LinkedDocument = {
  type: ForceDeletableDocumentType
  id: string
  internalNumber: string
  status: string | null
}

export type WorkOrderDeletionImpact = {
  id: string
  internalNumber: string
  invoiced: boolean
  invoiceNumber: string | null
  documents: LinkedDocument[]
  consumedParts: number
  timeEntries: number
}

export type MaintenanceSummary = {
  appointments: number
  workOrders: number
  invoicedWorkOrders: number
  documents: {
    purchaseRequests: number
    purchaseOrders: number
    goodsReceipts: number
    supplierInvoices: number
    supplierReturns: number
    supplierRectificationInvoices: number
  }
  kept: { customers: number; vehicles: number }
}

export type PurgeDataPayload = {
  appointments: boolean
  workOrders: boolean
  documents: boolean
  revertStock: boolean
  resetNumbering: boolean
  confirmation: string
}

export type PurgeDataResult = {
  appointments: number
  workOrders: number
  documents: number
  stockMovementsReverted: number
}

/** Palabra que hay que escribir para confirmar los borrados irreversibles. */
export const DANGER_CONFIRMATION_WORD = 'BORRAR'

export const DOCUMENT_TYPE_LABELS: Record<ForceDeletableDocumentType, string> = {
  'purchase-requests': 'Solicitud de compra',
  'purchase-orders': 'Pedido',
  'goods-receipts': 'Albarán',
  'supplier-invoices': 'Factura de proveedor',
  'supplier-returns': 'Devolución',
  'supplier-rectification-invoices': 'Factura rectificativa',
}

/** Estados de solicitudes, pedidos y devoluciones, para listarlos juntos. */
export const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Borrador',
  REQUESTED: 'Solicitado',
  PARTIALLY_ORDERED: 'Pedido en parte',
  ORDERED: 'Pedido',
  CONFIRMED: 'Confirmado',
  PARTIALLY_RECEIVED: 'Recibido en parte',
  RECEIVED: 'Recibido',
  CANCELLED: 'Cancelado',
}

/** Qué pasa con lo relacionado al forzar el borrado de cada tipo de documento. */
export const FORCE_DELETE_CONSEQUENCES: Record<ForceDeletableDocumentType, string> = {
  'purchase-requests':
    'Los pedidos, albaranes y facturas que salieron de ella se conservan, pero dejan de estar vinculados a la solicitud.',
  'purchase-orders':
    'Los albaranes y facturas se conservan sin vínculo al pedido, y lo pedido en las solicitudes vuelve a quedar pendiente.',
  'goods-receipts':
    'Se retira del stock lo que entró con este albarán y el pedido vuelve a quedar pendiente de recibir. Las facturas y devoluciones se conservan sin vínculo.',
  'supplier-invoices':
    'Si la factura dio entrada a material, se retira del stock. Sus facturas rectificativas también se borran. Las devoluciones se conservan sin vínculo.',
  'supplier-returns':
    'Si la devolución sacó material del stock, vuelve a entrar. Las rectificativas se conservan sin vínculo.',
  'supplier-rectification-invoices': 'Se borra solo esta factura rectificativa.',
}
