import { formatRelativeDateTime } from '@/shared/lib/date-time'

type WorkOrderDisplaySource = {
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  customer?: { name?: string | null; phone?: string | null } | null
  vehicle?: { plate?: string | null; brand?: string | null; model?: string | null } | null
}

export function getWorkOrderCustomerName(order: WorkOrderDisplaySource) {
  return order.customer?.name ?? order.customerContactName ?? null
}

export function getWorkOrderCustomerPhone(order: WorkOrderDisplaySource) {
  return order.customer?.phone ?? order.customerContactPhone ?? null
}

export function getWorkOrderVehiclePlate(order: WorkOrderDisplaySource) {
  return order.vehicle?.plate ?? order.vehiclePlateText ?? null
}

/** «Seat Ibiza»: de la ficha del vehículo o, si es temporal, de la marca/modelo apuntados. */
export function getWorkOrderVehicleBrandModel(order: WorkOrderDisplaySource) {
  const brand = order.vehicle ? order.vehicle.brand : order.vehicleBrandText
  const model = order.vehicle ? order.vehicle.model : order.vehicleModelText
  return [brand, model].filter(Boolean).join(' ')
}

/**
 * «1234ABC · Seat Ibiza»: matrícula y vehículo, de la ficha o, si es temporal,
 * de lo apuntado en la OT. Sin matrícula devuelve `fallback` en su lugar.
 */
export function getWorkOrderVehicleLabel(order: WorkOrderDisplaySource, fallback = 'Sin matrícula') {
  const plate = getWorkOrderVehiclePlate(order) || fallback
  const brandModel = getWorkOrderVehicleBrandModel(order)
  return brandModel ? `${plate} · ${brandModel}` : plate
}

/** Texto para buscar una OT: número, matrícula, marca, modelo y cliente (reales o temporales). */
export function getWorkOrderSearchText(order: WorkOrderDisplaySource & { internalNumber: string }) {
  return [
    order.internalNumber,
    getWorkOrderVehiclePlate(order),
    getWorkOrderVehicleBrandModel(order),
    getWorkOrderCustomerName(order),
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * Título visible de la OT: el título que haya puesto el usuario; si no, la
 * matrícula, el cliente o el número de la orden.
 */
export function getWorkOrderTitle(order: WorkOrderDisplaySource & { title?: string | null; internalNumber: string }) {
  return (
    order.title?.trim() ||
    getWorkOrderVehiclePlate(order) ||
    getWorkOrderCustomerName(order) ||
    `OT ${order.internalNumber}`
  )
}

/** Dónde está el vehículo: "En el taller desde Hoy 09:15", "Entregado Ayer 18:00"… */
export function getWorkOrderPresence(order: { checkedInAt?: string | null; checkedOutAt?: string | null }) {
  if (order.checkedOutAt) return `Entregado ${formatRelativeDateTime(order.checkedOutAt)}`
  if (order.checkedInAt) return `En el taller desde ${formatRelativeDateTime(order.checkedInAt)}`
  return 'Vehículo fuera del taller'
}
