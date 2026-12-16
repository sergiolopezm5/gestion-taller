import { Inject, Injectable, Optional } from '@nestjs/common';
import {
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
import { arr, expectArray, expectRecord, isRecord, num } from '../lib/guards';
import { upperBound } from '../lib/capacity';
import { classifyFluidKind } from '../lib/fluid-kind';
import { safeImageUrl, safeProductId } from '../lib/product';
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

/** Tras un 403 o 429 de Eni (token o detalle) no se vuelve a llamar en este tiempo. */
export const ENI_COOLDOWN_MS = 6 * 60 * 60 * 1000;
/** Sin `exp` en el JWT (o con uno más lejano), el token vale 24 h como mucho. */
export const ENI_TOKEN_MAX_MS = 24 * 60 * 60 * 1000;
/** Se renueva con este margen antes de caducar. */
export const ENI_TOKEN_MARGIN_MS = 5 * 60 * 1000;

const MAX_ALTERNATES = 5;
const VEHICLE_ID = /^\d{1,10}$/;
const MAX_VEHICLE_ID = 2_147_483_647;
const JWT =
  /^[A-Za-z0-9_-]{2,2000}\.[A-Za-z0-9_-]{2,2000}\.[A-Za-z0-9_-]{0,2000}$/;
const MAX_TOKEN_LENGTH = 4096;
/** Cabeceras de identificación: texto imprimible sin espacios (nunca se registran). */
const CREDENTIAL = /^[\x21-\x7e]{1,300}$/;
const ALL_CLIMATE = /^todo\s+clima$/i;
/** Topes de lectura: una respuesta de un tercero no decide cuánto trabajo se hace. */
const MAX_COMPONENTS = 60;
const MAX_CAPACITIES = 10;
const MAX_USES = 10;
const MAX_INTERVALS = 10;
const MAX_RECOMMENDATIONS = 100;
const MAX_URL_SCAN = 500;

/** Consulta mínima: solo los campos que se usan. */
const QUERY =
  'query getType($id: Int!, $language: String!) { type(id: $id, language: $language) { id ' +
  'components { appOrder componentName componentCode capacities { appOrder condition text value } ' +
  'uses { appOrder: useAppOrder intervals { appOrder intervalName intervalType } ' +
  'recommendations { productName productImage productUrl temperatureName productAppOrder ' +
  'productIsHighMileage } } } } }';

/** Orden numérico estable; sin `appOrder` al final. */
function byOrder<T>(items: T[], order: (item: T) => unknown): T[] {
  return items
    .map((item, index) => ({ item, index, key: num(order(item)) ?? Infinity }))
    .sort((a, b) => a.key - b.key || a.index - b.index)
    .map((entry) => entry.item);
}

/** «litro» -> «L»; otras unidades se dejan. */
function capacityLine(value: string, unit: string, condition: string): string {
  const unitText = !unit || /^litros?$/i.test(unit) ? 'L' : unit;
  return `${value} ${unitText}${condition ? ` (${condition})` : ''}`;
}

function capacityOf(raw: unknown): { text: string; litres?: number } {
  const lines: string[] = [];
  let single: { value: string; litres: boolean } | undefined;
  const capacities = byOrder(
    arr(raw).slice(0, MAX_CAPACITIES).filter(isRecord),
    (c) => c.appOrder,
  );
  for (const c of capacities) {
    const value = text(c.value);
    if (!value) continue;
    const unit = text(c.text);
    lines.push(capacityLine(value, unit, text(c.condition)));
    single = { value, litres: !unit || /^litros?$/i.test(unit) };
  }
  const litres =
    lines.length === 1 && single?.litres ? upperBound(single.value) : undefined;
  return {
    text: lines.join('; '),
    ...(litres !== undefined ? { litres } : {}),
  };
}

/** `e-1062_ESN.pdf` en la ficha, o `(1062)` al final del nombre. */
function eniCode(url: string, name: string): string | undefined {
  const fromUrl = /\be-(\d{1,10})_/.exec(url.slice(0, MAX_URL_SCAN));
  if (fromUrl) return fromUrl[1];
  const fromName = /\((\d{1,10})\)\s*$/.exec(name);
  return fromName ? fromName[1] : undefined;
}

/** El nombre sin el código: «Eni i-Sint 0W-40 - (1043)» -> «Eni i-Sint 0W-40». */
function nameWithoutCode(name: string): string {
  return name.replace(/\s*-?\s*\(\d{1,10}\)\s*$/, '').trim();
}

interface RankedProduct {
  product: RawFluidProduct;
  allClimate: boolean;
  highMileage: boolean;
  order: number;
}

function normalizeProduct(raw: unknown): RankedProduct | null {
  if (!isRecord(raw)) return null;
  const rawName = text(raw.productName);
  const url = typeof raw.productUrl === 'string' ? raw.productUrl : '';
  // Sin código Eni no es un producto («Consulte el manual de instrucciones»).
  const productId = safeProductId(eniCode(url, rawName));
  const name = nameWithoutCode(rawName);
  if (!productId || !name) return null;
  const image =
    typeof raw.productImage === 'string'
      ? // Algún fichero lleva espacios en el nombre: se codifican antes de validar.
        safeImageUrl(raw.productImage.trim().replace(/ /g, '%20'))
      : undefined;
  const temperature = text(raw.temperatureName);
  const allClimate = ALL_CLIMATE.test(temperature);
  return {
    product: {
      name,
      productId,
      ...(image ? { imageUrl: image } : {}),
      ...(temperature && !allClimate ? { note: temperature } : {}),
    },
    allClimate,
    highMileage: raw.productIsHighMileage === true,
    order: num(raw.productAppOrder) ?? Infinity,
  };
}

/**
 * Orden de Eni: primero los de «todo clima», después por `productAppOrder`; sin los de alto
 * kilometraje si hay otros; sin repetir código; un recomendado y hasta 5 alternativas.
 */
function rankProducts(raw: unknown): RawFluidProduct[] {
  const ranked = arr(raw)
    .slice(0, MAX_RECOMMENDATIONS)
    .map(normalizeProduct)
    .filter((p): p is RankedProduct => p !== null);
  const usual = ranked.filter((p) => !p.highMileage);
  const pool = usual.length > 0 ? usual : ranked;
  const ordered = [
    ...byOrder(
      pool.filter((p) => p.allClimate),
      (p) => p.order,
    ),
    ...byOrder(
      pool.filter((p) => !p.allClimate),
      (p) => p.order,
    ),
  ];
  const seen = new Set<string>();
  const products: RawFluidProduct[] = [];
  for (const { product } of ordered) {
    if (!product.productId || seen.has(product.productId)) continue;
    seen.add(product.productId);
    products.push(product);
    if (products.length >= 1 + MAX_ALTERNATES) break;
  }
  return products;
}

function intervalOf(raw: unknown): string {
  return byOrder(
    arr(raw).slice(0, MAX_INTERVALS).filter(isRecord),
    (i) => i.appOrder,
  )
    .map((i) => `${text(i.intervalType)} ${text(i.intervalName)}`.trim())
    .filter(Boolean)
    .join('; ');
}

function normalizeComponent(raw: unknown): RawFluidComponent | null {
  if (!isRecord(raw)) return null;
  const label = text(raw.componentName);
  if (!label) return null;

  const capacity = capacityOf(raw.capacities);
  // El uso de menor `appOrder` da los productos y el intervalo.
  const use = byOrder(
    arr(raw.uses).slice(0, MAX_USES).filter(isRecord),
    (u) => u.appOrder,
  )[0];
  const interval = use ? intervalOf(use.intervals) : '';
  const products = use ? rankProducts(use.recommendations) : [];

  // Sin capacidad, intervalo ni productos no hay nada que enseñar.
  if (!capacity.text && !interval && products.length === 0) return null;

  const code = text(raw.componentCode);
  return {
    kind: classifyFluidKind(label),
    label,
    capacityText: capacity.text,
    ...(capacity.litres !== undefined ? { capacityL: capacity.litres } : {}),
    notes: code ? [`Código: ${code}`] : [],
    ...(interval ? { interval } : {}),
    products,
  };
}

/** Solo `https:`, sin credenciales, query ni hash; otra cosa deja Eni sin configurar. */
function httpsBase(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !value.includes('?') &&
      !value.includes('#')
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

interface TokenState {
  value: string;
  expiresAt: number;
}

/** `exp` (segundos) del JWT, sin verificar la firma. */
function jwtExpiryMs(token: string): number | undefined {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as unknown;
    const exp = isRecord(payload) ? num(payload.exp) : undefined;
    return exp !== undefined ? exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Eni (T-0090, D-495): la API GraphQL de Olyslager no busca por matrícula (eso pide reCAPTCHA y
 * no se toca): solo da el detalle de un vehículo por su id, que es el de Castrol y Motul. El
 * registro (`plateSearchVia`) manda la matrícula a Castrol; aquí solo llega el id. La clave de la
 * suscripción viene del entorno y nunca se registra ni sale en un error. Solo a petición.
 */
@Injectable()
export class EniFluidsProvider implements FluidsProvider {
  readonly source = 'ENI' as const;
  /** Hasta cuándo no se llama a Eni (403/429 en el token o el detalle); en memoria. */
  private cooldownUntil = 0;
  /** Token de Olyslager: solo en memoria. */
  private token?: TokenState;
  private pendingToken?: Promise<string>;

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private config() {
    const api = httpsBase(readBaseUrl(process.env.FLUIDS_ENI_API_URL));
    const customer = process.env.FLUIDS_ENI_CUSTOMER?.trim();
    const key = process.env.FLUIDS_ENI_SUBSCRIPTION_KEY?.trim();
    return api &&
      customer &&
      key &&
      CREDENTIAL.test(customer) &&
      CREDENTIAL.test(key)
      ? { api, customer, key }
      : undefined;
  }

  isConfigured(): boolean {
    return this.config() !== undefined;
  }

  plateSearchBlocked(): boolean {
    return this.now() < this.cooldownUntil;
  }

  profileBlocked(): boolean {
    return this.now() < this.cooldownUntil;
  }

  /** Nunca se busca por matrícula en Eni: la matrícula no sale hacia Olyslager. */
  searchByPlate(): Promise<FluidVariant[]> {
    return Promise.reject(new FluidsSourceError('UNAVAILABLE'));
  }

  private identity(cfg: { customer: string; key: string }) {
    return {
      'x-oly-customer': cfg.customer,
      'x-oly-subscription': cfg.key,
      'User-Agent': fluidsUserAgent(),
    };
  }

  private async fetchToken(cfg: {
    api: string;
    customer: string;
    key: string;
  }): Promise<string> {
    let body: string;
    try {
      body = (
        await fetchText(`${cfg.api}/auth/authentication/token`, {
          method: 'GET',
          headers: { Accept: 'text/plain', ...this.identity(cfg) },
        })
      ).trim();
    } catch (error) {
      // Clave revocada o límite: ni un token más ni una búsqueda en Castrol durante el enfriamiento.
      if (
        error instanceof FluidsSourceError &&
        (error.status === 401 || error.status === 403 || error.status === 429)
      )
        this.cooldownUntil = this.now() + ENI_COOLDOWN_MS;
      throw error;
    }
    if (body.length > MAX_TOKEN_LENGTH || !JWT.test(body))
      throw new FluidsSourceError('BAD_RESPONSE');
    const now = this.now();
    const exp = jwtExpiryMs(body);
    const expiresAt = Math.min(exp ?? Infinity, now + ENI_TOKEN_MAX_MS);
    // Ya caducado (o a punto): pedir otro en cada petición no arregla nada.
    if (expiresAt - ENI_TOKEN_MARGIN_MS <= now)
      throw new FluidsSourceError('BAD_RESPONSE');
    this.token = { value: body, expiresAt: expiresAt - ENI_TOKEN_MARGIN_MS };
    return body;
  }

  /** Token en memoria; las peticiones simultáneas comparten una sola renovación. */
  private getToken(
    cfg: { api: string; customer: string; key: string },
    force = false,
  ): Promise<string> {
    if (!force && this.token && this.now() < this.token.expiresAt)
      return Promise.resolve(this.token.value);
    this.pendingToken ??= this.fetchToken(cfg).finally(() => {
      this.pendingToken = undefined;
    });
    return this.pendingToken;
  }

  /** Petición al detalle; ante un 401 se renueva el token y se reintenta una sola vez. */
  private async postData(
    cfg: { api: string; customer: string; key: string },
    body: string,
  ): Promise<unknown> {
    const send = async (token: string) =>
      fetchJson(`${cfg.api}/data`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-oly-dataset': 'default',
          ...this.identity(cfg),
        },
        body,
      });
    const token = await this.getToken(cfg);
    try {
      return await send(token);
    } catch (error) {
      if (error instanceof FluidsSourceError && error.status === 401) {
        this.token = undefined;
        return send(await this.getToken(cfg, true));
      }
      throw error;
    }
  }

  async getProfile(sourceVehicleId: string): Promise<FluidComponent[]> {
    const cfg = this.config();
    if (!cfg) throw new FluidsSourceError('NOT_CONFIGURED');
    if (this.profileBlocked()) throw new FluidsSourceError('UNAVAILABLE');
    // Un id que no encaja no llega a la consulta.
    const id = VEHICLE_ID.test(sourceVehicleId) ? Number(sourceVehicleId) : NaN;
    if (!Number.isSafeInteger(id) || id > MAX_VEHICLE_ID)
      throw new FluidsSourceError('BAD_RESPONSE');

    let json: unknown;
    try {
      json = await this.postData(
        cfg,
        JSON.stringify({
          operationName: 'getType',
          query: QUERY,
          variables: { id, language: 'es' },
        }),
      );
    } catch (error) {
      if (
        error instanceof FluidsSourceError &&
        (error.status === 403 || error.status === 429)
      )
        this.cooldownUntil = this.now() + ENI_COOLDOWN_MS;
      throw error;
    }

    const response = expectRecord(json);
    const errors = response.errors;
    if (
      errors !== undefined &&
      errors !== null &&
      (!Array.isArray(errors) || errors.length > 0)
    )
      throw new FluidsSourceError('BAD_RESPONSE');
    const type = expectRecord(expectRecord(response.data).type);
    const components = withTextMemo(() =>
      byOrder(expectArray(type.components).slice(0, MAX_COMPONENTS), (c) =>
        isRecord(c) ? c.appOrder : undefined,
      )
        .map(normalizeComponent)
        .filter((c): c is RawFluidComponent => c !== null),
    );
    return finalizeComponents(components);
  }
}
