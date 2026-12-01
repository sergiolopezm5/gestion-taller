import { createHash } from 'node:crypto';

/** Palabras que no aportan al comparar trabajos ("cambio de las pastillas" ≈ "cambiar pastillas"). */
const STOP_WORDS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'a', 'al', 'en', 'con', 'por', 'para', 'un', 'una',
  'unos', 'unas', 'lo', 'su', 'sus', 'se', 'que', 'cambio', 'cambiar', 'sustitucion', 'sustituir', 'reemplazo',
  'reemplazar', 'revisar', 'comprobar', 'montar', 'montaje', 'poner', 'nuevo', 'nueva', 'nuevos', 'nuevas',
]);

/** Sinónimos frecuentes en el taller, para que cuenten como el mismo trabajo. */
const SYNONYMS: Record<string, string> = {
  pastilla: 'pastillas',
  disco: 'discos',
  neumatico: 'neumaticos',
  rueda: 'neumaticos',
  ruedas: 'neumaticos',
  cubiertas: 'neumaticos',
  amortiguador: 'amortiguadores',
  filtros: 'filtro',
  delantera: 'delanteros',
  delanteras: 'delanteros',
  delantero: 'delanteros',
  trasera: 'traseros',
  traseras: 'traseros',
  trasero: 'traseros',
  diagnostico: 'diagnosis',
  revision: 'mantenimiento',
  bujia: 'bujias',
  correa: 'distribucion',
  kit: '',
  aa: 'aire',
};

export function stripAccents(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function jobTokens(value: string): string[] {
  const words = stripAccents(value.toLowerCase())
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => SYNONYMS[word] ?? word)
    .filter((word) => word && !STOP_WORDS.has(word) && word.length > 1);
  return [...new Set(words)].sort();
}

/** Nombre normalizado: tokens significativos ordenados. */
export function normalizeJobName(value: string) {
  return jobTokens(value).join(' ');
}

/** Parecido entre dos trabajos (Jaccard de tokens, 0–1). */
export function jobSimilarity(a: string[], b: string[]) {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  const shared = a.filter((token) => setB.has(token)).length;
  return shared / (a.length + b.length - shared);
}

export type VehicleProfile = {
  brand: string | null;
  model: string | null;
  year: number | null;
  engine: string | null;
  fuel: string | null;
  km: number | null;
};

export function normalizeLabel(value: string | null | undefined) {
  const text = stripAccents((value ?? '').toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim();
  return text || null;
}

/** Huella estable de trabajo + vehículo (para la caché de la IA). Sin datos personales. */
export function estimateFingerprint(jobName: string, vehicle: VehicleProfile) {
  const yearBucket = vehicle.year ? Math.floor(vehicle.year / 5) * 5 : '';
  const raw = [
    normalizeJobName(jobName),
    normalizeLabel(vehicle.brand),
    normalizeLabel(vehicle.model),
    normalizeLabel(vehicle.engine),
    vehicle.fuel ?? '',
    yearBucket,
  ].join('|');
  return createHash('sha1').update(raw).digest('hex');
}

export const PLATE = /\b\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b|\b[A-Z]{1,2}[\s-]?\d{4}[\s-]?[A-Z]{1,2}\b/gi;
const PHONE = /(?:\+?\d[\s-]?){9,}/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;

/** Quita matrículas, teléfonos y correos antes de enviar texto a la IA. */
export function sanitizeForAi(value: string | null | undefined, maxLength = 300) {
  if (!value) return '';
  return value
    .replace(EMAIL, '[correo]')
    .replace(PHONE, '[teléfono]')
    .replace(PLATE, '[matrícula]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/** Palabras que suelen implicar subir el coche al elevador. */
const LIFT_WORDS = [
  'freno', 'frenos', 'pastillas', 'discos', 'neumatico', 'neumaticos', 'rueda', 'ruedas', 'embrague', 'escape',
  'amortiguador', 'amortiguadores', 'suspension', 'rotula', 'rotulas', 'transmision', 'palier', 'cardan', 'aceite',
  'carter', 'caja de cambios', 'silentblock', 'catalizador', 'alineado', 'equilibrado', 'bajos', 'tren delantero',
];

export function requiresLiftByRule(text: string) {
  const lower = stripAccents(text.toLowerCase());
  return LIFT_WORDS.some((word) => lower.includes(word));
}
