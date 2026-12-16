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

/** El primer producto de cada componente es el recomendado; el resto, alternativas (D-453). */
export type FluidProductRole = 'RECOMMENDED' | 'ALTERNATIVE'

export type FluidProduct = {
  name: string
  note?: string
  /** Id del producto en su fuente (Castrol `id`, TotalEnergies `uid`, slug de IADA). */
  productId?: string
  /** Opcional en el front: los perfiles anteriores a T-0081 no lo traen hasta normalizarse. */
  role?: FluidProductRole
  /**
   * El servidor tiene (o puede descargar) la imagen del bote: se pide a
   * `GET /vehicle-fluids/images/:source/:productId` (T-0084). Nunca llega la URL de origen (D-465).
   */
  imageAvailable?: boolean
}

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

/** Fuentes que el front puede ofrecer; `configured` = tiene sus variables `FLUIDS_*` (T-0081). */
export type FluidProviderStatus = { source: FluidProfileSource; configured: boolean }

export type VehicleFluidsList = {
  enabled: boolean
  profiles: SavedFluidProfile[]
  providers?: FluidProviderStatus[]
}

export type IadaOption = {
  id: string
  label: string
  name: string
  yearFrom?: number
  yearTo?: number
}

/** Categorías del buscador de IADA (D-451): turismos y comerciales ligeros (< 7,5 t). */
export type IadaCategory = 'CARS' | 'LCV'
export const IADA_CATEGORIES: IadaCategory[] = ['CARS', 'LCV']
export const IADA_CATEGORY_LABELS: Record<IadaCategory, string> = {
  CARS: 'Turismos',
  LCV: 'Comerciales < 7,5 t',
}
/** Etiqueta en singular para un candidato. */
export const IADA_CATEGORY_ITEM_LABELS: Record<IadaCategory, string> = {
  CARS: 'Turismo',
  LCV: 'Comercial',
}

export type IadaCandidate = {
  typeId: string
  category: IadaCategory
  label: string
  make: string
  model: string
  type: string
  yearFrom?: number
  yearTo?: number
}

export type IadaPreselect = {
  category: IadaCategory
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

/**
 * Marcas que solo se abren en su web con la matrícula puesta (T-0087, D-477): sus buscadores no
 * se pueden consultar desde el servidor (WAF o antibot). No llaman al backend ni gastan cupo.
 */
export const FLUID_WEB_BRANDS = ['TOTALENERGIES', 'ELF', 'GULF', 'REPSOL', 'PETRONAS'] as const
export type FluidWebBrand = (typeof FLUID_WEB_BRANDS)[number]

export const FLUID_WEB_BRAND_LABELS: Record<FluidWebBrand, string> = {
  TOTALENERGIES: 'TotalEnergies',
  ELF: 'Elf',
  GULF: 'Gulf',
  REPSOL: 'Repsol',
  PETRONAS: 'Petronas',
}

/**
 * Buscador oficial de cada marca con la matrícula (ya normalizada y codificada) en la URL (D-432).
 * Petronas la deja precargada y hay que pulsar «Continuar» (su resultado pide el id de vehículo).
 */
export const FLUID_WEB_PLATE_URLS: Record<FluidWebBrand, (plate: string) => string> = {
  TOTALENERGIES: (m) => `https://lubconsult.totalenergies.com/TOTALSPAIN/plate/${m}?configuration=68`,
  ELF: (m) => `https://lubconsult.totalenergies.com/ELFSPAIN/plate/${m}?configuration=356`,
  GULF: (m) => `https://lubconsult.totalenergies.com/GULFSPAIN/plate/${m}?configuration=355`,
  REPSOL: (m) =>
    `https://lubricants.repsol.com/es/productos/buscador-por-matricula/?licensePlate=${m}&country=ES&vehicleType=car`,
  PETRONAS: (m) =>
    `https://es.pli-petronas.com/es/lubricantes#/spain?searchMode=vrn&searchType=input&inputSearch=${m}`,
}

/**
 * Ficha pública de cada producto en su fuente (T-0085), construida con su `productId`. TotalEnergies
 * no tiene página pública por producto (su ficha técnica está en una API restringida).
 */
export const FLUID_PRODUCT_PAGE_URLS: Record<FluidProfileSource, ((productId: string) => string) | null> = {
  CASTROL: (id) => `${FLUID_SOURCE_URLS.CASTROL}?page=product&id=${encodeURIComponent(id)}`,
  TOTALENERGIES: null,
  IADA: (slug) => `https://www.iada.es/product/${encodeURIComponent(slug)}/`,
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
