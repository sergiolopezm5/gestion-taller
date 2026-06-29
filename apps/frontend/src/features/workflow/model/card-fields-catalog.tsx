import type { ReactNode } from 'react'
import type { WorkflowCard } from '@/features/workflow/model/types'
import { getWorkOrderCustomerName, getWorkOrderCustomerPhone, getWorkOrderVehiclePlate } from '@/features/workOrders/lib/work-order-display'
import { formatDate } from '@/shared/lib/format'

export type WorkflowCardFieldGroup = 'Work order' | 'Customer' | 'Vehicle'

export type WorkflowCardFieldDefinition = {
  key: string
  label: string
  group: WorkflowCardFieldGroup
  defaultVisibleStandard: boolean
  defaultVisibleCondensed: boolean
  render: (card: WorkflowCard) => ReactNode
}

function statusLabel(status: WorkflowCard['status']) {
  switch (status) {
    case 'RECEIVED':
      return 'Recibido'
    case 'IN_PROGRESS':
      return 'En progreso'
    case 'WAITING_PARTS':
      return 'Esperando repuestos'
    case 'PENDING_REPAIR':
      return 'Pendiente reparación'
    case 'DONE':
      return 'Finalizado'
    case 'CANCELLED':
      return 'Cancelado'
    default:
      return status
  }
}

function priorityLabel(priority: WorkflowCard['priority']) {
  switch (priority) {
    case 'LOW':
      return 'Baja'
    case 'NORMAL':
      return 'Normal'
    case 'HIGH':
      return 'Alta'
    case 'URGENT':
      return 'Urgente'
    default:
      return priority
  }
}

export const workflowCardFieldCatalog: WorkflowCardFieldDefinition[] = [
  {
    key: 'status',
    label: 'Estado',
    group: 'Work order',
    defaultVisibleStandard: false,
    defaultVisibleCondensed: false,
    render: (card) => <span className="text-xs text-muted-foreground">Estado: {statusLabel(card.status)}</span>,
  },
  {
    key: 'priority',
    label: 'Prioridad',
    group: 'Work order',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: true,
    render: (card) => <span className="text-xs text-muted-foreground">Prioridad: {priorityLabel(card.priority)}</span>,
  },
  {
    key: 'tags',
    label: 'Tags',
    group: 'Work order',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: false,
    render: (card) =>
      card.tags.length ? (
        <div className="flex flex-wrap gap-1">
          {card.tags.map((tag) => (
            <span key={tag} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
              {tag}
            </span>
          ))}
        </div>
      ) : null,
  },
  {
    key: 'km',
    label: 'Kilometraje',
    group: 'Work order',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: false,
    render: (card) => (card.km != null ? <span className="text-xs text-muted-foreground">KM: {card.km.toLocaleString()}</span> : null),
  },
  {
    key: 'consentGiven',
    label: 'Consentimiento',
    group: 'Work order',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: false,
    render: (card) => (
      <span className="text-xs text-muted-foreground">Consentimiento: {card.consentGiven ? 'Sí' : 'No'}</span>
    ),
  },
  {
    key: 'updatedAt',
    label: 'Última actualización',
    group: 'Work order',
    defaultVisibleStandard: false,
    defaultVisibleCondensed: false,
    render: (card) => <span className="text-xs text-muted-foreground">Actualizado: {formatDate(card.updatedAt)}</span>,
  },
  {
    key: 'createdAt',
    label: 'Creación',
    group: 'Work order',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: false,
    render: (card) => <span className="text-xs text-muted-foreground">Creado: {formatDate(card.createdAt)}</span>,
  },
  {
    key: 'customer.name',
    label: 'Cliente',
    group: 'Customer',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: true,
    render: (card) =>
      getWorkOrderCustomerName(card) ? <span className="text-xs text-muted-foreground">Cliente: {getWorkOrderCustomerName(card)}</span> : null,
  },
  {
    key: 'customer.phone',
    label: 'Teléfono cliente',
    group: 'Customer',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: false,
    render: (card) =>
      getWorkOrderCustomerPhone(card) ? <span className="text-xs text-muted-foreground">Tel: {getWorkOrderCustomerPhone(card)}</span> : null,
  },
  {
    key: 'vehicle.plate',
    label: 'Matrícula',
    group: 'Vehicle',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: true,
    render: (card) =>
      getWorkOrderVehiclePlate(card) ? <span className="text-xs text-muted-foreground">Matrícula: {getWorkOrderVehiclePlate(card)}</span> : null,
  },
  {
    key: 'vehicle.brandModel',
    label: 'Marca / Modelo',
    group: 'Vehicle',
    defaultVisibleStandard: true,
    defaultVisibleCondensed: false,
    render: (card) => {
      const value = [card.vehicle?.brand, card.vehicle?.model].filter(Boolean).join(' ')
      return value ? <span className="text-xs text-muted-foreground">Vehículo: {value}</span> : null
    },
  },
  {
    key: 'vehicle.vin',
    label: 'VIN',
    group: 'Vehicle',
    defaultVisibleStandard: false,
    defaultVisibleCondensed: false,
    render: (card) => (card.vehicle?.vin ? <span className="text-xs text-muted-foreground">VIN: {card.vehicle.vin}</span> : null),
  },
]

export const workflowCardFieldMap = new Map(workflowCardFieldCatalog.map((field) => [field.key, field]))

export function getDefaultVisibleFieldKeys(mode: 'STANDARD' | 'CONDENSED') {
  return workflowCardFieldCatalog
    .filter((field) => (mode === 'STANDARD' ? field.defaultVisibleStandard : field.defaultVisibleCondensed))
    .map((field) => field.key)
}
