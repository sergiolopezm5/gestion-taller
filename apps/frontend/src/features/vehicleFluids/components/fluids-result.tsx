import { useId, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FluidsProviderButtons } from '@/features/vehicleFluids/components/fluids-provider-buttons'
import {
  groupComponents,
  splitProducts,
  type FluidEntry,
  type FluidGroup,
} from '@/features/vehicleFluids/lib/group-components'
import {
  FLUID_SOURCE_LABELS,
  type FluidProduct,
  type FluidProfileSource,
  type FluidProviderStatus,
  type FluidSourceName,
  type SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'
import { formatDateOnly } from '@/shared/lib/format'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'
import { StatusBadge } from '@/shared/ui/status-badge'

const RECOMMENDED_NOTE = /^recomendado$/i

function ProductName({ product }: { product: FluidProduct }) {
  // La nota «Recomendado» de los perfiles antiguos ya la dice la insignia.
  const note = product.note && !RECOMMENDED_NOTE.test(product.note.trim()) ? product.note : null
  return (
    <>
      {product.name}
      {note ? <span className="text-muted-foreground"> · {note}</span> : null}
    </>
  )
}

/** Producto recomendado arriba y el resto en «Alternativas (N)», plegada por defecto (D-449). */
function ProductList({ products }: { products: FluidProduct[] }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const { recommended, alternatives } = splitProducts(products)
  if (!recommended) return null

  return (
    <div className="min-w-0 space-y-1" data-testid="fluid-products">
      <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-foreground" data-testid="fluid-recommended">
        <span className="min-w-0 break-words">
          <ProductName product={recommended} />
        </span>
        <StatusBadge tone="success">Recomendado</StatusBadge>
      </p>
      {alternatives.length > 0 ? (
        <div className="min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((current) => !current)}
            className="-ml-2 h-auto min-h-9 gap-1 px-2 text-muted-foreground"
            data-testid="fluid-alternatives-toggle"
          >
            Alternativas ({alternatives.length})
            {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </Button>
          <ul id={listId} hidden={!open} className="space-y-0.5 pl-2 text-sm text-foreground" data-testid="fluid-alternatives">
            {open
              ? alternatives.map((product, index) => (
                  <li key={`${product.name}-${index}`} className="break-words">
                    <ProductName product={product} />
                  </li>
                ))
              : null}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function EntryRow({ title, entry, showSource }: { title: string; entry: FluidEntry; showSource: boolean }) {
  const { component } = entry
  return (
    <li className="min-w-0 space-y-1 py-2" data-testid={`fluid-entry-${component.kind}`}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 break-words text-sm font-semibold text-foreground">{title}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="break-words text-sm text-foreground">{component.capacityText || 'Sin dato'}</span>
          {showSource ? <StatusBadge>{FLUID_SOURCE_LABELS[entry.source]}</StatusBadge> : null}
        </div>
      </div>
      <ProductList products={component.products} />
      {component.interval ? (
        <p className="break-words text-xs text-muted-foreground">Cambio: {component.interval}</p>
      ) : null}
      {component.notes.length > 0 ? (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {component.notes.map((note, index) => (
            <li key={`${note}-${index}`} className="break-words">
              {note}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}

/** Lo que se ve con el tipo plegado: sus capacidades (o, en «Otros», qué fluidos lleva). */
function groupSummary(group: FluidGroup) {
  const texts =
    group.key === 'OTHERS'
      ? group.entries.map((entry) => entry.component.label)
      : group.entries.map((entry) => entry.component.capacityText)
  const unique = [...new Set(texts.map((text) => text.trim()).filter(Boolean))]
  return unique.length > 0 ? unique.join(' · ') : 'Sin dato'
}

/** Fuente y fecha de cada perfil (una vez por fuente). */
function consultedBySource(profiles: SavedFluidProfile[]) {
  const bySource = new Map<FluidProfileSource, string>()
  for (const profile of profiles) bySource.set(profile.source, profile.fetchedAt)
  return [...bySource.entries()]
}

/** Capacidades y productos de los perfiles guardados, agrupados por tipo de fluido. */
export function FluidsResult({
  profiles,
  providers,
  canConsult,
  busy,
  onConsult,
  onPickIada,
}: {
  profiles: SavedFluidProfile[]
  providers?: FluidProviderStatus[]
  canConsult: boolean
  busy: boolean
  onConsult: (source: FluidSourceName) => void
  onPickIada: () => void
}) {
  const groups = useMemo(() => groupComponents(profiles), [profiles])
  const sources = consultedBySource(profiles)

  return (
    <div className="min-w-0 space-y-3" data-testid="fluids-result">
      <p className="break-words text-xs text-muted-foreground" data-testid="fluids-vehicle-label">
        {profiles.map((profile) => profile.vehicleLabel).join(' · ')}
      </p>
      <div className="min-w-0 space-y-2">
        {groups.map((group) => (
          <div key={group.key} data-testid={`fluid-group-${group.key}`}>
            <CollapsibleSection
              title={group.label}
              description={groupSummary(group)}
              defaultOpen={group.key === 'ENGINE_OIL'}
              className="rounded-control bg-background"
              contentClassName="space-y-0 pb-1 pt-0"
            >
              <ul className="divide-y" aria-label={group.label}>
                {group.entries.map((entry, index) => (
                  <EntryRow
                    key={`${entry.source}-${index}`}
                    title={group.key === 'OTHERS' ? entry.component.label : 'Capacidad'}
                    entry={entry}
                    showSource={sources.length > 1}
                  />
                ))}
              </ul>
            </CollapsibleSection>
          </div>
        ))}
      </div>
      <div className="min-w-0 space-y-2">
        <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="fluids-consulted">
          {sources
            .map(([source, fetchedAt]) => `${FLUID_SOURCE_LABELS[source]}: consultado el ${formatDateOnly(fetchedAt)}`)
            .join(' · ')}
        </p>
        {canConsult ? (
          <FluidsProviderButtons
            providers={providers}
            consulted={sources.map(([source]) => source)}
            busy={busy}
            onConsult={onConsult}
            onPickIada={onPickIada}
          />
        ) : null}
      </div>
    </div>
  )
}
