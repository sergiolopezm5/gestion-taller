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
import { fetchJson, fluidsUserAgent, readBaseUrl } from '../lib/fetch-json';
import { expectRecord, isRecord, str } from '../lib/guards';
import { kwFrom, lastParenthesis, oatsKind, yearOf } from '../lib/oats';
import { safeProductId } from '../lib/product';
import { cleanText, finalizeComponents } from '../lib/text';

/**
 * Textos ya limpiados durante la normalización de una respuesta: un texto repetido se limpia una
 * vez (SEC-62). La normalización es síncrona, así que el memo no se mezcla entre peticiones.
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

/** Tras un 403 o 429 en la búsqueda por matrícula no se vuelve a llamar en este tiempo. */
export const SHELL_COOLDOWN_MS = 6 * 60 * 60 * 1000;

/** Id de equipo OATS (`FawEcAxbo`); se valida antes de ponerlo en la URL. */
const EQUIPMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Topes de lectura: una respuesta de un tercero no decide cuánto trabajo se hace. */
const MAX_APPLICATIONS = 60;
const MAX_PRODUCTS_PER_APPLICATION = 20;
const MAX_NOTES = 100;
const MAX_INTERVALS = 20;
const MAX_NOTE_REFS = 20;
const MAX_RESOURCES = 20;

/** El JSON de OATS viene de XML: un hijo único puede llegar como objeto y no como lista. */
function many(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  return isRecord(value) ? [value] : [];
}

/** Texto de un nodo XML: cadena, u objeto con `#text` (`{"@original": "D", "#text": "D"}`). */
function nodeText(value: unknown): string {
  // Un solo nivel de lista: `[[[…]]]` no se recorre.
  const node = Array.isArray(value) ? value[0] : value;
  return text(isRecord(node) ? node['#text'] : node);
}

