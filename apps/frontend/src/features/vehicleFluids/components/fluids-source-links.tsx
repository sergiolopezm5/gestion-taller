import { ExternalLink } from 'lucide-react'
import {
  FLUID_SOURCE_LABELS,
  FLUID_SOURCE_URLS,
  type FluidProfileSource,
} from '@/features/vehicleFluids/model/types'

/** Enlaces a los buscadores oficiales de las fuentes indicadas. */
export function FluidsSourceLinks({ sources }: { sources: FluidProfileSource[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {sources.map((source) => (
        <li key={source}>
          <a
            href={FLUID_SOURCE_URLS[source]}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline lg:min-h-0"
          >
            Abrir buscador de {FLUID_SOURCE_LABELS[source]}
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  )
}
