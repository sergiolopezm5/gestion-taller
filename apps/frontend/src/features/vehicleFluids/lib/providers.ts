import {
  FLUID_PRODUCT_PAGE_URLS,
  FLUID_SOURCE_LABELS,
  type FluidProfileSource,
  type FluidProviderStatus,
  type SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'

const ALL_PROVIDERS: FluidProfileSource[] = ['CASTROL', 'TOTALENERGIES', 'IADA']

/** Proveedores con sus variables `FLUIDS_*` (todos si el backend aún no lo dice). */
export function configuredSources(providers?: FluidProviderStatus[]): FluidProfileSource[] {
  if (!providers) return ALL_PROVIDERS
  return ALL_PROVIDERS.filter((source) => providers.some((p) => p.source === source && p.configured))
}

function joinNames(sources: FluidProfileSource[]) {
  const names = sources.map((source) => FLUID_SOURCE_LABELS[source])
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : (names[0] ?? '')
}

/** Qué recibe cada proveedor: Castrol y TotalEnergies, solo la matrícula; IADA, nada (se elige el vehículo). */
export function providerPrivacyNote(sources: FluidProfileSource[]) {
  const byPlate = sources.filter((source) => source !== 'IADA')
  const parts: string[] = []
  if (byPlate.length > 0) parts.push(`${joinNames(byPlate)} ${byPlate.length > 1 ? 'reciben' : 'recibe'} solo la matrícula.`)
  if (sources.includes('IADA')) parts.push('En IADA eliges tú el vehículo; no recibe la matrícula.')
  return parts.join(' ')
}

/** URL de la ficha del producto en su fuente, o `null` si no tiene id o la fuente no la ofrece. */
export function productPageUrl(source: FluidProfileSource, productId: string | undefined): string | null {
  const build = FLUID_PRODUCT_PAGE_URLS[source]
  return build && productId ? build(productId) : null
}

/**
 * Identificación del vehículo para la cabecera: la de la consulta por matrícula (Castrol o
 * TotalEnergies) si la hay, que es la más fiel; si solo hay IADA (vehículo elegido a mano), la suya.
 */
export function primaryVehicleLabel(profiles: SavedFluidProfile[]): string | null {
  const byPlate = profiles.find((profile) => profile.source !== 'IADA')
  return (byPlate ?? profiles[0])?.vehicleLabel ?? null
}

/** Fuente y fecha de cada perfil (una vez por fuente). */
export function consultedBySource(profiles: SavedFluidProfile[]) {
  const bySource = new Map<FluidProfileSource, string>()
  for (const profile of profiles) bySource.set(profile.source, profile.fetchedAt)
  return [...bySource.entries()]
}
