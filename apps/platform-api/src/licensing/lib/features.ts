import { FEATURES } from '../../contract/dto/enums';

/**
 * Catálogo de features. La ÚNICA fuente es `FEATURES` (contrato v1, `contract/dto/enums.ts`):
 * aquí solo se reexporta y se calcula encima. Un test comprueba que coincide con el esquema JSON
 * del estado deseado y con los planes que siembra la migración.
 */
export { FEATURES };
export type Feature = (typeof FEATURES)[number];

export type FeatureSource = 'plan' | 'override';
export type EffectiveFeatures = Record<
  Feature,
  { value: boolean; source: FeatureSource }
>;
export type FeatureOverrides = Partial<Record<Feature, boolean>>;

const isFeature = (key: string): key is Feature =>
  (FEATURES as readonly string[]).includes(key);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Features efectivas: las del plan con las sobrescrituras encima. Siempre devuelve TODAS las
 * claves del catálogo. En lo ya guardado se ignora lo desconocido (una feature retirada del
 * catálogo no rompe el cálculo) y lo que no sea booleano.
 */
export function effectiveFeatures(
  planFeatures: readonly string[] | null | undefined,
  overrides: unknown,
): EffectiveFeatures {
  const inPlan = new Set(planFeatures ?? []);
  const raw = isPlainObject(overrides) ? overrides : {};
  return Object.fromEntries(
    FEATURES.map((feature) => {
      const override = Object.prototype.hasOwnProperty.call(raw, feature)
        ? raw[feature]
        : undefined;
      return typeof override === 'boolean'
        ? [feature, { value: override, source: 'override' }]
        : [feature, { value: inPlan.has(feature), source: 'plan' }];
    }),
  ) as EffectiveFeatures;
}

/** Lo que va firmado en el estado deseado: `{ feature: boolean }` con todas las claves. */
export function toSignedFeatures(
  planFeatures: readonly string[] | null | undefined,
  overrides: unknown,
): Record<Feature, boolean> {
  const effective = effectiveFeatures(planFeatures, overrides);
  return Object.fromEntries(
    FEATURES.map((feature) => [feature, effective[feature].value]),
  ) as Record<Feature, boolean>;
}

export type OverridesCheck =
  { ok: true; value: FeatureOverrides } | { ok: false; error: string };

/** Valida las sobrescrituras al guardar: objeto, claves del catálogo y valores booleanos. */
export function validateOverrides(input: unknown): OverridesCheck {
  if (!isPlainObject(input)) {
    return {
      ok: false,
      error: 'featureOverrides debe ser un objeto { feature: true|false }.',
    };
  }
  const value: FeatureOverrides = {};
  for (const key of Object.keys(input)) {
    if (!isFeature(key)) {
      return {
        ok: false,
        error: `La feature "${key.slice(0, 40)}" no existe en el catálogo.`,
      };
    }
    const item = input[key];
    if (typeof item !== 'boolean') {
      return {
        ok: false,
        error: `La sobrescritura de "${key}" debe ser true o false.`,
      };
    }
    value[key] = item;
  }
  return { ok: true, value };
}
