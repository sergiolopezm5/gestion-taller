/** Contrato de `apps/backend/src/vehicle-fluids` (copia de solo lectura de sus tipos públicos). */

export type FluidSourceName = 'CASTROL' | 'TOTALENERGIES'
export type FluidProfileSource = FluidSourceName | 'IADA'

export type FluidKind =
  | 'ENGINE_OIL'
  | 'MANUAL_GEARBOX'
  | 'AUTO_GEARBOX'
  | 'COOLANT'
  | 'BRAKE'
  | 'POWER_STEERING'
  | 'AC'
  | 'GREASE'
  | 'OTHER'

export type FluidProduct = { name: string; note?: string }

export type FluidComponent = {
  kind: FluidKind
  label: string
  capacityText: string
  capacityL?: number
  filterCapacityL?: number
  notes: string[]
  interval?: string
  products: FluidProduct[]
}

export type FluidVariant = {
  sourceVehicleId: string
  make: string
  model: string
  type: string
  yearFrom?: number
  yearTo?: number
  kw?: number
  engineCode?: string
  label: string
}

export type SavedFluidProfile = {
  source: FluidProfileSource
  sourceVehicleId: string
  vehicleLabel: string
  fetchedAt: string
  components: FluidComponent[]
}

export type VehicleFluidsList = { enabled: boolean; profiles: SavedFluidProfile[] }

export type IadaOption = {
  id: string
  label: string
  name: string
  yearFrom?: number
  yearTo?: number
}

export type IadaCandidate = {
  typeId: string
  label: string
  make: string
  model: string
  type: string
  yearFrom?: number
  yearTo?: number
}

export type IadaPreselect = {
  makeId: string
  make: string
  models: Array<{ modelId: string; label: string; yearFrom?: number; yearTo?: number }>
}

export type IadaCross =
  | { status: 'MATCHED'; profile: SavedFluidProfile }
  | { status: 'AMBIGUOUS'; candidates: IadaCandidate[]; preselect?: IadaPreselect }
  | { status: 'NONE'; preselect?: IadaPreselect }
  | { status: 'UNAVAILABLE' }

export type LookupResult =
  | { status: 'OK'; source: FluidSourceName; variants: FluidVariant[] }
  | { status: 'NOT_FOUND' | 'UNAVAILABLE'; tried: FluidSourceName[] }
  | { status: 'DISABLED' }

export type SelectResult =
  | { status: 'OK'; profile: SavedFluidProfile; iada: IadaCross }
  | { status: 'UNAVAILABLE' | 'DISABLED' }

export type IadaListResult = {
  status: 'OK' | 'UNAVAILABLE' | 'DISABLED'
  items?: IadaOption[]
}

export type IadaSelectResult =
  | { status: 'OK'; profile: SavedFluidProfile }
  | { status: 'UNAVAILABLE' | 'DISABLED' }

export const FLUID_SOURCE_LABELS: Record<FluidProfileSource, string> = {
  CASTROL: 'Castrol',
  TOTALENERGIES: 'TotalEnergies',
  IADA: 'IADA',
}

/** Buscadores oficiales (páginas públicas de terceros, iguales en SaaS y en instalaciones dedicadas). */
export const FLUID_SOURCE_URLS: Record<FluidProfileSource, string> = {
  CASTROL: 'https://www.castrol.com/es_es/spain/home/product-finder.html',
  TOTALENERGIES:
    'https://services.totalenergies.es/nuestros-productos/gamas-de-aceites-y-lubricantes/que-aceite-lleva-mi-vehiculo/aceite-motor-TotalEnergies',
  IADA: 'https://www.iada.es/buscador-de-lubricantes/',
}

/** Orden de las filas; todo lo que no esté aquí va en «Otros». */
export const FLUID_KIND_ORDER = [
  'ENGINE_OIL',
  'COOLANT',
  'MANUAL_GEARBOX',
  'AUTO_GEARBOX',
  'BRAKE',
  'POWER_STEERING',
] as const

export const FLUID_KIND_LABELS: Record<(typeof FLUID_KIND_ORDER)[number] | 'OTHERS', string> = {
  ENGINE_OIL: 'Aceite de motor',
  COOLANT: 'Refrigerante',
  MANUAL_GEARBOX: 'Caja manual',
  AUTO_GEARBOX: 'Caja automática',
  BRAKE: 'Líquido de frenos',
  POWER_STEERING: 'Dirección',
  OTHERS: 'Otros',
}
