import { useCallback, useMemo, useRef, type ReactNode } from 'react'
import { WorkOrderAssignmentDialogs } from '@/features/workOrders/components/work-order-assignment-dialogs'
import { useWorkOrderAssignment } from '@/features/workOrders/hooks/use-work-order-assignment'
import {
  WorkOrderAssignmentContext,
  type AssignmentSavedKind,
  type AssignmentSavedListener,
} from '@/features/workOrders/hooks/work-order-assignment-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'

/**
 * Una única instancia de la asignación cliente/vehículo por OT, compartida por las tarjetas de
 * cabecera y el panel lateral, con los diálogos montados una sola vez (fuera del drawer del panel).
 */
export function WorkOrderAssignmentProvider({
  order,
  readOnly,
  children,
}: {
  order: WorkOrderDetail
  readOnly: boolean
  children: ReactNode
}) {
  const listenersRef = useRef(new Set<AssignmentSavedListener>())
  const notify = useCallback((kind: AssignmentSavedKind) => {
    listenersRef.current.forEach((listener) => listener(kind))
  }, [])
  const subscribeSaved = useCallback((listener: AssignmentSavedListener) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  const assignment = useWorkOrderAssignment(order, {
    onCustomerSaved: () => notify('customer'),
    onVehicleSaved: () => notify('vehicle'),
  })
  const value = useMemo(() => ({ assignment, subscribeSaved }), [assignment, subscribeSaved])

  return (
    <WorkOrderAssignmentContext.Provider value={value}>
      {children}
      {!readOnly ? <WorkOrderAssignmentDialogs order={order} assignment={assignment} /> : null}
    </WorkOrderAssignmentContext.Provider>
  )
}
