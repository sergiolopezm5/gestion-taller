import { normalizeFluidPlate } from '@/features/vehicleFluids/lib/plate'
import { FLUID_SOURCE_ORDER, FLUID_SOURCE_REGISTRY } from '@/features/vehicleFluids/model/sources'
import {
  FLUID_SOURCE_LABELS,
  FLUID_WEB_PLATE_URLS,
  type FluidProfileSource,
  type FluidWebBrand,
  type FluidProviderStatus,
  type SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'

/**
 * Fuentes que se pueden consultar desde la app. TotalEnergies ya no (T-0087, D-478): su WAF bloquea
 * al servidor (D-472) y se abre en su web con la matrícula; sus perfiles guardados se siguen viendo.
 */
const DATA_PROVIDERS: FluidProfileSource[] = FLUID_SOURCE_ORDER.filter(
  (source) => FLUID_SOURCE_REGISTRY[source].consultable,
)

/** Proveedores con sus variables `FLUIDS_*` (todos si el backend aún no lo dice). */
export function configuredSources(providers?: FluidProviderStatus[]): FluidProfileSource[] {
  if (!providers) return DATA_PROVIDERS
  return DATA_PROVIDERS.filter((source) => providers.some((p) => p.source === source && p.configured))
}

/** Buscador oficial de `brand` con la matrícula normalizada y codificada en la URL. */
export function webLookupUrl(brand: FluidWebBrand, rawPlate: string): string {
  return FLUID_WEB_PLATE_URLS[brand](encodeURIComponent(normalizeFluidPlate(rawPlate)))
}

function joinNames(sources: FluidProfileSource[]) {
  const names = sources.map((source) => FLUID_SOURCE_LABELS[source])
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : (names[0] ?? '')
}

/**
 * Qué recibe cada proveedor: los de matrícula, solo la matrícula; IADA, nada (se elige el vehículo).
 * Motul reutiliza el vehículo ya consultado en Castrol sin volver a enviarla; Eni identifica el
 * vehículo vía Castrol y solo recibe su identificador.
 */
export function providerPrivacyNote(sources: FluidProfileSource[]) {
  const byPlate = sources.filter((source) => FLUID_SOURCE_REGISTRY[source].sendsPlate)
  const parts: string[] = []
  if (byPlate.length > 0) parts.push(`${joinNames(byPlate)} ${byPlate.length > 1 ? 'reciben' : 'recibe'} solo la matrícula.`)
  if (sources.includes('MOTUL')) {
    parts.push('Motul reutiliza el vehículo ya consultado en Castrol sin volver a enviar la matrícula.')
  }
  if (sources.includes('ENI')) {
    parts.push('Al consultar Eni, la matrícula puede enviarse a Castrol para identificar el vehículo; a Eni solo llega su identificador.')
  }
  if (sources.includes('IADA')) parts.push('En IADA eliges tú el vehículo; no recibe la matrícula.')
  return parts.join(' ')
}

/** URL de la ficha del producto en su fuente, o `null` si no tiene id o la fuente no la ofrece. */
export function productPageUrl(source: FluidProfileSource, productId: string | undefined): string | null {
  const build = FLUID_SOURCE_REGISTRY[source].productPageUrl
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
