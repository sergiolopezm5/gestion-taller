import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidComponent,
  FluidsProvider,
  FluidsSourceError,
  FluidVariant,
  RawFluidComponent,
  RawFluidProduct,
} from '../lib/fluid-profile.types';
import {
  fetchJson,
  fetchText,
  fluidsUserAgent,
  readBaseUrl,
} from '../lib/fetch-json';
import { reviveFlatted } from '../lib/flatted';
import { arr, expectArray, expectRecord, isRecord, str } from '../lib/guards';
import { upperBound } from '../lib/capacity';
import { classifyFluidKind } from '../lib/fluid-kind';
import { safeProductId } from '../lib/product';
import { cleanText, finalizeComponents } from '../lib/text';

/**
 * Textos ya limpiados durante la normalización de una respuesta. El «flatted» repite nodos, así
 * que un mismo texto puede llegar miles de veces: se limpia una vez por respuesta (SEC-62). La
 * normalización es síncrona, así que el memo no se mezcla entre peticiones.
 */
let textMemo: Map<string, string> | undefined;

function text(value: unknown): string {
  if (typeof value !== 'string') return '';
  const hit = textMemo?.get(value);
  if (hit !== undefined) return hit;
  const clean = cleanText(value);
  textMemo?.set(value, clean);
  return clean;
}

function withTextMemo<T>(fn: () => T): T {
  textMemo = new Map();
  try {
    return fn();
  } finally {
    textMemo = undefined;
  }
}

/** Tras un 403 o 429 en la búsqueda por matrícula (límite diario) no se vuelve a llamar. */
export const MOTUL_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const MAX_ALTERNATES = 5;
const VEHICLE_ID = /^\d{1,12}$/;

/** JSON de `<script id="__NEXT_DATA__">`, con indexOf (una regex se dispara con muchas aperturas). */
function extractNextData(html: string): string | undefined {
  const marker = html.indexOf('id="__NEXT_DATA__"');
  if (marker < 0) return undefined;
  const open = html.indexOf('>', marker);
  if (open < 0) return undefined;
  const close = html.indexOf('</script>', open + 1);
  if (close < 0) return undefined;
  return html.slice(open + 1, close);
}
/** Topes de lectura: el grafo «flatted» puede repetir nodos, así que se corta antes de recorrer. */
const MAX_COMPONENTS = 60;
const MAX_CAPACITIES = 10;
const MAX_RECOMMENDATIONS = 20;
const MAX_CONDITIONS = 20;
const MAX_COMMENTS = 10;
const ALL_CLIMATE = /^todo\s+clima$/i;

/** `type` trae la potencia entre paréntesis: «A5 50 TDI quattro (210 kW)». */
function kwFromType(type: string): number | undefined {
  const match = /\((\d+(?:[.,]\d+)?)\s*kW\)/i.exec(type);
  return match ? Number(match[1].replace(',', '.')) : undefined;
}

function year(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(str(value));
  return Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : undefined;
}

function yearsLabel(from?: number, to?: number): string {
  if (from && to) return ` (${from}-${to})`;
  if (from) return ` (${from}-)`;
  return '';
}

function normalizeVariant(raw: unknown): FluidVariant {
  const item = expectRecord(raw);
  const rawId = typeof item.id === 'number' ? String(item.id) : str(item.id);
  const make = text(item.brand);
  const type = text(item.type);
  if (!rawId || !VEHICLE_ID.test(rawId) || !make || !type)
    throw new FluidsSourceError('BAD_RESPONSE');
  const yearFrom = year(item.startYear);
  const yearTo = year(item.endYear);
  const variant: FluidVariant = {
    sourceVehicleId: rawId,
    make,
    model: text(item.model),
    type,
    label: `${make} ${type}${yearsLabel(yearFrom, yearTo)}`,
  };
  if (yearFrom !== undefined) variant.yearFrom = yearFrom;
  if (yearTo !== undefined) variant.yearTo = yearTo;
  const kw = kwFromType(type);
  if (kw !== undefined) variant.kw = kw;
  return variant;
}

/** «3,8 litro» -> «3,8 L»; otras unidades se dejan. */
function capacityValue(value: string): string {
  return value.replace(/\s*litros?\b/i, ' L').trim();
}

function normalizeProduct(raw: unknown): RawFluidProduct | null {
  if (!isRecord(raw)) return null;
  const name = text(raw.name);
  if (!name) return null;
  // Sin `emg` válido no es un producto: Motul rellena los componentes sin recomendación con
  // «No se han encontrado los productos» y `emg` vacío. El componente se queda por su capacidad.
  const productId = safeProductId(raw.emg);
  if (!productId) return null;
  const temperature = text(raw.temperatureName);
  return {
    name,
    productId,
    ...(typeof raw.pictureUrl === 'string' ? { imageUrl: raw.pictureUrl } : {}),
    ...(temperature && !ALL_CLIMATE.test(temperature)
      ? { note: temperature }
      : {}),
  };
}

function defaultLabel(options: unknown): string | undefined {
  const found = arr(options)
    .slice(0, MAX_CONDITIONS)
    .filter(isRecord)
    .find((o) => o.default === true);
  return found ? text(found.label) || undefined : undefined;
}

/**
 * Recomendación de las condiciones por defecto (uso y kilometraje); si ninguna casa, la primera.
 * Una condición sin valor por defecto no filtra.
 */
function pickRecommendation(
  recommendations: Record<string, unknown>[],
  usage: string | undefined,
  mileage: string | undefined,
): Record<string, unknown> | undefined {
  const matches = (rec: Record<string, unknown>) => {
    const conditions = isRecord(rec.conditions) ? rec.conditions : {};
    return (
      (usage === undefined || text(conditions.usage) === usage) &&
      (mileage === undefined || text(conditions.mileage) === mileage)
    );
  };
  return recommendations.find(matches) ?? recommendations[0];
}

