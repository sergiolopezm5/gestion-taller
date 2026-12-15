import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidComponent,
  FluidsProvider,
  RawFluidComponent,
  RawFluidProduct,
  FluidsSourceError,
  FluidVariant,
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
import { upperBound } from '../lib/capacity';
import { classifyFluidKind } from '../lib/fluid-kind';
import { cleanText, finalizeComponents } from '../lib/text';

const SETTINGS_TTL_MS = 60 * 60 * 1000;
const MAX_ALTERNATES = 5;

export const castrolKind = classifyFluidKind;

function unitLabel(unit: string): string {
  return /^litro/i.test(unit) ? 'L' : unit;
}

/** `type` trae la potencia entre paréntesis: «A5 50 TDI quattro (210 kW)». */
function kwFromType(type: string): number | undefined {
  const match = /\((\d+(?:[.,]\d+)?)\s*kW\)/i.exec(type);
  return match ? Number(match[1].replace(',', '.')) : undefined;
}

function yearsLabel(from?: number, to?: number): string {
  if (from && to) return ` (${from}-${to})`;
  if (from) return ` (${from}-)`;
  return '';
}

function normalizeVariant(raw: unknown): FluidVariant {
  const item = expectRecord(raw);
  const id = num(item.id);
  const make = cleanText(item.make);
  const type = cleanText(item.type);
  if (id === undefined || !make || !type)
    throw new FluidsSourceError('BAD_RESPONSE');
  const model = cleanText(item.model);
  const yearFrom = num(item.yearFrom);
  const yearTo = num(item.yearTo);
  const variant: FluidVariant = {
    sourceVehicleId: String(id),
    make,
    model,
    type,
    label: `${make} ${type}${yearsLabel(yearFrom, yearTo)}`,
  };
  if (yearFrom !== undefined) variant.yearFrom = yearFrom;
  if (yearTo !== undefined) variant.yearTo = yearTo;
  const kw = kwFromType(type);
  if (kw !== undefined) variant.kw = kw;
  return variant;
}

/** Producto de Castrol: nombre, `id` y la primera imagen de `packartUrl` (se valida al final). */
function normalizeProduct(
  raw: Record<string, unknown>,
): RawFluidProduct | null {
  const name = cleanText(raw.name);
  if (!name) return null;
  const id = num(raw.id) ?? str(raw.id);
  const image = arr(raw.packartUrl).find((u) => typeof u === 'string');
  return {
    name,
    ...(id !== undefined ? { productId: String(id) } : {}),
    ...(typeof image === 'string' ? { imageUrl: image } : {}),
  };
}

function normalizeComponent(raw: unknown): RawFluidComponent | null {
  const item = expectRecord(raw);
  const name = cleanText(item.name);
  if (!name) return null;

  const volumes = arr(item.vehicleComponentVolumes)
    .filter(isRecord)
    .map((v) => ({
      value: str(v.value),
      unit: unitLabel(cleanText(v.unit)),
      condition: cleanText(v.condition),
    }))
    .filter((v) => v.value);
  const capacityText = volumes
    .map(
      (v) =>
        `${v.value}${v.unit ? ` ${v.unit}` : ''}${v.condition ? ` (${v.condition})` : ''}`,
    )
    .join('; ');
  const capacityL =
    volumes.length === 1 ? upperBound(volumes[0].value ?? '') : undefined;

  // El recomendado va primero: `finalizeComponents` le da el rol por la posición (D-453).
  const products: RawFluidProduct[] = [];
  let interval: string | undefined;
  const recommended = isRecord(item.recommendedProduct)
    ? item.recommendedProduct
    : undefined;
  if (recommended) {
    const product = normalizeProduct(recommended);
    if (product) products.push(product);
    const first = arr(recommended.serviceIntervals).find(isRecord);
    if (first) {
      const text = [cleanText(first.type), cleanText(first.name)]
        .filter(Boolean)
        .join(' ');
      if (text) interval = text;
    }
  }
  for (const alt of arr(item.alternateProducts).filter(isRecord)) {
    const product = normalizeProduct(alt);
    if (product) products.push(product);
    if (products.length >= 1 + MAX_ALTERNATES) break;
  }

  // Sin capacidad, productos ni notas no hay nada que enseñar.
  if (!capacityText && products.length === 0) return null;

  const code = cleanText(item.code);
  return {
    kind: castrolKind(name),
    label: name,
    capacityText,
    ...(capacityL !== undefined ? { capacityL } : {}),
    notes: code ? [`Código: ${code}`] : [],
    ...(interval ? { interval } : {}),
    products,
  };
}

@Injectable()
export class CastrolFluidsProvider implements FluidsProvider {
  readonly source = 'CASTROL' as const;
  private settings?: { fetchedAt: number; usable: boolean; captcha: boolean };

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private baseUrl() {
    return readBaseUrl(process.env.FLUIDS_CASTROL_BASE_URL);
  }

  isConfigured(): boolean {
    return this.baseUrl() !== undefined;
  }

  private request(path: string): Promise<unknown> {
    const base = this.baseUrl();
    if (!base) throw new FluidsSourceError('NOT_CONFIGURED');
    return fetchJson(`${base}${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        countryCode: 'ESP',
        languageCode: 'SPA',
        'User-Agent': fluidsUserAgent(),
      },
    });
  }

  /** La configuración del país se lee una vez por hora: si pide captcha, no se llama más. */
  private async ensureUsable(): Promise<void> {
    if (
      !this.settings ||
      this.now() - this.settings.fetchedAt >= SETTINGS_TTL_MS
    ) {
      const raw = expectRecord(
        await this.request('/data/countrySettings/currentCountrySetting'),
      );
      this.settings = {
        fetchedAt: this.now(),
        captcha: raw.captchaEnabled === true,
        usable: raw.licensePlateSearchEnabled === true,
      };
    }
    if (this.settings.captcha) throw new FluidsSourceError('CAPTCHA');
    if (!this.settings.usable) throw new FluidsSourceError('UNAVAILABLE');
  }

  async searchByPlate(plate: string): Promise<FluidVariant[]> {
    await this.ensureUsable();
    const raw = await this.request(
      `/usaLicensePlateSearch?text=${encodeURIComponent(plate)}&stateCode=SA`,
    );
    return expectArray(raw)
      .slice(0, FLUIDS_LIMITS.MAX_VARIANTS)
      .map(normalizeVariant);
  }

  async getProfile(sourceVehicleId: string): Promise<FluidComponent[]> {
    await this.ensureUsable();
    const raw = expectRecord(
      await this.request(
        `/recommendations?vehicleId=${encodeURIComponent(sourceVehicleId)}`,
      ),
    );
    const components = expectArray(raw.components)
      .map(normalizeComponent)
      .filter((c): c is RawFluidComponent => c !== null);
    return finalizeComponents(components);
  }
}
