import { WORK_ORDER_STATUS_ORDER } from '@/features/workOrders/model/status'
import type {
  WorkflowBoardResponse,
  WorkflowCard as WorkflowCardData,
  WorkflowFilters,
} from '@/features/workflow/model/types'

export function cardPlate(card: Pick<WorkflowCardData, 'vehicle' | 'vehiclePlateText'>) {
  return card.vehicle?.plate ?? card.vehiclePlateText ?? null
}

export function cardVehicle(
  card: Pick<WorkflowCardData, 'vehicle' | 'vehicleBrandText' | 'vehicleModelText'>,
) {
  const brand = card.vehicle ? card.vehicle.brand : card.vehicleBrandText
  const model = card.vehicle ? card.vehicle.model : card.vehicleModelText
  return [brand, model].filter(Boolean).join(' ') || null
}

export function cardCustomer(card: Pick<WorkflowCardData, 'customer' | 'customerContactName'>) {
  return card.customer?.name ?? card.customerContactName ?? null
}

export function cardCustomerPhone(card: Pick<WorkflowCardData, 'customer' | 'customerContactPhone'>) {
  return card.customer?.phone ?? card.customerContactPhone ?? null
}

export function flattenBoard(board: WorkflowBoardResponse) {
  const cards: WorkflowCardData[] = []
  for (const column of board.columns) cards.push(...(board.cardsByColumn[column.id] ?? []))
  return cards.sort(
    (a, b) => WORK_ORDER_STATUS_ORDER.indexOf(a.status) - WORK_ORDER_STATUS_ORDER.indexOf(b.status),
  )
}

export function countActiveFilters(filters: WorkflowFilters) {
  return (
    (filters.priority?.length ? 1 : 0) +
    (filters.mechanicId ? 1 : 0) +
    (filters.tag ? 1 : 0) +
    (filters.onSite ? 1 : 0) +
    (filters.overdue ? 1 : 0)
  )
}
