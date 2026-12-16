/**
 * Registro único de las fuentes que buscan por matrícula (T-0088). De aquí salen la lista que
 * aceptan `lookup` y `select`, la de imágenes, el orden de `providerStatus` y el cruce con IADA.
 * Dar de alta una fuente es una entrada aquí, su proveedor y su clase en `FLUIDS_PROVIDER_CLASSES`.
 * No importa nada del módulo: así `fluid-profile.types.ts` puede reexportar sin ciclos.
 */
export interface FluidSourceDef {
  source: string;
  /**
   * `true`: `lookup` sin `source` la prueba, por orden. `false`: solo se consulta a petición (no
   * gasta su cupo ni su límite diario).
   */
  cascade: boolean;
  /**
   * Cruce con IADA tras guardar el perfil: `MATCH` busca el tipo por nombre (nombres de Olyslager);
   * `PRESELECT` solo sugiere marca y modelos.
   */
  iadaCross: 'MATCH' | 'PRESELECT';
  /**
   * Fuentes (en orden) cuyo perfil guardado de la matrícula sirve como vehículo de esta, sin buscar
   * por matrícula en ella (los ids de Motul son los de Castrol).
   */
  reuseVehicleIdFrom?: readonly string[];
  /**
   * Fuente que busca la matrícula en su lugar cuando no hay vehículo reutilizable: la matrícula
   * nunca llega a esta fuente, solo el id del vehículo (Eni delega en Castrol, D-495). Sin él,
   * busca la propia fuente.
   */
  plateSearchVia?: string;
  /**
   * Búsquedas por matrícula que un taller puede hacer a esta fuente en 24 h (ventana deslizante,
   * en memoria). La fuente tiene un límite diario por IP compartido por todos los talleres: sin
   * este tope uno solo podría agotarlo. Reutilizar un vehículo guardado no cuenta.
   */
  plateSearchesPerTenantDay?: number;
  /**
   * Fichas (`select`) que un taller puede pedir a esta fuente en 24 h (ventana deslizante, en
   * memoria). Reutilizar un perfil guardado no cuenta hasta que se pide la ficha. `lookup` solo
   * comprueba que queda cupo, para no buscar en otra fuente una ficha que no se podrá pedir.
   */
  profilesPerTenantDay?: number;
}

export const FLUID_SOURCE_DEFS = [
  { source: 'CASTROL', cascade: true, iadaCross: 'MATCH' },
  { source: 'TOTALENERGIES', cascade: true, iadaCross: 'PRESELECT' },
  {
    source: 'MOTUL',
    cascade: false,
    iadaCross: 'MATCH',
    reuseVehicleIdFrom: ['MOTUL', 'CASTROL'],
    plateSearchesPerTenantDay: 20,
  },
  // Shell (T-0089): ids de OATS, no los de Castrol (sin `reuseVehicleIdFrom`); sin límite diario
  // conocido (sin `plateSearchesPerTenantDay`: solo D-474 y D-419); no usa nombres de Olyslager.
  { source: 'SHELL', cascade: false, iadaCross: 'PRESELECT' },
  // Eni (T-0090): su API no busca por matrícula (pide reCAPTCHA), solo por id de vehículo, que es
  // el de Castrol y Motul. Sin perfil que reutilizar, la matrícula se busca en Castrol.
  {
    source: 'ENI',
    cascade: false,
    iadaCross: 'MATCH',
    reuseVehicleIdFrom: ['ENI', 'CASTROL', 'MOTUL'],
    plateSearchVia: 'CASTROL',
    profilesPerTenantDay: 20,
  },
] as const satisfies readonly FluidSourceDef[];

/** Fuentes que buscan por matrícula. */
export type FluidSourceName = (typeof FLUID_SOURCE_DEFS)[number]['source'];

/** En el orden del registro; `lookup` y `select` solo aceptan estas. */
export const FLUID_SOURCES: readonly FluidSourceName[] = FLUID_SOURCE_DEFS.map(
  (def) => def.source,
);

/** Fuentes de las que puede haber imagen guardada (T-0084): las anteriores e IADA. */
export const FLUID_IMAGE_SOURCES: readonly (FluidSourceName | 'IADA')[] = [
  ...FLUID_SOURCES,
  'IADA',
];

export interface ResolvedFluidSourceDef {
  source: FluidSourceName;
  cascade: boolean;
  iadaCross: 'MATCH' | 'PRESELECT';
  reuseVehicleIdFrom: readonly FluidSourceName[];
  plateSearchVia?: FluidSourceName;
  plateSearchesPerTenantDay?: number;
  profilesPerTenantDay?: number;
}

export function fluidSourceDef(
  source: FluidSourceName,
): ResolvedFluidSourceDef {
  const def: FluidSourceDef | undefined = FLUID_SOURCE_DEFS.find(
    (d) => d.source === source,
  );
  return {
    source,
    cascade: def?.cascade ?? false,
    iadaCross: def?.iadaCross ?? 'MATCH',
    reuseVehicleIdFrom: (def?.reuseVehicleIdFrom ??
      []) as readonly FluidSourceName[],
    plateSearchVia: def?.plateSearchVia as FluidSourceName | undefined,
    plateSearchesPerTenantDay: def?.plateSearchesPerTenantDay,
    profilesPerTenantDay: def?.profilesPerTenantDay,
  };
}
