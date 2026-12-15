import { formatDecimal } from '@/shared/lib/format'
import {
  FLUID_KIND_LABELS,
  FLUID_KIND_ORDER,
  type FluidComponent,
  type FluidProduct,
  type FluidProfileSource,
  type SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'

export type FluidEntry = {
  source: FluidProfileSource
  fetchedAt: string
  component: FluidComponent
}

export type FluidGroup = {
  /** `kind` de los seis habituales, o `OTHERS`. */
  key: (typeof FLUID_KIND_ORDER)[number] | 'OTHERS'
  label: string
  entries: FluidEntry[]
}

/**
 * Une los componentes de todos los perfiles por tipo, en el orden de la tarjeta. Si dos fuentes
 * traen el mismo tipo, salen las dos (cada entrada lleva su fuente). Los grupos vacíos no salen.
 */
export function groupComponents(profiles: SavedFluidProfile[]): FluidGroup[] {
  const groups = new Map<FluidGroup['key'], FluidEntry[]>()
  for (const profile of profiles) {
    for (const component of profile.components) {
      const key: FluidGroup['key'] = (FLUID_KIND_ORDER as readonly string[]).includes(component.kind)
        ? (component.kind as FluidGroup['key'])
        : 'OTHERS'
      const list = groups.get(key) ?? []
      list.push({ source: profile.source, fetchedAt: profile.fetchedAt, component })
      groups.set(key, list)
    }
  }
  return [...FLUID_KIND_ORDER, 'OTHERS' as const]
    .filter((key) => groups.has(key))
    .map((key) => ({ key, label: FLUID_KIND_LABELS[key], entries: groups.get(key) ?? [] }))
}

/**
 * Recomendado y alternativas de un componente (D-449): el de `role` «RECOMMENDED» o, si ninguno
 * lo trae, el primero; el resto, alternativas en su orden. Sin productos, `recommended` es `null`.
 */
export function splitProducts(products: FluidProduct[]): {
  recommended: FluidProduct | null
  alternatives: FluidProduct[]
} {
  if (products.length === 0) return { recommended: null, alternatives: [] }
  const index = Math.max(0, products.findIndex((product) => product.role === 'RECOMMENDED'))
  return { recommended: products[index], alternatives: products.filter((_, i) => i !== index) }
}

const VISCOSITY = /\b\d{1,2}W-?\d{2}\b/i

/** Resumen de la cabecera plegada: «Aceite 5W-30 · 4,3 L». `null` si no hay perfiles. */
export function summarizeProfiles(profiles: SavedFluidProfile[]): string | null {
  if (profiles.length === 0) return null
  const oil = groupComponents(profiles).find((group) => group.key === 'ENGINE_OIL')?.entries[0]?.component
  if (!oil) return 'Perfil guardado'
  const haystack = [...oil.products.map((product) => product.name), oil.label, oil.capacityText]
  const viscosity = haystack.map((text) => VISCOSITY.exec(text)?.[0]).find(Boolean)
  const capacity = oil.capacityL != null ? `${formatDecimal(oil.capacityL, 1)} L` : oil.capacityText
  return ['Aceite' + (viscosity ? ` ${viscosity.toUpperCase()}` : ''), capacity].filter(Boolean).join(' · ')
}
