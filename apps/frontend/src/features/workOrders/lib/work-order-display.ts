type WorkOrderDisplaySource = {
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  customer?: { name?: string | null; phone?: string | null } | null
  vehicle?: { plate?: string | null } | null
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
