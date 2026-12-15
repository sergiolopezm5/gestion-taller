import { useId, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  blocksByKind,
  groupComponents,
  sharedInfo,
  splitProducts,
  type FluidEntry,
  type FluidGroup,
  type FluidKindBlock,
} from '@/features/vehicleFluids/lib/group-components'
import {
  FLUID_SOURCE_LABELS,
  type FluidKind,
  type FluidProduct,
  type FluidProfileSource,
  type SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'
import { FluidProductImage } from '@/features/vehicleFluids/components/fluid-product-image'
import { canRequestProductImage } from '@/features/vehicleFluids/hooks/use-fluid-product-image'
import { consultedBySource, primaryVehicleLabel, productPageUrl } from '@/features/vehicleFluids/lib/providers'
import { formatDateOnly } from '@/shared/lib/format'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'
import { StatusBadge } from '@/shared/ui/status-badge'

const RECOMMENDED_NOTE = /^recomendado$/i

/** Nombre del producto, con enlace a su ficha en la fuente (pestaña nueva) si la hay, y su nota. */
function ProductName({ product, source }: { product: FluidProduct; source: FluidProfileSource }) {
  // La nota «Recomendado» de los perfiles antiguos ya la dice la insignia.
  const note = product.note && !RECOMMENDED_NOTE.test(product.note.trim()) ? product.note : null
  const href = productPageUrl(source, product.productId)
  return (
    <>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline-offset-4 hover:underline"
          data-testid="fluid-product-link"
        >
          {product.name}
          <ExternalLink className="ml-1 inline size-3.5 align-[-0.125em]" aria-hidden="true" />
          <span className="sr-only"> (abre la ficha en una pestaña nueva)</span>
        </a>
      ) : (
        product.name
      )}
      {note ? <span className="text-muted-foreground"> · {note}</span> : null}
    </>
  )
}

type ImageContext = {
  kind: FluidKind
  source: FluidProfileSource
  fetchedAt: string
  plate: string | null | undefined
}

/**
 * Un proveedor dentro de un tipo (T-0085): su nombre y «Recomendado» en una fila, la imagen del bote
 * con el nombre del producto debajo y, al final, «Alternativas (N)» plegada (D-449). Las alternativas
 * solo existen (y piden su imagen) al desplegarlas. Sin productos no pinta nada: sus datos ya están
 * en el bloque común.
 */
