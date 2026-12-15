import {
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

/** Fuente y fecha de cada perfil (una vez por fuente). */
export function consultedBySource(profiles: SavedFluidProfile[]) {
  const bySource = new Map<FluidProfileSource, string>()
  for (const profile of profiles) bySource.set(profile.source, profile.fetchedAt)
  return [...bySource.entries()]
}
