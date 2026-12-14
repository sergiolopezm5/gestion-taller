/** Fuentes que buscan por matrícula; `lookup` y `select` solo aceptan estas. */
export const FLUID_SOURCES = ['CASTROL', 'TOTALENERGIES'] as const;
export type FluidSourceName = (typeof FLUID_SOURCES)[number];
/** Fuentes de un perfil guardado: IADA no busca por matrícula, se cruza o se elige a mano. */
export type FluidProfileSource = FluidSourceName | 'IADA';

export type FluidKind =
  | 'ENGINE_OIL'
  | 'MANUAL_GEARBOX'
  | 'AUTO_GEARBOX'
  | 'COOLANT'
  | 'BRAKE'
  | 'POWER_STEERING'
  | 'AC'
  | 'GREASE'
  | 'OTHER';

export interface FluidProduct {
  name: string;
  note?: string;
}

export interface FluidComponent {
  kind: FluidKind;
  label: string;
  /** Texto para mostrar, con todas las capacidades y su condición. Vacío si no hay dato. */
  capacityText: string;
  /** Aproximado: el límite superior del rango, solo si hay un único volumen. */
  capacityL?: number;
  filterCapacityL?: number;
  notes: string[];
  interval?: string;
  products: FluidProduct[];
}

export interface FluidVariant {
  sourceVehicleId: string;
  make: string;
  model: string;
  type: string;
  yearFrom?: number;
  yearTo?: number;
  kw?: number;
  engineCode?: string;
  label: string;
}

export interface SavedFluidProfile {
  source: FluidProfileSource;
  sourceVehicleId: string;
  vehicleLabel: string;
  fetchedAt: string;
  components: FluidComponent[];
}

/** Forma guardada en `VehicleFluidProfile.data`. */
export interface FluidProfileData {
  v: 1;
  components: FluidComponent[];
}

export type FluidsSourceErrorKind =
  | 'NOT_CONFIGURED'
  | 'AUTH'
  | 'RATE_LIMIT'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'BAD_RESPONSE'
  | 'CAPTCHA';

/** Fallo de una fuente. Nunca lleva datos del cliente ni el cuerpo de la respuesta. */
export class FluidsSourceError extends Error {
  constructor(
    readonly kind: FluidsSourceErrorKind,
    readonly status?: number,
  ) {
    super(`Fuente de fluidos no disponible: ${kind}`);
    this.name = 'FluidsSourceError';
  }
}

export interface FluidsProvider {
  readonly source: FluidSourceName;
  /** `false` si falta alguna variable de entorno: no se hace ninguna llamada de red. */
  isConfigured(): boolean;
  /** Solo se envía la matrícula (normalizada) al tercero. */
  searchByPlate(plate: string): Promise<FluidVariant[]>;
  getProfile(sourceVehicleId: string): Promise<FluidComponent[]>;
}

export const FLUIDS_PROVIDERS = Symbol('FLUIDS_PROVIDERS');
/** Reloj inyectable (ms desde epoch); solo se sustituye en tests. */
export const FLUIDS_NOW = Symbol('FLUIDS_NOW');

export const FLUIDS_LIMITS = {
  /** Operaciones (lookup + select) por taller y hora. */
  PER_TENANT_HOUR: 30,
  HOUR_MS: 60 * 60 * 1000,
  /** Llamadas simultáneas a los terceros, en todo el proceso. */
  MAX_CONCURRENT: 2,
  /** Tiempo máximo de cada llamada a un tercero. */
  TIMEOUT_MS: 8000,
  /** Tiempo que una variante devuelta por `lookup` vale para `select`. */
  VARIANT_TTL_MS: 15 * 60 * 1000,
  /** Catálogo público de IADA (marcas, modelos, tipos) en memoria. */
  IADA_CATALOG_TTL_MS: 6 * 60 * 60 * 1000,
  /** Presupuesto total del cruce automático con IADA. */
  IADA_CROSS_BUDGET_MS: 15_000,
  /** Modelos de IADA de los que se traen tipos en un cruce. */
  IADA_MAX_MODELS: 3,
  MAX_VARIANTS: 20,
} as const;

/** Opción de un selector de IADA (marca, modelo o tipo), ya como texto plano. */
export interface IadaOption {
  id: string;
  /** Texto de la opción, con el sufijo de años si lo trae. */
  label: string;
  /** El texto sin el sufijo de años. */
  name: string;
  yearFrom?: number;
  yearTo?: number;
}

/** Tipo de IADA que puede ser el vehículo; el mecánico elige uno si no es único. */
export interface IadaCandidate {
  typeId: string;
  label: string;
  make: string;
  model: string;
  type: string;
  yearFrom?: number;
  yearTo?: number;
}

/** Marca y modelos de IADA que se sugieren cuando el cruce no es automático. */
export interface IadaPreselect {
  makeId: string;
  make: string;
  models: Array<{
    modelId: string;
    label: string;
    yearFrom?: number;
    yearTo?: number;
  }>;
}

export type IadaCross =
  | { status: 'MATCHED'; profile: SavedFluidProfile }
  | {
      status: 'AMBIGUOUS';
      candidates: IadaCandidate[];
      preselect?: IadaPreselect;
    }
  | { status: 'NONE'; preselect?: IadaPreselect }
  | { status: 'UNAVAILABLE' };
