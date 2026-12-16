import { FLUID_SOURCES, FluidSourceName } from './fluid-sources';

export { FLUID_SOURCES };
export type { FluidSourceName };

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

/** El primer producto de cada componente es el recomendado; el resto, alternativas (D-453). */
export type FluidProductRole = 'RECOMMENDED' | 'ALTERNATIVE';

export interface FluidProduct {
  name: string;
  note?: string;
  /** Id del producto en su fuente: Castrol `id`, TotalEnergies `uid`, IADA el slug de su página. */
  productId?: string;
  role: FluidProductRole;
  /** URL https de la imagen que da la fuente (solo texto validado; nunca se descarga aquí). */
  imageUrl?: string;
  /**
   * El mismo producto puede repetirse con otra condición (nota): Shell da el refrigerante con
   * varias mezclas (T-0091). Con esta marca, los repetidos se comparan por nombre y nota.
   */
  byCondition?: boolean;
}

/** Producto tal como lo entrega un proveedor, antes de `finalizeComponents` (que pone el rol). */
export type RawFluidProduct = Omit<FluidProduct, 'role'> & {
  role?: FluidProductRole;
};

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

/** Componente tal como lo entrega un proveedor, antes de `finalizeComponents`. */
export type RawFluidComponent = Omit<FluidComponent, 'products'> & {
  products: RawFluidProduct[];
};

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

/**
 * Producto tal como lo ve el cliente: sin `imageUrl` (la URL de tercero no sale del servidor,
 * SEC-55) y con `imageAvailable`, que dice si el front puede pedir la imagen del bote (T-0084).
 */
export type FluidProductView = Omit<
  FluidProduct,
  'imageUrl' | 'byCondition'
> & {
  imageAvailable: boolean;
};

export type FluidComponentView = Omit<FluidComponent, 'products'> & {
  products: FluidProductView[];
};

export interface SavedFluidProfile {
  source: FluidProfileSource;
  sourceVehicleId: string;
  vehicleLabel: string;
  fetchedAt: string;
  components: FluidComponentView[];
}

/**
 * Forma guardada en `VehicleFluidProfile.data`. `v: 1` (antes de T-0081) no tiene rol, id ni
 * imagen en los productos: se sigue leyendo y se normaliza al leer, sin migración (D-453).
 */
export interface FluidProfileData {
  v: 2;
  components: FluidComponent[];
}

/** Fuentes que el front puede ofrecer; `configured` = tiene sus variables `FLUIDS_*`. */
export interface FluidProviderStatus {
  source: FluidProfileSource;
  configured: boolean;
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
  /**
   * `true` si la fuente se ha negado a buscar por matrícula (límite diario) y está en
   * enfriamiento: `lookup` ni gasta cupo ni llama. Opcional; sin él, nunca está bloqueada.
   */
  plateSearchBlocked?(): boolean;
  /**
   * `true` si la fuente se ha negado a dar perfiles (403/429) y está en enfriamiento: `select` y
   * la reutilización de vehículo devuelven `UNAVAILABLE` sin gastar cupo. Opcional.
   */
  profileBlocked?(): boolean;
  /** Solo se envía la matrícula (normalizada) al tercero. */
  searchByPlate(plate: string): Promise<FluidVariant[]>;
  getProfile(sourceVehicleId: string): Promise<FluidComponent[]>;
}

export const FLUIDS_PROVIDERS = Symbol('FLUIDS_PROVIDERS');
/** Reloj inyectable (ms desde epoch); solo se sustituye en tests. */
export const FLUIDS_NOW = Symbol('FLUIDS_NOW');

/** Transporte (`request`, `lookup`) de las descargas de imágenes; solo se sustituye en tests. */
export const FLUIDS_IMAGE_DEPS = Symbol('FLUIDS_IMAGE_DEPS');

export const FLUIDS_LIMITS = {
  /** Operaciones (lookup + select) por taller y hora. */
  PER_TENANT_HOUR: 30,
  HOUR_MS: 60 * 60 * 1000,
  DAY_MS: 24 * 60 * 60 * 1000,
  /** Llamadas simultáneas a los terceros, en todo el proceso. */
  MAX_CONCURRENT: 2,
  /** Llamadas activas por taller (el resto espera en su cola). */
  MAX_CONCURRENT_PER_TENANT: 1,
  /** Entradas en cola por taller; con la cola llena, `UNAVAILABLE` sin esperar. */
  MAX_QUEUE_PER_TENANT: 3,
  /** Espera máxima en cola; al vencer, `TIMEOUT`. */
  QUEUE_WAIT_MS: 10_000,
  /** Tiempo máximo de cada llamada a un tercero (petición y lectura del cuerpo). */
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
  /** Descargas nuevas de imágenes por taller y hora (servir lo ya guardado no cuenta). */
  IMAGES_PER_TENANT_HOUR: 60,
  /** Tope del fichero descargado de la fuente. */
  IMAGE_MAX_BYTES: 1024 * 1024,
  /** Una imagen `MISSING` (fallo definitivo) no se vuelve a pedir hasta pasado este tiempo. */
  IMAGE_MISSING_RETRY_MS: 7 * 24 * 60 * 60 * 1000,
  /** Tras un fallo transitorio (red, 429, 5xx) no se repite la descarga durante este tiempo. */
  IMAGE_TRANSIENT_COOLDOWN_MS: 15 * 60 * 1000,
  /** Descargas de imágenes a la vez (semáforo propio: no ocupan los huecos de lookup/select). */
  IMAGE_MAX_CONCURRENT: 1,
  /** Descargas de imágenes esperando hueco; con la cola llena, 404 sin gastar cupo. */
  IMAGE_MAX_QUEUE: 8,
  /** Lado máximo de la imagen guardada, en px. */
  IMAGE_MAX_SIDE: 512,
} as const;

/**
 * Categorías del buscador de IADA (`params[CategoryID]`). Comprobado el 2026-12-15 con
 * `order=get_categories`: 1 «Automóviles», 2 «Vehículos comerciales ligeros (< 7,5t)» (furgonetas,
 * p. ej. Renault Master y Kangoo), 3 camiones (fuera de alcance). Los ids de marca, modelo y tipo
 * son distintos en cada categoría (D-451, D-454).
 */
export const IADA_CATEGORY_IDS = { CARS: '1', LCV: '2' } as const;
export type IadaCategory = keyof typeof IADA_CATEGORY_IDS;
export const IADA_CATEGORIES = Object.keys(IADA_CATEGORY_IDS) as IadaCategory[];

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
  category: IadaCategory;
  label: string;
  make: string;
  model: string;
  type: string;
  yearFrom?: number;
  yearTo?: number;
}

/** Marca y modelos de IADA que se sugieren cuando el cruce no es automático. */
export interface IadaPreselect {
  category: IadaCategory;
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
  | { status: 'UNAVAILABLE' }
  /** El vehículo se reutilizó de otra fuente ya guardada: no hay cruce que hacer. */
  | { status: 'SKIPPED' };
