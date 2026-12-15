import type { Customer } from '@/features/customers/model/types'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import type { Vehicle } from '@/features/vehicles/model/types'

export type WorkOrderQuickCreateState =
  | { mode: 'customer'; initialValue: string; initialPhone?: string }
  | { mode: 'vehicle'; initialValue: string; initialBrand?: string; initialModel?: string }
  | null

/**
 * Altas rápidas de cliente y vehículo que abren «Nueva OT» y «Recibir vehículo». Quien lo usa decide qué
 * hacer con lo creado (rellenar los campos); aquí solo se pintan los diálogos.
 */
export function CreateWorkOrderQuickCreate({
  quickCreate,
  customerId,
  customers,
  onClose,
  onCancelCustomer,
  onCustomerCreated,
  onVehicleCreated,
}: {
  quickCreate: WorkOrderQuickCreateState
  customerId: string
  customers: Customer[]
  /** El alta de un vehículo se cierra sin crear. */
  onClose: () => void
  /** El alta de un cliente se cierra sin crear (descarta también el vehículo que esperaba). */
  onCancelCustomer: () => void
  onCustomerCreated: (customer: Customer) => void
  onVehicleCreated: (vehicle: Vehicle) => void
}) {
  if (quickCreate?.mode === 'customer') {
    return (
      <WorkOrderQuickCreateEntityDialog
        mode="customer"
        open
        initialValue={quickCreate.initialValue}
        initialPhone={quickCreate.initialPhone}
        onOpenChange={(open) => {
          if (!open) onCancelCustomer()
        }}
        onCustomerCreated={onCustomerCreated}
      />
    )
  }
  if (quickCreate?.mode === 'vehicle') {
    return (
      <WorkOrderQuickCreateEntityDialog
        mode="vehicle"
        open
        initialValue={quickCreate.initialValue}
        initialBrand={quickCreate.initialBrand}
        initialModel={quickCreate.initialModel}
        customerId={customerId}
        customers={customers}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
        onVehicleCreated={onVehicleCreated}
      />
    )
  }
  return null
}