function ProviderProducts({ entry, plate }: { entry: FluidEntry; plate: string | null | undefined }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const { recommended, alternatives } = splitProducts(entry.component.products)
  if (!recommended) return null
  const image: ImageContext = { kind: entry.component.kind, source: entry.source, fetchedAt: entry.fetchedAt, plate }
  const alternativesWithImages = alternatives.some((product) => canRequestProductImage(image.kind, product))

  return (
    <li className="min-w-0 space-y-2 py-3" data-testid={`fluid-provider-${entry.source}`}>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-semibold text-foreground">{FLUID_SOURCE_LABELS[entry.source]}</p>
        <StatusBadge tone="success">Recomendado</StatusBadge>
      </div>
      <div className="min-w-0 space-y-1" data-testid="fluid-products">
        <FluidProductImage product={recommended} size="lg" {...image}>
          <p className="min-w-0 break-words text-sm text-foreground" data-testid="fluid-recommended">
            <ProductName product={recommended} source={entry.source} />
          </p>
        </FluidProductImage>
        {alternatives.length > 0 ? (
          <div className="min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => setOpen((current) => !current)}
              className="-ml-2 h-auto min-h-11 gap-1 px-2 text-muted-foreground lg:min-h-9"
              data-testid="fluid-alternatives-toggle"
            >
              Alternativas ({alternatives.length})
              {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            </Button>
            <ul
              id={listId}
              hidden={!open}
              className={
                alternativesWithImages
                  ? 'grid min-w-0 grid-cols-2 gap-3 pl-2 pt-1 text-sm text-foreground sm:grid-cols-3'
                  : 'space-y-0.5 pl-2 text-sm text-foreground'
              }
              data-testid="fluid-alternatives"
            >
              {open
                ? alternatives.map((product, index) => (
                    <li key={`${product.name}-${index}`} className="min-w-0 break-words">
                      {alternativesWithImages ? (
                        <FluidProductImage product={product} size="sm" {...image}>
                          <span className="min-w-0 break-words">
                            <ProductName product={product} source={entry.source} />
                          </span>
                        </FluidProductImage>
                      ) : (
                        <ProductName product={product} source={entry.source} />
                      )}
                    </li>
                  ))
                : null}
            </ul>
          </div>
        ) : null}
      </div>
    </li>
  )
}

/** Capacidad, cambio, motor y notas del tipo, una sola vez (del primer proveedor que los da). */
function SharedInfo({ entries }: { entries: FluidEntry[] }) {
  const info = sharedInfo(entries)
  const rows = [
    ['Capacidad', info.capacity],
    ['Cambio', info.interval],
    ['Motor', info.engineCode],
  ].filter((row): row is [string, string] => Boolean(row[1]))
  if (rows.length === 0 && info.notes.length === 0) return null
  return (
    <div className="min-w-0 space-y-0.5 pb-1" data-testid="fluid-shared-info">
      {rows.map(([label, value]) => (
        <p key={label} className="break-words text-sm text-foreground">
          <span className="text-muted-foreground">{label}: </span>
          {value}
        </p>
      ))}
      {info.notes.map((note) => (
        <p key={note} className="break-words text-xs text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  )
}

function KindBlock({ block, showTitle, plate }: { block: FluidKindBlock; showTitle: boolean; plate: string | null | undefined }) {
  return (
    <div className="min-w-0 py-2" data-testid={`fluid-entry-${block.kind}`}>
      {showTitle ? <p className="break-words pb-1 text-sm font-semibold text-foreground">{block.label}</p> : null}
      <SharedInfo entries={block.entries} />
      <ul className="divide-y">
        {block.entries.map((entry, index) => (
          <ProviderProducts key={`${entry.source}-${index}`} entry={entry} plate={plate} />
        ))}
      </ul>
    </div>
  )
}

/** Lo que se ve con el tipo plegado: su capacidad (o, en «Otros», qué fluidos lleva). */
function groupSummary(group: FluidGroup) {
  if (group.key === 'OTHERS') {
    const labels = [...new Set(group.entries.map((entry) => entry.component.label.trim()).filter(Boolean))]
    return labels.length > 0 ? labels.join(' · ') : 'Sin dato'
  }
  return sharedInfo(group.entries).capacity ?? 'Sin dato'
}

/**
 * Capacidades y productos de los perfiles guardados, agrupados por tipo de fluido (T-0085): en cada
 * tipo, lo común una vez y debajo cada proveedor en su orden. Los botones de proveedor los pone la
 * tarjeta debajo, tras el aviso del flujo si lo hay.
 */
export function FluidsResult({
  profiles,
  plate,
}: {
  profiles: SavedFluidProfile[]
  /** Matrícula de los perfiles: la exige el endpoint de imágenes (T-0084). */
  plate: string | null | undefined
}) {
  const groups = useMemo(() => groupComponents(profiles), [profiles])
  const sources = consultedBySource(profiles)
  const vehicleLabel = primaryVehicleLabel(profiles)

  return (
    <div className="min-w-0 space-y-3" data-testid="fluids-result">
      {vehicleLabel ? (
        <p className="break-words text-xs text-muted-foreground" data-testid="fluids-vehicle-label">
          {vehicleLabel}
        </p>
      ) : null}
      <div className="min-w-0 space-y-2">
        {groups.map((group) => {
          const blocks = blocksByKind(group)
          return (
            <div key={group.key} data-testid={`fluid-group-${group.key}`}>
              <CollapsibleSection
                title={group.label}
                description={groupSummary(group)}
                defaultOpen={group.key === 'ENGINE_OIL'}
                className="rounded-control bg-background"
                contentClassName="space-y-0 pb-1 pt-0"
              >
                <div className="divide-y" role="group" aria-label={group.label}>
                  {blocks.map((block) => (
                    <KindBlock key={block.kind} block={block} showTitle={group.key === 'OTHERS'} plate={plate} />
                  ))}
                </div>
              </CollapsibleSection>
            </div>
          )
        })}
      </div>
      <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="fluids-consulted">
        {sources
          .map(([source, fetchedAt]) => `${FLUID_SOURCE_LABELS[source]}: consultado el ${formatDateOnly(fetchedAt)}`)
          .join(' · ')}
      </p>
    </div>
  )
}
