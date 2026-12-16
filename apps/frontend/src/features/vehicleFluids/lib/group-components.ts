import { formatDecimal } from '@/shared/lib/format'
import { FLUID_SOURCE_ORDER } from '@/features/vehicleFluids/model/sources'
import {
  FLUID_KIND_LABELS,
  FLUID_KIND_ORDER,
  type FluidComponent,
  type FluidKind,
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
 * Orden de los proveedores dentro de cada tipo (T-0085): el refrigerante empieza por IADA; el resto
 * (aceite de motor incluido) por el orden del registro: Castrol, Motul, Shell, Eni, TotalEnergies e IADA.
 */
const SOURCE_ORDER = FLUID_SOURCE_ORDER
const SOURCE_ORDER_BY_KIND: Partial<Record<FluidKind, FluidProfileSource[]>> = {
  COOLANT: ['IADA', ...FLUID_SOURCE_ORDER.filter((source) => source !== 'IADA')],
}

export function sourceOrder(kind: FluidKind): FluidProfileSource[] {
  return SOURCE_ORDER_BY_KIND[kind] ?? SOURCE_ORDER
}

function bySourceOrder(a: FluidEntry, b: FluidEntry) {
  const order = sourceOrder(a.component.kind)
  return order.indexOf(a.source) - order.indexOf(b.source)
}

/**
 * Une los componentes de todos los perfiles por tipo, en el orden de la tarjeta. Si dos fuentes
 * traen el mismo tipo, salen las dos (cada entrada lleva su fuente), en el orden de proveedores de
 * ese tipo (`sourceOrder`). Los grupos vacíos no salen.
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
    .map((key) => ({
      key,
      label: FLUID_KIND_LABELS[key],
      entries: [...(groups.get(key) ?? [])].sort(bySourceOrder),
    }))
}

export type FluidKindBlock = {
  kind: FluidKind
  /** Etiqueta del componente (solo se muestra en «Otros», donde conviven varios tipos). */
  label: string
  entries: FluidEntry[]
}

/** Las entradas de un grupo por tipo: uno solo en los habituales; en «Otros», uno por tipo. */
export function blocksByKind(group: FluidGroup): FluidKindBlock[] {
  const blocks = new Map<FluidKind, FluidKindBlock>()
  for (const entry of group.entries) {
    const block = blocks.get(entry.component.kind)
    if (block) block.entries.push(entry)
    else blocks.set(entry.component.kind, { kind: entry.component.kind, label: entry.component.label, entries: [entry] })
  }
  return [...blocks.values()]
}

const ENGINE_CODE_NOTE = /^c[oó]digo:\s*(.+)$/i

export type SharedFluidInfo = {
  capacity: string | null
  interval: string | null
  engineCode: string | null
  /** El resto de notas de todos los proveedores, sin repetir. */
  notes: string[]
}

/**
 * Lo común de un tipo de fluido (T-0085): capacidad, cambio y motor salen cada uno del primer
 * proveedor (en su orden) que lo da; el motor, de la nota «Código: X» de Castrol e IADA. Las demás
 * notas se juntan sin repetir. Lo que no da nadie queda en `null`.
 */
export function sharedInfo(entries: FluidEntry[]): SharedFluidInfo {
  const first = (pick: (entry: FluidEntry) => string | null | undefined) => {
    for (const entry of entries) {
      const value = pick(entry)?.trim()
      if (value) return value
    }
    return null
  }
  const notes: string[] = []
  for (const entry of entries) {
    for (const raw of entry.component.notes) {
      const note = raw.trim()
      if (note && !ENGINE_CODE_NOTE.test(note) && !notes.includes(note)) notes.push(note)
    }
  }
  return {
    capacity: first((entry) => entry.component.capacityText),
    interval: first((entry) => entry.component.interval),
    engineCode: first((entry) => {
      for (const note of entry.component.notes) {
        const match = ENGINE_CODE_NOTE.exec(note.trim())
        if (match) return match[1]
      }
      return null
    }),
    notes,
  }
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
