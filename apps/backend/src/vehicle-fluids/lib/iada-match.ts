import { fold } from './fluid-kind';
import {
  FluidVariant,
  IadaCandidate,
  IadaCategory,
  IadaOption,
  IadaPreselect,
} from './fluid-profile.types';

/** Cruce (puro) del vehículo de un proveedor con los selectores de IADA. */

interface Years {
  yearFrom?: number;
  yearTo?: number;
}

/** Solape inclusivo; un extremo ausente es abierto (p. ej. «2018- » llega hasta hoy). */
export function yearsOverlap(a: Years, b: Years): boolean {
  const aFrom = a.yearFrom ?? -Infinity;
  const aTo = a.yearTo ?? Infinity;
  const bFrom = b.yearFrom ?? -Infinity;
  const bTo = b.yearTo ?? Infinity;
  return aFrom <= bTo && bFrom <= aTo;
}

function sameYears(a: Years, b: Years): boolean {
  return a.yearFrom === b.yearFrom && a.yearTo === b.yearTo;
}

/** Nombre sin el aparte entre paréntesis: «Audi (EU)» -> «audi». */
function brand(value: string): string {
  return fold(value.replace(/\([^)]*\)/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Marca de IADA con el mismo nombre que la de Castrol (sin tildes ni mayúsculas). */
export function pickMake(
  make: string,
  makes: IadaOption[],
): IadaOption | undefined {
  const wanted = fold(make).trim();
  if (!wanted) return undefined;
  return makes.find((m) => fold(m.name).trim() === wanted);
}

/** `true` si `name` empieza por `prefix` y a continuación hay fin, «,» o espacio. */
function startsWithWord(name: string, prefix: string): boolean {
  const n = fold(name);
  const p = fold(prefix).trim();
  if (!p || !n.startsWith(p)) return false;
  const next = n.charAt(p.length);
  return next === '' || next === ',' || next === ' ';
}

/** Modelos de IADA que empiezan por el modelo/serie del proveedor y solapan en años. */
export function pickModels(
  model: string,
  years: Years,
  models: IadaOption[],
): IadaOption[] {
  return models.filter(
    (m) => startsWithWord(m.name, model) && yearsOverlap(m, years),
  );
}

export interface IadaTypeGroup {
  category: IadaCategory;
  make: IadaOption;
  model: IadaOption;
  types: IadaOption[];
}

export type IadaMatch =
  | { status: 'MATCHED'; candidate: IadaCandidate }
  | { status: 'AMBIGUOUS'; candidates: IadaCandidate[] }
  | { status: 'NONE' };

/** Texto que se guarda y se enseña: marca de IADA + tipo (con años). */
export function iadaVehicleLabel(make: IadaOption, type: IadaOption): string {
  return `${make.label} ${type.label}`;
}

function toCandidate(
  category: IadaCategory,
  make: IadaOption,
  model: IadaOption,
  type: IadaOption,
): IadaCandidate {
  const candidate: IadaCandidate = {
    typeId: type.id,
    category,
    label: iadaVehicleLabel(make, type),
    make: make.label,
    model: model.name,
    type: type.name,
  };
  if (type.yearFrom !== undefined) candidate.yearFrom = type.yearFrom;
  if (type.yearTo !== undefined) candidate.yearTo = type.yearTo;
  return candidate;
}

/**
 * Tipo exacto (sin el sufijo de años) y años solapados. IADA repite el mismo tipo en rangos
 * contiguos (2018-2020 y 2020-2025): si hay varios, gana el de años idénticos; si queda uno,
 * es único. Sin candidatos: NONE.
 */
export function pickType(
  variant: FluidVariant,
  groups: IadaTypeGroup[],
  maxCandidates = 20,
): IadaMatch {
  const wanted = fold(variant.type).replace(/\s+/g, ' ').trim();
  const found: Array<{ candidate: IadaCandidate; type: IadaOption }> = [];
  for (const { category, make, model, types } of groups) {
    for (const type of types) {
      if (fold(type.name).replace(/\s+/g, ' ').trim() !== wanted) continue;
      if (!yearsOverlap(type, variant)) continue;
      found.push({ candidate: toCandidate(category, make, model, type), type });
    }
  }
  if (found.length === 0) return { status: 'NONE' };
  let pool = found;
  if (pool.length > 1) {
    const identical = pool.filter((f) => sameYears(f.type, variant));
    if (identical.length > 0) pool = identical;
  }
  if (pool.length === 1)
    return { status: 'MATCHED', candidate: pool[0].candidate };
  return {
    status: 'AMBIGUOUS',
    candidates: pool.slice(0, maxCandidates).map((f) => f.candidate),
  };
}

/** Marca de IADA para la de TotalEnergies: nombre sin paréntesis igual; prefiere «(EU)». */
export function pickPreselectMake(
  manufacturer: string,
  makes: IadaOption[],
): IadaOption | undefined {
  const wanted = brand(manufacturer);
  if (!wanted) return undefined;
  const same = makes.filter((m) => brand(m.name) === wanted);
  return same.find((m) => /\(\s*eu\s*\)/i.test(m.name)) ?? same[0];
}

/** Marca y modelos (serie o modelo del proveedor, años solapados) para precargar los selectores. */
export function buildPreselect(
  category: IadaCategory,
  make: IadaOption,
  series: string,
  years: Years,
  models: IadaOption[],
): IadaPreselect {
  return {
    category,
    makeId: make.id,
    make: make.label,
    models: pickModels(series, years, models).map((m) => ({
      modelId: m.id,
      label: m.label,
      ...(m.yearFrom !== undefined ? { yearFrom: m.yearFrom } : {}),
      ...(m.yearTo !== undefined ? { yearTo: m.yearTo } : {}),
    })),
  };
}
