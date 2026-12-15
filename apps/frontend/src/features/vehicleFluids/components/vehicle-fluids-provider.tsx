import { useCallback, useRef, useState, type ReactNode } from 'react'
import { canConsultFluids } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'
import { FluidsIadaDialog } from '@/features/vehicleFluids/components/fluids-iada-dialog'
import { FluidsVariantDialog } from '@/features/vehicleFluids/components/fluids-variant-dialog'
import { useFluidsFlow } from '@/features/vehicleFluids/hooks/use-fluids-flow'
import { useVehicleFluids } from '@/features/vehicleFluids/hooks/use-vehicle-fluids'
import {
  VehicleFluidsContext,
  type VehicleFluidsContextValue,
} from '@/features/vehicleFluids/hooks/vehicle-fluids-context'
import { validFluidPlate } from '@/features/vehicleFluids/lib/plate'

/**
 * Da a sus hijos la consulta y el flujo de fluidos de `plate` y pinta, una sola vez, los diálogos
 * de variante e IADA. En la OT envuelve la página entera; la tarjeta y la sección se envuelven
 * solas en uno si no lo tienen (ficha del vehículo).
 */
export function VehicleFluidsProvider({
  plate: rawPlate,
  children,
}: {
  plate: string | null | undefined
  children: ReactNode
}) {
  const plate = validFluidPlate(rawPlate)
  const query = useVehicleFluids(plate)
  const flow = useFluidsFlow(plate)
  const [drawerOpen, setDrawerOpenState] = useState(false)
  // Radix solo devuelve el foco a su propio `Trigger`; el botón de acceso rápido vive fuera.
  const triggerRef = useRef<HTMLElement | null>(null)

  const openDrawer = useCallback((trigger?: HTMLElement | null) => {
    triggerRef.current = trigger ?? null
    setDrawerOpenState(true)
  }, [])
  const setDrawerOpen = useCallback((open: boolean) => {
    setDrawerOpenState(open)
    if (open) return
    const trigger = triggerRef.current
    triggerRef.current = null
    // Después de que el drawer suelte el foco al desmontarse.
    if (trigger) setTimeout(() => trigger.isConnected && trigger.focus(), 0)
  }, [])

  const { user } = useAuth()

  const data = query.data
  // Igual que la tarjeta: hay algo que ver (perfiles) o se puede consultar. Mientras carga, sale.
  const visible =
    Boolean(plate) &&
    (!data || data.profiles.length > 0 || (data.enabled && canConsultFluids(user?.role)))
  // Si la sección deja de salir (otra matrícula, función apagada), el drawer se cierra de verdad.
  if (drawerOpen && !visible) setDrawerOpenState(false)

  const value: VehicleFluidsContextValue = {
    plate,
    query,
    flow,
    visible,
    drawerOpen,
    openDrawer,
    setDrawerOpen,
  }
  const { state } = flow

  return (
    <VehicleFluidsContext.Provider value={value}>
      {children}
      {state.step === 'choosing-variant' ? (
        <FluidsVariantDialog
          source={state.source}
          variants={state.variants}
          onChoose={flow.chooseVariant}
          onCancel={flow.cancel}
        />
      ) : null}
      {state.step === 'choosing-iada' ? (
        <FluidsIadaDialog
          candidates={state.candidates}
          preselect={state.preselect}
          onChoose={flow.chooseIadaType}
          onCancel={flow.cancel}
        />
      ) : null}
    </VehicleFluidsContext.Provider>
  )
}
