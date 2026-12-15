import { Droplets } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import { useVehicleFluidsContext } from '@/features/vehicleFluids/hooks/vehicle-fluids-context'
import { cn } from '@/lib/utils'
import { SidePanel } from '@/shared/ui/side-panel'

/**
 * Acceso rápido a «Fluidos y capacidades» desde el panel principal de la OT (D-448). Solo sale
 * dentro de un `VehicleFluidsProvider` y si la sección del sidebar saldría.
 */
export function FluidsQuickButton({ className }: { className?: string }) {
  const context = useVehicleFluidsContext()
  if (!context?.visible) return null
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label="Fluidos y capacidades"
      title="Fluidos y capacidades"
      className={cn('shrink-0 text-primary', className)}
      onClick={(event) => {
        // No activa la tarjeta que lo contiene (modo edición del vehículo).
        event.stopPropagation()
        context.openDrawer(event.currentTarget)
      }}
      data-testid="fluids-quick-button"
    >
      <Droplets aria-hidden="true" />
    </Button>
  )
}

/**
 * Drawer del acceso rápido: la misma tarjeta y el mismo estado que el sidebar. `SidePanel` = hoja
 * casi a pantalla completa en móvil (cabecera fija, scroll interno, sigue al teclado) y panel
 * lateral en escritorio. Se pinta una vez, dentro del `VehicleFluidsProvider` de la OT.
 */
export function FluidsQuickDrawer() {
  const context = useVehicleFluidsContext()
  if (!context?.plate) return null
  return (
    <SidePanel
      open={context.drawerOpen}
      onOpenChange={context.setDrawerOpen}
      title="Fluidos y capacidades"
      description={context.plate}
      isDirty={false}
    >
      <VehicleFluidsCard />
    </SidePanel>
  )
}
