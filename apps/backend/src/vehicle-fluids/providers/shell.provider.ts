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
const MAX_ALTERNATIVE_NAMES = 30;
/** Las notas de alternativas pasan de 200 caracteres: se leen enteras antes de partirlas. */
const MAX_ALTERNATIVES_NOTE_LENGTH = 2000;
/** Condición del recomendado que no aporta nada (como «todo clima» en Motul). */
const ALL_TEMPERATURES = /^todas\s+las\s+temperaturas$/i;

/**
 * Notas de una aplicación por su papel, según el prefijo del id en `app_note` (no depende del
 * idioma): `cond-*` es la condición de los productos de la aplicación y `altrec_*` sus
 * «Recomendaciones alternativas», que no vienen como productos sino en texto (T-0091).
 */
const CONDITION_NOTE = /^cond-/;
const ALTERNATIVES_NOTE = /^altrec_/;

interface ShellNote {
  id: string;
  /** Texto limpio, recortado a 200 como todas las notas. */
  body: string;
  /** Texto limpio sin recortar (solo para partir las alternativas). */
  full: string;
  /** `@noteclass="lube"`: condición, alternativas o intervalos; `capacity`: notas de capacidad. */
  lube: boolean;
}

/** Aplicación ya leída, con su condición (`display_coption`: motor o tipo de mantenimiento). */
type ShellApplication = RawFluidComponent & { condition: string };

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
function noteIndex(equipment: Record<string, unknown>): Map<string, ShellNote> {
  const notes = new Map<string, ShellNote>();
  for (const note of many(equipment.app_note).slice(0, MAX_NOTES)) {
    const id = str(note['@id']);
    const body = text(note['#text']);
    if (!id || !body) continue;
    const full = ALTERNATIVES_NOTE.test(id)
      ? cleanText(note['#text'], MAX_ALTERNATIVES_NOTE_LENGTH)
      : body;
    notes.set(id, { id, body, full, lube: note['@noteclass'] === 'lube' });
  }
  return notes;
}

/** Id e imagen de cada producto de la respuesta por su nombre (sin mayúsculas). */
type ProductIndex = Map<
  string,
  Pick<RawFluidProduct, 'productId' | 'imageUrl'>
>;

function productIndex(applications: Record<string, unknown>[]): ProductIndex {
  const index: ProductIndex = new Map();
  for (const app of applications) {
    for (const item of many(app.product).slice(
      0,
      MAX_PRODUCTS_PER_APPLICATION,
    )) {
      const product = normalizeProduct(item);
      const key = product?.name.toLowerCase();
      if (!product || !key || index.has(key)) continue;
      index.set(key, {
        ...(product.productId ? { productId: product.productId } : {}),
        ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
      });
    }
  }
  return index;
}

/**
 * «Recomendaciones alternativas, <condición>: A / B; C» -> productos con la condición como nota.
 * Las listas van separadas por `;` y los nombres por ` / ` (con espacios: «ECT C2/C3» es un
 * nombre). Un trozo cortado por la fuente («Hel…») se descarta. Id e imagen, los del producto del
 * mismo nombre si lo hay en la respuesta.
 */
function alternativeProducts(
  full: string,
  products: ProductIndex,
): RawFluidProduct[] {
  const colon = full.indexOf(': ');
  if (colon < 0) return [];
  const header = full.slice(0, colon);
  const comma = header.indexOf(', ');
  const condition = comma < 0 ? '' : text(header.slice(comma + 2));
  const note = condition && !ALL_TEMPERATURES.test(condition) ? condition : '';
  const names = full
    .slice(colon + 2)
    .split(';')
    .flatMap((list) => list.split(' / '))
    .slice(0, MAX_ALTERNATIVE_NAMES)
    .map((name) => name.trim())
    .filter((name) => name && !/(…|\.\.\.)$/.test(name));
  return names
    .map((raw) => text(raw))
    .filter(Boolean)
    .map((name) => ({
      name,
      ...products.get(name.toLowerCase()),
      ...(note ? { note } : {}),
      byCondition: true,
    }));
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
  notes: Map<string, ShellNote>,
  intervals: Map<string, string>,
  index: ProductIndex,
): ShellApplication {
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

  const refs = many(raw.note_ref)
    .slice(0, MAX_NOTE_REFS)
    .map((ref) => notes.get(str(ref['@id']) ?? ''))
    .filter((n): n is ShellNote => n !== undefined);
  const interval = intervals.get(str(raw['@id']) ?? '');

  // Las demás notas de lubricante son los intervalos por régimen y código de equipo: largas,
  // repetidas en cada aplicación y ya dichas en «Cambio» (D-506). Las de capacidad se quedan.
  const isRole = (n: ShellNote) =>
    CONDITION_NOTE.test(n.id) || ALTERNATIVES_NOTE.test(n.id);
  const kept = refs.filter((n) => !n.lube || isRole(n));
  // Sin productos, condición y alternativas se quedan como notas: no hay a quién atribuirlas.
  let noteTexts = kept.map((n) => n.body);
  if (products.length > 0) {
    const condition = refs
      .filter((n) => CONDITION_NOTE.test(n.id))
      .map((n) => n.body)
      .filter((body) => !ALL_TEMPERATURES.test(body))
      .join('; ');
    // La condición es la de todos los productos de la aplicación (el recomendado y sus niveles).
    for (const product of products) {
      if (condition) product.note = condition;
      product.byCondition = true;
    }
    for (const note of refs.filter((n) => ALTERNATIVES_NOTE.test(n.id)))
      products.push(...alternativeProducts(note.full, index));
    noteTexts = kept.filter((n) => !isRole(n)).map((n) => n.body);
  }

  return {
    condition: text(raw.display_coption),
    kind: oatsKind(typeOriginal, name),
    label: name || typeOriginal,
    capacityText: shown ? `${shown} ${unitText}` : '',
    ...(capacityL !== undefined && unitText === 'L' ? { capacityL } : {}),
    notes: noteTexts,
    ...(interval ? { interval } : {}),
    products,
  };
}

