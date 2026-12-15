import { createContext, useContext } from 'react'
import type { useFluidsFlow } from '@/features/vehicleFluids/hooks/use-fluids-flow'
import type { useVehicleFluids } from '@/features/vehicleFluids/hooks/use-vehicle-fluids'

export interface VehicleFluidsContextValue {
  /** Matrícula normalizada, o `null` si no vale para consultar. */
  plate: string | null
  query: ReturnType<typeof useVehicleFluids>
  flow: ReturnType<typeof useFluidsFlow>
  /** La sección «Fluidos y capacidades» (y su botón de acceso rápido) se pinta. */
  visible: boolean
  drawerOpen: boolean
  /** Abre el drawer de acceso rápido; al cerrarlo, el foco vuelve a `trigger`. */
  openDrawer: (trigger?: HTMLElement | null) => void
  setDrawerOpen: (open: boolean) => void
}

/**
 * Estado único de los fluidos de una matrícula: una sola consulta y un solo flujo (y sus diálogos)
 * aunque la tarjeta salga a la vez en el sidebar de la OT y en el drawer de acceso rápido (D-448).
 */
export const VehicleFluidsContext = createContext<VehicleFluidsContextValue | null>(null)

/** El contexto si hay un `VehicleFluidsProvider` por encima; si no, `null`. */
export function useVehicleFluidsContext(): VehicleFluidsContextValue | null {
  return useContext(VehicleFluidsContext)
}
