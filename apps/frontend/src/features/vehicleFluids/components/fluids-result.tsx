import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { groupComponents, type FluidEntry } from '@/features/vehicleFluids/lib/group-components'
import {
  FLUID_SOURCE_LABELS,
  type FluidProfileSource,
  type SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'
import { formatDateOnly } from '@/shared/lib/format'
import { StatusBadge } from '@/shared/ui/status-badge'

const FILTER_MIN_ENTRIES = 5

function entryText(entry: FluidEntry) {
  const { component } = entry
  return [
    component.label,
    component.capacityText,
    component.interval,
    ...component.notes,
    ...component.products.flatMap((product) => [product.name, product.note]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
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
      {component.products.length > 0 ? (
        <ul className="space-y-0.5 text-sm text-foreground">
          {component.products.map((product, index) => (
            <li key={`${product.name}-${index}`} className="break-words">
              {product.name}
              {product.note ? <span className="text-muted-foreground"> · {product.note}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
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

/** Fuente y fecha de cada perfil (una vez por fuente). */
function consultedBySource(profiles: SavedFluidProfile[]) {
  const bySource = new Map<FluidProfileSource, string>()
  for (const profile of profiles) bySource.set(profile.source, profile.fetchedAt)
  return [...bySource.entries()]
}

/** Capacidades y productos de los perfiles guardados, agrupados por tipo de fluido. */
export function FluidsResult({
  profiles,
  canConsult,
  busy,
  onRefresh,
  onPickIada,
}: {
  profiles: SavedFluidProfile[]
  canConsult: boolean
  busy: boolean
  onRefresh: () => void
  onPickIada: () => void
}) {
  const [filter, setFilter] = useState('')
  const groups = useMemo(() => groupComponents(profiles), [profiles])
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0)
  const term = filter.trim().toLowerCase()
  const visible = groups
    .map((group) => ({
      ...group,
      entries: term ? group.entries.filter((entry) => entryText(entry).includes(term)) : group.entries,
    }))
    .filter((group) => group.entries.length > 0)
  const sources = consultedBySource(profiles)
  const hasIada = profiles.some((profile) => profile.source === 'IADA')

  return (
    <div className="min-w-0 space-y-3" data-testid="fluids-result">
      <p className="break-words text-xs text-muted-foreground" data-testid="fluids-vehicle-label">
        {profiles.map((profile) => profile.vehicleLabel).join(' · ')}
      </p>
      {total >= FILTER_MIN_ENTRIES ? (
        <Input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filtrar fluidos…"
          aria-label="Filtrar fluidos"
        />
      ) : null}
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="fluids-no-match">
          Ningún fluido coincide con el filtro.
        </p>
      ) : (
        <div className="divide-y rounded-control border bg-background px-3">
          {visible.map((group) => (
            <section key={group.key} aria-label={group.label} data-testid={`fluid-group-${group.key}`}>
              <ul className="divide-y">
                {group.entries.map((entry, index) => (
                  <EntryRow
                    key={`${entry.source}-${index}`}
                    title={group.key === 'OTHERS' ? entry.component.label : group.label}
                    entry={entry}
                    showSource={sources.length > 1}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="fluids-consulted">
          {sources
            .map(([source, fetchedAt]) => `${FLUID_SOURCE_LABELS[source]}: consultado el ${formatDateOnly(fetchedAt)}`)
            .join(' · ')}
        </p>
        {canConsult ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRefresh} data-testid="fluids-refresh">
              Actualizar
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onPickIada} data-testid="fluids-pick-iada">
              {hasIada ? 'Cambiar en IADA' : 'Elegir en IADA'}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