/** «5,7» -> 5.7; sin número, `NaN`. */
function decimal(value: string): number {
  return Number(value.replace(',', '.'));
}

/**
 * Capacidad de varias aplicaciones juntas: la única si coinciden; si no, el rango de las cifras en
 * litros («5,7-5,9 L»), sin `capacityL` (no hay un único volumen). Otra unidad: los textos juntos.
 */
function mergedCapacity(
  apps: ShellApplication[],
): Pick<RawFluidComponent, 'capacityText' | 'capacityL'> {
  const texts = [...new Set(apps.map((a) => a.capacityText).filter(Boolean))];
  if (texts.length <= 1) {
    const first = apps.find((a) => a.capacityText) ?? apps[0];
    return {
      capacityText: texts[0] ?? '',
      ...(first.capacityL !== undefined ? { capacityL: first.capacityL } : {}),
    };
  }
  if (!texts.every((t) => t.endsWith(' L')))
    return { capacityText: texts.join('; ') };
  const numbers = texts
    .flatMap((t) => t.match(/\d+(?:[.,]\d+)?/g) ?? [])
    .filter((n) => Number.isFinite(decimal(n)))
    .sort((a, b) => decimal(a) - decimal(b));
  if (numbers.length === 0) return { capacityText: texts.join('; ') };
  const [min, max] = [numbers[0], numbers[numbers.length - 1]];
  return { capacityText: min === max ? `${min} L` : `${min}-${max} L` };
}

/**
 * Shell da una aplicación por cada grupo de motores o tipo de mantenimiento de la variante (el
 * Megane IV trae cuatro «Motor»): se juntan en un componente por tipo y nombre (D-506). Los
 * productos van en el orden de las aplicaciones; el recomendado es el de la primera. Un producto que
 * no está en la primera aplicación lleva la condición de la suya («Código del motor: K9K-854…»).
 * Los repetidos con la misma nota los quita `finalizeComponents` (`byCondition`).
 */
function mergeApplications(apps: ShellApplication[]): RawFluidComponent[] {
  const groups = new Map<string, ShellApplication[]>();
  for (const app of apps) {
    const key = `${app.kind}\u0000${app.label}`;
    groups.set(key, [...(groups.get(key) ?? []), app]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    const firstNames = new Set(first.products.map((p) => p.name.toLowerCase()));
    const products = group.flatMap((app, i) =>
      app.products.map((product) =>
        i === 0 || !app.condition || firstNames.has(product.name.toLowerCase())
          ? product
          : {
              ...product,
              note: [product.note, app.condition].filter(Boolean).join(' · '),
            },
      ),
    );
    const notes = [...new Set(group.flatMap((app) => app.notes))];
    const interval = group.find((app) => app.interval)?.interval;
    return {
      kind: first.kind,
      label: first.label,
      ...mergedCapacity(group),
      notes,
      ...(interval ? { interval } : {}),
      products,
    };
  });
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
      const applications = many(equipment.application).slice(
        0,
        MAX_APPLICATIONS,
      );
      const index = productIndex(applications);
      return mergeApplications(
        applications.map((app) =>
          normalizeApplication(app, unit, notes, intervals, index),
        ),
      );
    });
    return finalizeComponents(components);
  }
}
