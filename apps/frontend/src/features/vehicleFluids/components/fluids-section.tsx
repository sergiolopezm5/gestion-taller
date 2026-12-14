import { Droplet } from 'lucide-react'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import { useVehicleFluids } from '@/features/vehicleFluids/hooks/use-vehicle-fluids'
import { summarizeProfiles } from '@/features/vehicleFluids/lib/group-components'
import { validFluidPlate } from '@/features/vehicleFluids/lib/plate'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'

/**
 * «Fluidos y capacidades» dentro de la sección «Vehículo» de la OT: plegado por defecto, con el
 * resumen del perfil (o «Sin consultar») en la cabecera. No sale sin matrícula válida ni, sin
 * perfiles, con la función apagada.
 */
export function FluidsSection({ plate: rawPlate }: { plate: string | null | undefined }) {
  const plate = validFluidPlate(rawPlate)
  const query = useVehicleFluids(plate)

  if (!plate) return null
  if (query.data && query.data.profiles.length === 0 && !query.data.enabled) return null

  const description = query.isLoading
    ? 'Cargando…'
    : (summarizeProfiles(query.data?.profiles ?? []) ?? 'Sin consultar')

  return (
    <CollapsibleSection
      icon={<Droplet />}
      title="Fluidos y capacidades"
      description={description}
      className="bg-background"
      contentClassName="space-y-3"
    >
      <VehicleFluidsCard plate={plate} />
    </CollapsibleSection>
  )
}
