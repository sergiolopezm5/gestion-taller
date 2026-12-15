import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidComponent,
  FluidKind,
  FluidsProvider,
  FluidsSourceError,
  FluidVariant,
  RawFluidComponent,
  RawFluidProduct,
} from '../lib/fluid-profile.types';
import { fetchJson, fluidsUserAgent, readBaseUrl } from '../lib/fetch-json';
import {
  arr,
  expectArray,
  expectRecord,
  isRecord,
  num,
  str,
} from '../lib/guards';
import { fold } from '../lib/fluid-kind';
import { cleanText, finalizeComponents } from '../lib/text';

/** Sin `exp` en el JWT, el token se reutiliza este tiempo. */
const DEFAULT_TOKEN_MS = 10 * 60 * 1000;
/** Margen antes del `exp`. */
const TOKEN_MARGIN_MS = 60 * 1000;

export function totalKind(typeOriginal: string, appName: string): FluidKind {
  const type = fold(typeOriginal);
  const name = fold(appName);
  if (type.startsWith('engine')) return 'ENGINE_OIL';
  if (type.startsWith('transmission')) {
    if (/manual/.test(name)) return 'MANUAL_GEARBOX';
    if (/autom/.test(name)) return 'AUTO_GEARBOX';
    return 'OTHER';
  }
  if (type.startsWith('coolant')) return 'COOLANT';
  if (type.startsWith('brake')) return 'BRAKE';
  if (type.startsWith('steering')) return 'POWER_STEERING';
  if (type.startsWith('grease')) return 'GREASE';
  if (/aire acondicionado|air condition|climatiza/.test(name)) return 'AC';
  return 'OTHER';
}

/** Último paréntesis del texto: «… 55kW (AFF)» -> «AFF». */
function lastParenthesis(text: string): string | undefined {
  const all = [...text.matchAll(/\(([^()]+)\)/g)];
  return all.length ? all[all.length - 1][1].trim() : undefined;
}

function kwFrom(text: string): number | undefined {
  const match = /(\d+(?:[.,]\d+)?)\s*kW/i.exec(text);
  return match ? Number(match[1].replace(',', '.')) : undefined;
}

function yearOf(value: unknown): number | undefined {
  const n = Number(typeof value === 'string' ? value : NaN);
  return Number.isInteger(n) && n > 1800 && n < 3000 ? n : undefined;
}

function normalizeVariant(raw: unknown): FluidVariant {
  const item = expectRecord(raw);
  const id = str(item.id);
  const model = cleanText(item.model);
  if (!id || !model) throw new FluidsSourceError('BAD_RESPONSE');
  const make = cleanText(item.manufacturer);
  const series = cleanText(item.series);
  const yearFrom = yearOf(item.yearfrom);
  const yearTo = yearOf(item.yearto);
  const years = yearFrom ? ` (${yearFrom}-${yearTo ?? ''})` : '';
  const variant: FluidVariant = {
    sourceVehicleId: id,
    make,
    model: series || model,
    type: model,
    label: `${make} ${model}${years}`.trim(),
  };
  if (yearFrom !== undefined) variant.yearFrom = yearFrom;
  if (yearTo !== undefined) variant.yearTo = yearTo;
  const kw = kwFrom(model);
  if (kw !== undefined) variant.kw = kw;
  const engineCode = lastParenthesis(model);
  if (engineCode) variant.engineCode = engineCode;
  return variant;
}

