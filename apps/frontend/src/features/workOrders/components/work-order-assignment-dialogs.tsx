import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import type { WorkOrderAssignment } from '@/features/workOrders/hooks/use-work-order-assignment'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'

/**
 * Quick-create (customer/vehicle) and definitive-assignment confirm dialogs
 * driven by useWorkOrderAssignment state.
 */
export function WorkOrderAssignmentDialogs({
  order,
  assignment,
}: {
  order: WorkOrderDetail
  assignment: WorkOrderAssignment
}) {
  const {
    customers,
    quickCreate,
    setQuickCreate,
    pendingDefinitiveAssignment,
    setPendingDefinitiveAssignment,
    isSaving,
    finalizeCustomer,
    finalizeVehicle,
    requestCustomerSelection,
    requestVehicleSelection,
    appendCustomerToCache,
    appendVehicleToCache,
  } = assignment

  return (
    <>
      {quickCreate?.mode === 'customer' ? (
        <WorkOrderQuickCreateEntityDialog
          mode="customer"
          open
          initialValue={quickCreate.initialValue}
          onOpenChange={(open) => {
            if (!open) setQuickCreate(null)
          }}
          onCustomerCreated={(customer) => {
            appendCustomerToCache(customer)
            requestCustomerSelection(customer.id, customer)
          }}
        />
      ) : null}

      {quickCreate?.mode === 'vehicle' && order.customerId ? (
        <WorkOrderQuickCreateEntityDialog
          mode="vehicle"
          open
          initialValue={quickCreate.initialValue}
          customerId={order.customerId}
          customers={customers}
          onOpenChange={(open) => {
            if (!open) setQuickCreate(null)
          }}
          onVehicleCreated={(vehicle) => {
            appendVehicleToCache(vehicle)
            requestVehicleSelection(vehicle.id, vehicle)
          }}
        />
      ) : null}

      <AlertDialog
        open={Boolean(pendingDefinitiveAssignment)}
        onOpenChange={(open) => {
          if (!open) setPendingDefinitiveAssignment(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full border text-amber-600">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <AlertDialogTitle>
              {pendingDefinitiveAssignment?.kind === 'vehicle'
                ? 'Establecer vehículo definitivo'
                : 'Establecer cliente definitivo'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDefinitiveAssignment?.kind === 'customer'
                ? `Vas a establecer a ${pendingDefinitiveAssignment.customerName} como cliente definitivo. El cliente temporal será sustituido y después no podrás modificar esta asignación.`
                : pendingDefinitiveAssignment?.kind === 'vehicle' && pendingDefinitiveAssignment.finalizesCustomer
                  ? `Vas a establecer el vehículo ${pendingDefinitiveAssignment.vehicle.plate} y a ${pendingDefinitiveAssignment.customerName ?? 'su propietario'} como cliente definitivo. Los datos temporales serán sustituidos y después no podrás modificar estas asignaciones.`
                  : pendingDefinitiveAssignment?.kind === 'vehicle'
                    ? `Vas a establecer el vehículo ${pendingDefinitiveAssignment.vehicle.plate} como definitivo. El vehículo temporal será sustituido y después no podrás modificar esta asignación.`
                    : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button type="button" variant="outline">Cancelar</Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  const assignmentToApply = pendingDefinitiveAssignment
                  setPendingDefinitiveAssignment(null)
                  if (!assignmentToApply) return
                  if (assignmentToApply.kind === 'customer') {
                    void finalizeCustomer(assignmentToApply.customerId)
                    return
                  }
                  void finalizeVehicle(assignmentToApply.vehicle)
                }}
              >
                {pendingDefinitiveAssignment?.kind === 'vehicle' && pendingDefinitiveAssignment.finalizesCustomer
                  ? 'Establecer ambos'
                  : 'Establecer definitivamente'}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