/** «3.8», «3,8» o «3,6 - 4,0» (rango) -> número finito positivo; en un rango, el mayor. */
function litres(value: unknown): number | undefined {
  const n = Number(typeof value === 'string' ? value.replace(',', '.') : NaN);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** `capacity`: `{@type: 'choice', option}` (una o varias) o `{@type: 'range', min, max}`. */
function capacityLitres(capacity: unknown): number | undefined {
  if (!isRecord(capacity)) return undefined;
  if (capacity['@type'] === 'range') return litres(capacity.max);
  const options = (
    Array.isArray(capacity.option) ? capacity.option : [capacity.option]
  )
    .slice(0, 10)
    .map(litres)
    .filter((n): n is number => n !== undefined);
  return options.length ? Math.max(...options) : undefined;
}

function normalizeVariant(raw: unknown): FluidVariant {
  const item = expectRecord(raw);
  const id = str(item['@id']);
  const model = text(item.model);
  if (!id || !EQUIPMENT_ID.test(id) || !model)
    throw new FluidsSourceError('BAD_RESPONSE');
  const make = text(item.manufacturer);
  const series = nodeText(item.series);
  const yearFrom = yearOf(item.yearfrom);
  const yearTo = yearOf(item.yearto);
  const years = yearFrom ? ` (${yearFrom}-${yearTo ?? ''})` : '';
  const fuel = text(item.alt_fueltype) || nodeText(item.fueltype);
  const variant: FluidVariant = {
    sourceVehicleId: id,
    make,
    model: series || model,
    type: model,
    label: `${make} ${model}${years}${fuel ? ` · ${fuel}` : ''}`.trim(),
  };
  if (yearFrom !== undefined) variant.yearFrom = yearFrom;
  if (yearTo !== undefined) variant.yearTo = yearTo;
  const kw = kwFrom(model);
  if (kw !== undefined) variant.kw = kw;
  const engineCode = lastParenthesis(model);
  if (engineCode) variant.engineCode = engineCode;
  return variant;
}

/** `app_note` por id, en texto plano: las notas de cada aplicación se resuelven con `note_ref`. */
function noteIndex(equipment: Record<string, unknown>): Map<string, string> {
  const notes = new Map<string, string>();
  for (const note of many(equipment.app_note).slice(0, MAX_NOTES)) {
    const id = str(note['@id']);
    const body = text(note['#text']);
    if (id && body) notes.set(id, body);
  }
  return notes;
}

/** Intervalo de cambio por id de aplicación: «15000 Km / 12 Meses». */
function intervalIndex(
  equipment: Record<string, unknown>,
): Map<string, string> {
  const intervals = new Map<string, string>();
  for (const item of many(equipment.change_intervals).slice(0, MAX_INTERVALS)) {
    const id = str(item['@application_id']);
    const label = many(item.interval)
      .slice(0, 5)
      .map((i) =>
        [text(i['#text']), text(i['@display_unit'])].filter(Boolean).join(' '),
      )
      .filter(Boolean)
      .join(' / ');
    if (id && label && !intervals.has(id)) intervals.set(id, label);
  }
  return intervals;
}

/** Imagen del bote: solo el recurso `packshot` y solo `https` (los `msds` son `http`). */
function packshotUrl(product: Record<string, unknown>): string | undefined {
  for (const resource of many(product.resource).slice(0, MAX_RESOURCES)) {
    if (resource['@type'] !== 'packshot') continue;
    const href = str(resource['@href']);
    return href?.toLowerCase().startsWith('https://') ? href : undefined;
  }
  return undefined;
}

function normalizeProduct(
  raw: Record<string, unknown>,
): RawFluidProduct | null {
  const name = text(raw.name);
  if (!name) return null;
  const productId = safeProductId(raw.external_id);
  const imageUrl = packshotUrl(raw);
  return {
    name,
    ...(productId ? { productId } : {}),
    ...(imageUrl ? { imageUrl } : {}),
  };
}

function normalizeApplication(
  raw: Record<string, unknown>,
  unit: string,
  notes: Map<string, string>,
  intervals: Map<string, string>,
): RawFluidComponent {
  const typeOriginal = text(raw.app_type_original);
  const name = text(raw.name);
  const shown = text(raw.display_capacity);
  const capacityL = capacityLitres(raw.capacity);
  // Sin `capacity_unit` (o en litros) la cifra son litros; otra unidad se muestra tal cual.
  const unitText = !unit || /^lit/i.test(unit) ? 'L' : unit;

  // Orden de la fuente con el nivel `t1` (el recomendado) primero; el resto, como vienen.
  const items = many(raw.product).slice(0, MAX_PRODUCTS_PER_APPLICATION);
  const ordered = [
    ...items.filter((p) => p['@tier'] === 't1'),
    ...items.filter((p) => p['@tier'] !== 't1'),
  ];
  const products: RawFluidProduct[] = [];
  for (const item of ordered) {
    const product = normalizeProduct(item);
    if (product) products.push(product);
  }

  const noteTexts = many(raw.note_ref)
    .slice(0, MAX_NOTE_REFS)
    .map((ref) => notes.get(str(ref['@id']) ?? ''))
    .filter((n): n is string => n !== undefined);
  const interval = intervals.get(str(raw['@id']) ?? '');

  return {
    kind: oatsKind(typeOriginal, name),
    label: name || typeOriginal,
    capacityText: shown ? `${shown} ${unitText}` : '',
    ...(capacityL !== undefined && unitText === 'L' ? { capacityL } : {}),
    notes: noteTexts,
    ...(interval ? { interval } : {}),
    products,
  };
}

/**
 * Shell (T-0089, D-476): API de OATS sin autenticación. Solo se envía la matrícula o el id de
 * variante. Una matrícula sin resultado es un 200 con `total_matches: "0"`, no un error. Es solo a
 * petición (`cascade: false`) y no tiene límite diario propio, solo los de D-474 y D-419.
 */
@Injectable()
export class ShellFluidsProvider implements FluidsProvider {
  readonly source = 'SHELL' as const;
  /** Hasta cuándo no se busca por matrícula (403/429 de la fuente); en memoria. */
  private cooldownUntil = 0;

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private baseUrl() {
    return readBaseUrl(process.env.FLUIDS_SHELL_BASE_URL);
  }

  isConfigured(): boolean {
    return this.baseUrl() !== undefined;
  }

  plateSearchBlocked(): boolean {
    return this.now() < this.cooldownUntil;
  }

  private get(base: string, path: string): Promise<unknown> {
    return fetchJson(`${base}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': fluidsUserAgent() },
    });
  }

  async searchByPlate(plate: string): Promise<FluidVariant[]> {
    const base = this.baseUrl();
    if (!base) throw new FluidsSourceError('NOT_CONFIGURED');
    if (this.plateSearchBlocked()) throw new FluidsSourceError('UNAVAILABLE');
    let json: unknown;
    try {
      json = await this.get(
        base,
        `/vrm_search?language=es&vrm_type=spa:vrm:chatham&q=${encodeURIComponent(plate)}`,
      );
    } catch (error) {
      if (
        error instanceof FluidsSourceError &&
        (error.status === 403 || error.status === 429)
      )
        this.cooldownUntil = this.now() + SHELL_COOLDOWN_MS;
      throw error;
    }
    const list = expectRecord(expectRecord(json).equipment_list);
    return withTextMemo(() =>
      many(list.equipment)
        .slice(0, FLUIDS_LIMITS.MAX_VARIANTS)
        .map(normalizeVariant),
    );
  }

  async getProfile(sourceVehicleId: string): Promise<FluidComponent[]> {
    const base = this.baseUrl();
    if (!base) throw new FluidsSourceError('NOT_CONFIGURED');
    // Un id que no encaja no llega a la URL: no hay red ni se interpreta como ruta.
    if (!EQUIPMENT_ID.test(sourceVehicleId))
      throw new FluidsSourceError('BAD_RESPONSE');
    const raw = expectRecord(
      await this.get(
        base,
        `/equipment/${encodeURIComponent(sourceVehicleId)}?language=es`,
      ),
    );
    const equipment = expectRecord(raw.equipment);
    const components = withTextMemo(() => {
      const unit = text(equipment.capacity_unit);
      const notes = noteIndex(equipment);
      const intervals = intervalIndex(equipment);
      return many(equipment.application)
        .slice(0, MAX_APPLICATIONS)
        .map((app) => normalizeApplication(app, unit, notes, intervals));
    });
    return finalizeComponents(components);
  }
}
