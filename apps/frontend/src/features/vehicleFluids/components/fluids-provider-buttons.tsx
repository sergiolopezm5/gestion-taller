import { Button } from '@/components/ui/button'
import castrolLogo from '@/features/vehicleFluids/assets/castrol.svg'
import iadaLogo from '@/features/vehicleFluids/assets/iada.png'
import totalEnergiesLogo from '@/features/vehicleFluids/assets/totalenergies.png'
import {
  FLUID_SOURCE_LABELS,
  type FluidProfileSource,
  type FluidProviderStatus,
  type FluidSourceName,
} from '@/features/vehicleFluids/model/types'

/** Logos de los proveedores: solo identifican la fuente consultada (marcas de sus dueños). */
const PROVIDER_LOGOS: Record<FluidProfileSource, string> = {
  CASTROL: castrolLogo,
  TOTALENERGIES: totalEnergiesLogo,
  IADA: iadaLogo,
}

const ALL_PROVIDERS: FluidProfileSource[] = ['CASTROL', 'TOTALENERGIES', 'IADA']

function actionLabel(source: FluidProfileSource, consulted: boolean) {
  const name = FLUID_SOURCE_LABELS[source]
  if (source === 'IADA') return consulted ? `Cambiar en ${name}` : `Elegir en ${name}`
  return consulted ? `Actualizar con ${name}` : `Consultar en ${name}`
}

/**
 * Un botón con el logo por proveedor configurado (todos si el backend aún no lo dice): Castrol y
 * TotalEnergies repiten la consulta en esa fuente; IADA abre su cascada marca → modelo → tipo.
 */
export function FluidsProviderButtons({
  providers,
  consulted,
  busy,
  onConsult,
  onPickIada,
}: {
  providers?: FluidProviderStatus[]
  consulted: FluidProfileSource[]
  busy: boolean
  onConsult: (source: FluidSourceName) => void
  onPickIada: () => void
}) {
  const sources = providers
    ? ALL_PROVIDERS.filter((source) => providers.some((p) => p.source === source && p.configured))
    : ALL_PROVIDERS
  if (sources.length === 0) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="fluids-no-providers">
        No hay proveedores de fluidos configurados en este servidor. Avisa al administrador.
      </p>
    )
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="Consultar en otro proveedor">
      {sources.map((source) => {
        const label = actionLabel(source, consulted.includes(source))
        return (
          <Button
            key={source}
            type="button"
            variant="outline"
            disabled={busy}
            aria-label={label}
            title={label}
            className="h-11 px-3 lg:h-9"
            onClick={() => (source === 'IADA' ? onPickIada() : onConsult(source))}
            data-testid={`fluids-provider-${source}`}
          >
            <img src={PROVIDER_LOGOS[source]} alt="" className="h-6 w-auto max-w-24 object-contain" />
          </Button>
        )
      })}
    </div>
  )
}
