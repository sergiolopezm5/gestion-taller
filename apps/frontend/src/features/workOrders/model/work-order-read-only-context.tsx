import { createContext, useContext } from 'react'

/**
 * True when the current work order is read-only (e.g. it has been invoiced).
 * Consumed by the detail tabs and side panel to hide/disable mutating controls.
 * The backend is the source of truth (it rejects mutations with 409); this is UX.
 */
export const WorkOrderReadOnlyContext = createContext(false)

export function useWorkOrderReadOnly() {
  return useContext(WorkOrderReadOnlyContext)
}