function normalizeComponent(
  raw: unknown,
  mileage: string | undefined,
): RawFluidComponent | null {
  if (!isRecord(raw)) return null;
  const category = isRecord(raw.category) ? raw.category : {};
  const label = text(category.name);
  if (!label) return null;

  const volumes = arr(raw.capacities)
    .slice(0, MAX_CAPACITIES)
    .filter(isRecord)
    .map((c) => text(c.value))
    .filter(Boolean)
    .map(capacityValue);
  const capacityText = volumes.join('; ');
  const capacityL =
    volumes.length === 1
      ? upperBound(volumes[0].replace(/\s*L$/, ''))
      : undefined;

  const conditions = isRecord(raw.conditions) ? raw.conditions : {};
  const usageOptions = arr(conditions.usage)
    .slice(0, MAX_CONDITIONS)
    .filter(isRecord);
  const defaultUsage = usageOptions.find((u) => u.default === true);
  const recommendation = pickRecommendation(
    arr(raw.recommendations).slice(0, MAX_RECOMMENDATIONS).filter(isRecord),
    defaultLabel(usageOptions),
    mileage,
  );

  // El primero es el recomendado: `finalizeComponents` le da el rol por la posición (D-453).
  const products: RawFluidProduct[] = [];
  if (recommendation) {
    for (const item of arr(recommendation.products).slice(
      0,
      1 + MAX_ALTERNATES,
    )) {
      const product = normalizeProduct(item);
      if (product) products.push(product);
      if (products.length >= 1 + MAX_ALTERNATES) break;
    }
  }

  const interval = defaultUsage
    ? arr(defaultUsage.comments)
        .slice(0, MAX_COMMENTS)
        .filter(isRecord)
        .map((c) => text(c.label))
        .filter(Boolean)
        .join('; ')
    : '';

  // Sin capacidad ni productos no hay nada que enseñar.
  if (!capacityText && products.length === 0) return null;

  const code = text(category.code);
  return {
    kind: classifyFluidKind(label),
    label,
    capacityText,
    ...(capacityL !== undefined ? { capacityL } : {}),
    notes: code ? [`Código: ${code}`] : [],
    ...(interval ? { interval } : {}),
    products,
  };
}

@Injectable()
export class MotulFluidsProvider implements FluidsProvider {
  readonly source = 'MOTUL' as const;
  /** Hasta cuándo no se busca por matrícula (límite diario de Motul); en memoria. */
  private cooldownUntil = 0;

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private gatewayUrl() {
    return readBaseUrl(process.env.FLUIDS_MOTUL_GATEWAY_URL);
  }

  private siteUrl() {
    return readBaseUrl(process.env.FLUIDS_MOTUL_SITE_URL);
  }

  isConfigured(): boolean {
    return this.gatewayUrl() !== undefined && this.siteUrl() !== undefined;
  }

  plateSearchBlocked(): boolean {
    return this.now() < this.cooldownUntil;
  }

  private headers(accept: string): Record<string, string> {
    return { Accept: accept, 'User-Agent': fluidsUserAgent() };
  }

  async searchByPlate(plate: string): Promise<FluidVariant[]> {
    const gateway = this.gatewayUrl();
    if (!gateway || !this.siteUrl())
      throw new FluidsSourceError('NOT_CONFIGURED');
    if (this.plateSearchBlocked()) throw new FluidsSourceError('UNAVAILABLE');

    let raw: unknown;
    try {
      raw = await fetchJson(
        `${gateway}/oil-advisor/search-license-plate?licensePlate=${encodeURIComponent(plate)}&locale=es-ES&BU=Spain`,
        { method: 'GET', headers: this.headers('application/json') },
      );
    } catch (error) {
      if (
        error instanceof FluidsSourceError &&
        (error.status === 403 || error.status === 429)
      )
        this.cooldownUntil = this.now() + MOTUL_COOLDOWN_MS;
      throw error;
    }
    return expectArray(expectRecord(raw).vehicles)
      .slice(0, FLUIDS_LIMITS.MAX_VARIANTS)
      .map(normalizeVariant);
  }

  async getProfile(sourceVehicleId: string): Promise<FluidComponent[]> {
    const site = this.siteUrl();
    if (!site || !this.gatewayUrl())
      throw new FluidsSourceError('NOT_CONFIGURED');
    if (!VEHICLE_ID.test(sourceVehicleId))
      throw new FluidsSourceError('BAD_RESPONSE');

    const html = await fetchText(
      `${site}/es-ES/lubricants/recommendations/${sourceVehicleId}`,
      { method: 'GET', headers: this.headers('text/html') },
    );
    const json = extractNextData(html);
    if (!json) throw new FluidsSourceError('BAD_RESPONSE');
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      throw new FluidsSourceError('BAD_RESPONSE');
    }
    const props = expectRecord(expectRecord(data).props);
    const page = expectRecord(props.pageProps);
    if (page.errorCode !== null && page.errorCode !== undefined)
      throw new FluidsSourceError('BAD_RESPONSE');

    const components = withTextMemo(() => {
      const mileage = defaultLabel(page.mileageConditions);
      return expectArray(reviveFlatted(page.components))
        .slice(0, MAX_COMPONENTS)
        .map((c) => normalizeComponent(c, mileage))
        .filter((c): c is RawFluidComponent => c !== null);
    });
    return finalizeComponents(components);
  }
}
