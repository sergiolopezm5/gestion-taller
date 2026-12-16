import { ExternalLink, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import elfLogo from '@/features/vehicleFluids/assets/elf.png'
import gulfLogo from '@/features/vehicleFluids/assets/gulf.png'
import petronasLogo from '@/features/vehicleFluids/assets/petronas.png'
import repsolLogo from '@/features/vehicleFluids/assets/repsol.png'
import totalEnergiesLogo from '@/features/vehicleFluids/assets/totalenergies.png'
import { configuredSources, webLookupUrl } from '@/features/vehicleFluids/lib/providers'
import { FLUID_SOURCE_REGISTRY } from '@/features/vehicleFluids/model/sources'
import {
  FLUID_SOURCE_LABELS,
  FLUID_WEB_BRAND_LABELS,
  FLUID_WEB_BRANDS,
  type FluidProfileSource,
  type FluidProviderStatus,
  type FluidSourceName,
  type FluidWebBrand,
} from '@/features/vehicleFluids/model/types'
import { cn } from '@/lib/utils'

/** Logos de las marcas que se abren en su web: solo identifican la web (marcas de sus dueños). */
const WEB_BRAND_LOGOS: Record<FluidWebBrand, string> = {
  TOTALENERGIES: totalEnergiesLogo,
  ELF: elfLogo,
  GULF: gulfLogo,
  REPSOL: repsolLogo,
  PETRONAS: petronasLogo,
}

const BUTTON_CLASS = 'h-11 gap-1.5 px-3 lg:h-9'
const LOGO_CLASS = 'h-6 w-auto max-w-24 object-contain'
const ICON_CLASS = 'size-3.5 text-muted-foreground'

function actionLabel(source: FluidProfileSource, consulted: boolean) {
  const name = FLUID_SOURCE_LABELS[source]
  if (source === 'IADA') return consulted ? `Cambiar en ${name}` : `Elegir en ${name}`
  return consulted ? `Actualizar con ${name}` : `Consultar en ${name}`
}

/** Los de matrícula en el orden del registro; IADA (fluidos alternativos) detrás. */
function iadaLast(sources: FluidProfileSource[]) {
  return [...sources.filter((source) => source !== 'IADA'), ...sources.filter((source) => source === 'IADA')]
}

function DataButton({
  source,
  consulted,
  busy,
  onConsult,
  onPickIada,
}: {
  source: FluidProfileSource
  consulted: boolean
  busy: boolean
  onConsult: (source: FluidSourceName) => void
  onPickIada: () => void
}) {
  const label = actionLabel(source, consulted)
  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy}
      aria-label={label}
      title={label}
      className={BUTTON_CLASS}
      onClick={() => (source === 'IADA' ? onPickIada() : onConsult(source))}
      data-testid={`fluids-provider-${source}`}
      data-consulted={consulted ? 'true' : undefined}
    >
      <img
        src={FLUID_SOURCE_REGISTRY[source].logo}
        alt=""
        className={cn(LOGO_CLASS, consulted && 'opacity-60 grayscale')}
      />
      {consulted ? <RotateCw className={ICON_CLASS} aria-hidden="true" /> : null}
    </Button>
  )
}

function WebLink({ brand, plate }: { brand: FluidWebBrand; plate: string }) {
  const label = `Abrir ${FLUID_WEB_BRAND_LABELS[brand]} en su web`
  return (
    <Button asChild variant="outline" className={BUTTON_CLASS}>
      <a
        href={webLookupUrl(brand, plate)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        title={label}
        data-testid={`fluids-web-${brand}`}
      >
        <img src={WEB_BRAND_LOGOS[brand]} alt="" className={LOGO_CLASS} />
        <ExternalLink className={ICON_CLASS} aria-hidden="true" />
      </a>
    </Button>
  )
}

/**
 * Botones de proveedor al final de «Fluidos y capacidades» (T-0091), en una sola lista y sin
 * títulos: primero los que traen datos y aún no se han consultado (IADA, que es para fluidos
 * alternativos, el último de ellos); después las marcas que se abren en su web con la matrícula
 * (T-0087, icono de enlace externo); al final, los ya consultados, en gris y con el icono de
 * recargar. `exclude` quita la fuente que acaba de fallar mientras dura su aviso; sin `showData`
 * (límite de consultas alcanzado) solo quedan los enlaces, que no gastan cupo (D-478).
 */
export function FluidsProviderButtons({
  plate,
  providers,
  consulted,
  exclude = [],
  showData = true,
  busy,
  onConsult,
  onPickIada,
}: {
  plate: string
  providers?: FluidProviderStatus[]
  consulted: FluidProfileSource[]
  exclude?: FluidProfileSource[]
  showData?: boolean
  busy: boolean
  onConsult: (source: FluidSourceName) => void
  onPickIada: () => void
}) {
  const configured = showData ? configuredSources(providers) : []
  const offered = configured.filter((source) => !exclude.includes(source))
  const pending = iadaLast(offered.filter((source) => !consulted.includes(source)))
  const done = iadaLast(offered.filter((source) => consulted.includes(source)))
  const dataProps = { busy, onConsult, onPickIada }

  return (
    <div className="min-w-0 space-y-2" data-testid="fluids-providers">
      {showData && configured.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="fluids-no-providers">
          No hay proveedores de datos de fluidos configurados en este servidor. Puedes abrir el buscador
          oficial de cada marca o avisar al administrador.
        </p>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="Proveedores de fluidos">
        {pending.map((source) => (
          <DataButton key={source} source={source} consulted={false} {...dataProps} />
        ))}
        {FLUID_WEB_BRANDS.map((brand) => (
          <WebLink key={brand} brand={brand} plate={plate} />
        ))}
        {done.map((source) => (
          <DataButton key={source} source={source} consulted {...dataProps} />
        ))}
      </div>
    </div>
  )
}
