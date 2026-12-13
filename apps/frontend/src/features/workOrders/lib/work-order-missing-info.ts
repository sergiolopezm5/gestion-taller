import { getWorkOrderCustomerName, getWorkOrderCustomerPhone } from '@/features/workOrders/lib/work-order-display'

type MissingInfoSource = {
  km?: number | null
  consent?: unknown
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  customer?: { name?: string | null; phone?: string | null } | null
  vehicle?: { plate?: string | null; brand?: string | null; model?: string | null; vin?: string | null } | null
}

export type WorkOrderMissingInfo = {
  customer: string[]
  vehicle: string[]
  data: string[]
  consent: string[]
}

function isBlank(value?: string | null) {
  return !value?.trim()
}

/**
 * Datos que faltan en la OT, por bloque (D-317). Solo es un aviso visual: la
 * OT puede seguir sin ellos.
 *
 * - Cliente: sin asignar (ni ficha ni nombre/teléfono temporal) o sin teléfono.
 *   Un cliente temporal con teléfono cuenta como completo (D-334).
 * - Vehículo: sin asignar; temporal (sin ficha) con la marca o el modelo que
 *   falten; con ficha, la marca, el modelo o el VIN que falten.
 * - Datos: km sin anotar.
 * - Consentimiento: sin firma.
 */
export function getWorkOrderMissingInfo(order: MissingInfoSource): WorkOrderMissingInfo {
  const customer: string[] = []
  const hasCustomer = Boolean(order.customer || getWorkOrderCustomerName(order) || getWorkOrderCustomerPhone(order))
  if (!hasCustomer) customer.push('cliente')
  else if (isBlank(getWorkOrderCustomerPhone(order))) customer.push('teléfono')

  const vehicle: string[] = []
  if (order.vehicle) {
    if (isBlank(order.vehicle.brand)) vehicle.push('marca')
    if (isBlank(order.vehicle.model)) vehicle.push('modelo')
    if (isBlank(order.vehicle.vin)) vehicle.push('VIN')
  } else if (order.vehiclePlateText || order.vehicleBrandText || order.vehicleModelText) {
    vehicle.push('ficha del vehículo')
    if (isBlank(order.vehicleBrandText)) vehicle.push('marca')
    if (isBlank(order.vehicleModelText)) vehicle.push('modelo')
  } else {
    vehicle.push('vehículo')
  }

  const data: string[] = order.km == null ? ['km'] : []
  const consent: string[] = order.consent ? [] : ['firma']

  return { customer, vehicle, data, consent }
}

/** «Falta teléfono», «Falta marca, modelo y VIN»; cadena vacía si no falta nada. */
export function formatMissingInfo(items: string[]) {
  if (items.length === 0) return ''
  if (items.length === 1) return `Falta ${items[0]}`
  return `Falta ${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}
