import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidComponent,
  FluidKind,
  FluidsProvider,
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
import { cleanText, finalizeComponents } from '../lib/text';

const SETTINGS_TTL_MS = 60 * 60 * 1000;
const MAX_ALTERNATES = 5;

/** Texto sin tildes y en minúsculas, para clasificar por nombre. */
function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function castrolKind(name: string): FluidKind {
  const n = fold(name);
  if (/diferencial|transferencia/.test(n)) return 'OTHER';
  if (/transmision|caja de cambio|cambio/.test(n)) {
    if (/manual/.test(n)) return 'MANUAL_GEARBOX';
    if (/automatic/.test(n)) return 'AUTO_GEARBOX';
    return 'OTHER';
  }
  if (/refrigera/.test(n)) return 'COOLANT';
  if (/freno|embrague/.test(n)) return 'BRAKE';
  if (/direccion/.test(n)) return 'POWER_STEERING';
  if (/aire|climatiza/.test(n)) return 'AC';
  if (/grasa|engrase/.test(n)) return 'GREASE';
  if (/^motor/.test(n)) return 'ENGINE_OIL';
  return 'OTHER';
}

/** «3,6-3,9» -> 3.9 (límite superior); «2,2» -> 2.2. */
function upperBound(value: string): number | undefined {
  const parts = value
    .split('-')
    .map((p) => Number(p.trim().replace(',', '.')))
    .filter((n) => Number.isFinite(n));
  return parts.length ? Math.max(...parts) : undefined;
}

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

function normalizeComponent(raw: unknown): FluidComponent | null {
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

  const products: FluidComponent['products'] = [];
  let interval: string | undefined;
  const recommended = isRecord(item.recommendedProduct)
    ? item.recommendedProduct
    : undefined;
  if (recommended) {
    const productName = cleanText(recommended.name);
    if (productName) products.push({ name: productName, note: 'Recomendado' });
    const first = arr(recommended.serviceIntervals).find(isRecord);
    if (first) {
      const text = [cleanText(first.type), cleanText(first.name)]
        .filter(Boolean)
        .join(' ');
      if (text) interval = text;
    }
  }
  for (const alt of arr(item.alternateProducts).filter(isRecord)) {
    const productName = cleanText(alt.name);
    if (productName) products.push({ name: productName });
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
      .filter((c): c is FluidComponent => c !== null);
    return finalizeComponents(components);
  }
}
