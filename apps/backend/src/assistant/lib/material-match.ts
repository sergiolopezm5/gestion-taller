import { jobSimilarity, jobTokens } from '../../estimations/lib/job-text';
import { AssistantUnit } from './assistant-actions.parser';

/** Material del catálogo con lo justo para puntuar y mostrar. */
export interface MaterialCandidate {
  id: string;
  name: string;
  brand: string | null;
  unit: string | null;
  sku: string | null;
  ean: string | null;
  manufacturerRef: string | null;
  inventoryItem: { id: string } | null;
}

export interface RankedMaterial {
  material: MaterialCandidate;
  /** Fracción de las palabras de la búsqueda presentes en el material (0-1). */
  coverage: number;
  score: number;
  exactCode: boolean;
}

/** Mínimo de palabras de la búsqueda que debe tener un material para proponerse. */
export const MATERIAL_MIN_COVERAGE = 0.5;
/** Diferencia mínima con el segundo para dar el mejor por claro. */
export const MATERIAL_CLEAR_GAP = 0.1;

/** Quita guiones entre alfanuméricos: "5W-30" y "5W30" cuentan igual. */
function compact(value: string): string {
  return value.replace(/(?<=[A-Za-z0-9])[-_](?=[A-Za-z0-9])/g, '');
}

/** Palabras significativas de un texto de material o de búsqueda. */
export function materialTokens(value: string): string[] {
  return jobTokens(compact(value));
}

const UNIT_ALIASES: Record<string, AssistantUnit> = {
  ud: 'ud',
  uds: 'ud',
  u: 'ud',
  unidad: 'ud',
  unidades: 'ud',
  pieza: 'ud',
  piezas: 'ud',
  l: 'L',
  lt: 'L',
  lts: 'L',
  litro: 'L',
  litros: 'L',
  ml: 'ml',
  cl: 'cl',
  centilitro: 'cl',
  centilitros: 'cl',
  mililitro: 'ml',
  mililitros: 'ml',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogramo: 'kg',
  kilogramos: 'kg',
  g: 'g',
  gr: 'g',
  gramo: 'g',
  gramos: 'g',
  cm: 'cm',
  centimetro: 'cm',
  centimetros: 'cm',
  centímetro: 'cm',
  centímetros: 'cm',
  mm: 'mm',
  milimetro: 'mm',
  milimetros: 'mm',
  milímetro: 'mm',
  milímetros: 'mm',
  m: 'm',
  mt: 'm',
  metro: 'm',
  metros: 'm',
};

/** Unidad del catálogo o dictada → una de las unidades del esquema; null si no se reconoce. */
export function canonicalUnit(
  unit: string | null | undefined,
): AssistantUnit | null {
  if (!unit) return null;
  return UNIT_ALIASES[unit.trim().toLowerCase().replace(/\.$/, '')] ?? null;
}

function codesOf(m: MaterialCandidate): string[] {
  return [m.sku, m.ean, m.manufacturerRef]
    .filter((c): c is string => !!c)
    .map((c) => c.trim().toLowerCase());
}

/** Etiqueta de una opción: "nombre · ref. XXXX". */
export function materialLabel(m: MaterialCandidate): string {
  const ref = m.sku ?? m.manufacturerRef ?? m.ean;
  return ref ? `${m.name} · ref. ${ref}` : m.name;
}

/** Puntúa y ordena los materiales para una búsqueda; solo los que superan la cobertura mínima. */
export function rankMaterials(
  query: string,
  materials: MaterialCandidate[],
): RankedMaterial[] {
  const wanted = materialTokens(query);
  const rawWords = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
  const wholeQuery = query.trim().toLowerCase();
  const ranked: RankedMaterial[] = [];
  for (const material of materials) {
    const codes = codesOf(material);
    const exactCode =
      codes.includes(wholeQuery) || rawWords.some((w) => codes.includes(w));
    const have = materialTokens(
      `${material.name} ${material.brand ?? ''} ${codes.join(' ')}`,
    );
    const haveSet = new Set(have);
    const shared = wanted.filter((t) => haveSet.has(t)).length;
    const coverage = wanted.length ? shared / wanted.length : 0;
    if (!exactCode && coverage < MATERIAL_MIN_COVERAGE) continue;
    const score = exactCode
      ? 2
      : 0.8 * coverage + 0.2 * jobSimilarity(wanted, have);
    ranked.push({ material, coverage, score, exactCode });
  }
  return ranked.sort((a, b) => b.score - a.score);
}

/** El mejor es claro si cubre toda la búsqueda (o es un código exacto) y saca ventaja al segundo. */
export function pickClearMaterial(
  ranked: RankedMaterial[],
): RankedMaterial | null {
  const [top, second] = ranked;
  if (!top) return null;
  if (!top.exactCode && top.coverage < 0.999) return null;
  if (second && top.score - second.score < MATERIAL_CLEAR_GAP) return null;
  return top;
}
