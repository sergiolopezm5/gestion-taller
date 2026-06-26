import type { PurchaseRequestStatus } from '@/features/purchaseRequests/model/types'

export const purchaseRequestStatusMeta: Record<
  PurchaseRequestStatus,
  { label: string; className: string }
> = {
  DRAFT: {
    label: 'Borrador',
    className: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  },
  REQUESTED: {
    label: 'Solicitada',
    className: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  },
  PARTIALLY_ORDERED: {
    label: 'Parcialmente pedida',
    className: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  },
  ORDERED: {
    label: 'Pedida',
    className: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  },
  PARTIALLY_RECEIVED: {
    label: 'Parcialmente recibida',
    className: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200',
  },
  RECEIVED: {
    label: 'Recibida',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
  CANCELLED: {
    label: 'Cancelada',
    className: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  },
}

export function formatPurchaseRequestStatus(status: PurchaseRequestStatus | string) {
  return purchaseRequestStatusMeta[status as PurchaseRequestStatus]?.label ?? status
}

export function purchaseRequestStatusClassName(status: PurchaseRequestStatus | string) {
  return (
    purchaseRequestStatusMeta[status as PurchaseRequestStatus]?.className ??
    'bg-muted text-muted-foreground'
  )
}
