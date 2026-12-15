import { Droplets } from 'lucide-react'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import { VehicleFluidsProvider } from '@/features/vehicleFluids/components/vehicle-fluids-provider'
import { useVehicleFluidsContext } from '@/features/vehicleFluids/hooks/vehicle-fluids-context'
import { summarizeProfiles } from '@/features/vehicleFluids/lib/group-components'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'

/**
 * «Fluidos y capacidades» en el sidebar de la OT: en la misma tarjeta que «Vehículo», debajo de una
 * línea (`bare`), plegada por defecto, con el resumen del perfil (o «Sin consultar») en la cabecera. No sale sin
 * matrícula válida ni, sin perfiles, con la función apagada. Usa el `VehicleFluidsProvider` de la
 * OT; sin él, crea uno con `plate`.
 */
export function FluidsSection({ plate, bare = false }: { plate?: string | null; bare?: boolean }) {
  const context = useVehicleFluidsContext()
  if (context) return <SectionBody bare={bare} />
  return (
    <VehicleFluidsProvider plate={plate}>
      <SectionBody bare={bare} />
    </VehicleFluidsProvider>
  )
}

function SectionBody({ bare }: { bare: boolean }) {
  const context = useVehicleFluidsContext()
  if (!context?.visible) return null
  const { query } = context

  const description = query.isLoading
    ? 'Cargando…'
    : (summarizeProfiles(query.data?.profiles ?? []) ?? 'Sin consultar')

  return (
    <CollapsibleSection
      icon={<Droplets />}
      title="Fluidos y capacidades"
      description={description}
      bare={bare}
      contentClassName="space-y-3"
    >
      <VehicleFluidsCard />
    </CollapsibleSection>
  )
}
