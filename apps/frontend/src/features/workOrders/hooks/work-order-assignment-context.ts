import { createContext, useContext } from 'react'
import type { WorkOrderAssignment } from '@/features/workOrders/hooks/use-work-order-assignment'

export type AssignmentSavedKind = 'customer' | 'vehicle'
export type AssignmentSavedListener = (kind: AssignmentSavedKind) => void

export interface WorkOrderAssignmentContextValue {
  assignment: WorkOrderAssignment
  /** Avisa de que se guardó cliente o vehículo; devuelve la baja de la suscripción. */
  subscribeSaved: (listener: AssignmentSavedListener) => () => void
}

export const WorkOrderAssignmentContext = createContext<WorkOrderAssignmentContextValue | null>(
  null,
)

export function useWorkOrderAssignmentContext(): WorkOrderAssignmentContextValue {
  const context = useContext(WorkOrderAssignmentContext)
  if (!context) {
    throw new Error('useWorkOrderAssignmentContext requiere un WorkOrderAssignmentProvider')
  }
  return context
}
