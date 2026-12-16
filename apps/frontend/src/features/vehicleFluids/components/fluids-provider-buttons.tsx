import { useId } from 'react'
import { Button } from '@/components/ui/button'
import castrolLogo from '@/features/vehicleFluids/assets/castrol.svg'
import iadaLogo from '@/features/vehicleFluids/assets/iada.png'
import totalEnergiesLogo from '@/features/vehicleFluids/assets/totalenergies.png'
import { configuredSources } from '@/features/vehicleFluids/lib/providers'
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

function actionLabel(source: FluidProfileSource, consulted: boolean) {
  const name = FLUID_SOURCE_LABELS[source]
  if (source === 'IADA') return consulted ? `Cambiar en ${name}` : `Elegir en ${name}`
  return consulted ? `Actualizar con ${name}` : `Consultar en ${name}`
}

function ProviderGroup({
  title,
  sources,
  consulted,
  busy,
  onConsult,
  onPickIada,
}: {
  title: string
  sources: FluidProfileSource[]
  consulted: boolean
  busy: boolean
  onConsult: (source: FluidSourceName) => void
  onPickIada: () => void
}) {
  const titleId = useId()
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      role="group"
      aria-labelledby={titleId}
      data-testid={consulted ? 'fluids-providers-consulted' : 'fluids-providers-pending'}
    >
      <span id={titleId} className="text-xs text-muted-foreground">
        {title}
      </span>
      {sources.map((source) => {
        const label = actionLabel(source, consulted)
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

/**
 * Un botón con el logo por proveedor configurado (D-450): primero los no consultados («Consultar
 * en X»), después los ya consultados («Actualizar con X»). Castrol y TotalEnergies consultan esa
 * fuente; IADA abre su cascada marca → modelo → tipo. `exclude` quita la fuente que acaba de
 * fallar, para no ofrecer repetirla a ciegas mientras dura su aviso.
 */
export function FluidsProviderButtons({
  providers,
  consulted,
  exclude = [],
  busy,
  onConsult,
  onPickIada,
}: {
  providers?: FluidProviderStatus[]
  consulted: FluidProfileSource[]
  exclude?: FluidProfileSource[]
  busy: boolean
  onConsult: (source: FluidSourceName) => void
  onPickIada: () => void
}) {
  const configured = configuredSources(providers)
  if (configured.length === 0) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="fluids-no-providers">
        No hay proveedores de datos de fluidos configurados en este servidor. Puedes abrir el buscador
        oficial de cada marca o avisar al administrador.
      </p>
    )
  }
  const offered = configured.filter((source) => !exclude.includes(source))
  const pending = offered.filter((source) => !consulted.includes(source))
  const done = offered.filter((source) => consulted.includes(source))
  if (offered.length === 0) return null

  const groupProps = { busy, onConsult, onPickIada }
  return (
    <div className="min-w-0 space-y-2" data-testid="fluids-providers">
      {pending.length > 0 ? (
        <ProviderGroup title="Consultar en" sources={pending} consulted={false} {...groupProps} />
      ) : null}
      {done.length > 0 ? <ProviderGroup title="Actualizar con" sources={done} consulted {...groupProps} /> : null}
    </div>
  )
}