function normalizeApplication(
  typeOriginal: string,
  raw: unknown,
): RawFluidComponent {
  const app = expectRecord(raw);
  const label = cleanText(app.name) || cleanText(typeOriginal);
  const capacityShown = cleanText(app.display_capacity);
  const capacity = num(app.capacity_max) ?? num(app.capacity);

  const notes = arr(app.note_ref).map((n) => cleanText(n));
  for (const condition of arr(app.partConditions).filter(isRecord)) {
    const regime = isRecord(condition.regime) ? condition.regime : undefined;
    const value = regime ? cleanText(regime.value) : '';
    if (value) notes.push(`${cleanText(regime?.name) || 'Régimen'}: ${value}`);
  }

  // En el orden de la fuente: el primero queda como recomendado en `finalizeComponents`.
  const products: RawFluidProduct[] = [];
  let interval: string | undefined;
  for (const product of arr(app.products).filter(isRecord)) {
    const name = cleanText(product.brandName) || cleanText(product.name);
    const uid = str(product.uid);
    const packshot = str(product.packshot);
    if (name)
      products.push({
        name,
        ...(uid ? { productId: uid } : {}),
        ...(packshot ? { imageUrl: packshot } : {}),
      });
    if (!interval) {
      const text = arr(product.interval)
        .filter(isRecord)
        .map((i) =>
          [cleanText(i.display_max), cleanText(i.display_unit)]
            .filter(Boolean)
            .join(' '),
        )
        .filter(Boolean)
        .join(' / ');
      if (text) interval = text;
    }
  }

  return {
    kind: totalKind(typeOriginal, cleanText(app.name)),
    label,
    capacityText: capacityShown ? `${capacityShown} L` : '',
    ...(capacity !== undefined && capacity > 0 ? { capacityL: capacity } : {}),
    notes,
    ...(interval ? { interval } : {}),
    products,
  };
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

@Injectable()
export class TotalEnergiesFluidsProvider implements FluidsProvider {
  readonly source = 'TOTALENERGIES' as const;
  private token?: TokenState;
  private pendingLogin?: Promise<string>;

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private config() {
    const base = readBaseUrl(process.env.FLUIDS_TOTAL_BASE_URL);
    const siteUrl = process.env.FLUIDS_TOTAL_SITE_URL?.trim();
    const configuration = process.env.FLUIDS_TOTAL_CONFIGURATION?.trim();
    return base && siteUrl && configuration
      ? { base, siteUrl, configuration }
      : undefined;
  }

  isConfigured(): boolean {
    return this.config() !== undefined;
  }

  private async login(): Promise<string> {
    const cfg = this.config();
    if (!cfg) throw new FluidsSourceError('NOT_CONFIGURED');
    const raw = expectRecord(
      await fetchJson(
        `${cfg.base}/api/lubadvisor/auth/login?url=${encodeURIComponent(cfg.siteUrl)}`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'User-Agent': fluidsUserAgent(),
          },
        },
      ),
    );
    const value = str(raw.access_token);
    if (!value) throw new FluidsSourceError('BAD_RESPONSE');
    const exp = jwtExpiryMs(value);
    this.token = {
      value,
      expiresAt:
        exp !== undefined
          ? exp - TOKEN_MARGIN_MS
          : this.now() + DEFAULT_TOKEN_MS,
    };
    return value;
  }

  /** Token anónimo en memoria hasta su `exp` menos 60 s; un solo login a la vez. */
  private async getToken(force = false): Promise<string> {
    if (!force && this.token && this.now() < this.token.expiresAt)
      return this.token.value;
    this.pendingLogin ??= this.login().finally(() => {
      this.pendingLogin = undefined;
    });
    return this.pendingLogin;
  }

  /** Petición con token; ante un 401 se renueva el token y se reintenta una sola vez. */
  private async authed(
    path: string,
    method: 'GET' | 'POST',
    body?: string,
  ): Promise<unknown> {
    const cfg = this.config();
    if (!cfg) throw new FluidsSourceError('NOT_CONFIGURED');
    const send = async (token: string) =>
      fetchJson(`${cfg.base}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': fluidsUserAgent(),
          'x-api-key': `Bearer ${token}`,
          'X-Configuration': cfg.configuration,
        },
        ...(body !== undefined ? { body } : {}),
      });
    try {
      return await send(await this.getToken());
    } catch (error) {
      if (error instanceof FluidsSourceError && error.status === 401)
        return send(await this.getToken(true));
      throw error;
    }
  }

  async searchByPlate(plate: string): Promise<FluidVariant[]> {
    const raw = expectRecord(
      await this.authed(
        `/api/lubadvisor/global/vrm?q=${encodeURIComponent(plate)}`,
        'POST',
        '{}',
      ),
    );
    return expectArray(raw.results)
      .slice(0, FLUIDS_LIMITS.MAX_VARIANTS)
      .map(normalizeVariant);
  }

  async getProfile(sourceVehicleId: string): Promise<FluidComponent[]> {
    const raw = expectRecord(
      await this.authed(
        `/api/lubadvisor/global/equipment/${encodeURIComponent(sourceVehicleId)}?search_type=plate`,
        'GET',
      ),
    );
    const components: RawFluidComponent[] = [];
    for (const typeRaw of expectArray(raw.application_type)) {
      const type = expectRecord(typeRaw);
      const original = cleanText(type.name_original);
      for (const app of arr(type.application)) {
        components.push(normalizeApplication(original, app));
      }
    }
    return finalizeComponents(components);
  }
}
