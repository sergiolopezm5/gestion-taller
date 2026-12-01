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
export const PHONE = /(?:\+?\d[\s-]?){9,}/g;
export const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;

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

export type PersonalDataMap = Record<string, string>;

const plateKey = (value: string) => value.replace(/[\s-]/g, '').toUpperCase();
const phoneKey = (value: string) => value.replace(/[\s.\-()]/g, '');

/**
 * Patrones propios de la tokenización (más amplios que PHONE, que usa `sanitizeForAi`):
 * teléfonos con separadores espacio, punto, guion o paréntesis ("600.123.456", "(600) 12 34 56",
 * "+34 600-12-34-56") y DNI/NIE ("12345678Z", "X1234567L", con espacio o guion).
 */
const PHONE_TOKEN = /(?:\+?\(?\d[\s.\-()]{0,2}){9,}/g;
const DNI_TOKEN = /\b(?:\d{8}|[XYZ][\s-]?\d{7})[\s-]?[A-Z]\b/gi;

/**
 * Sustituye matrículas, teléfonos, DNI/NIE y correos por marcadores numerados
 * ([MATRICULA_1], [TELEFONO_1], [DNI_1], [CORREO_1]) para enviar el texto a la IA.
 * `map` permite reinyectar los valores originales en la respuesta.
 * Riesgo residual: un teléfono dictado con palabras ("seis cero cero ...") no se detecta.
 */
export function tokenizePersonalData(text: string): { text: string; map: PersonalDataMap } {
  const map: PersonalDataMap = {};
  const seen = new Map<string, string>();
  const counters: Record<string, number> = {};
  const marker = (kind: string, raw: string, key: string) => {
    const id = `${kind}:${key}`;
    const known = seen.get(id);
    if (known) return known;
    counters[kind] = (counters[kind] ?? 0) + 1;
    const token = `[${kind}_${counters[kind]}]`;
    seen.set(id, token);
    map[token] = raw.trim();
    return token;
  };
  // Orden: correo, teléfono, matrícula (igual que sanitizeForAi).
  const out = (text ?? '')
    .replace(new RegExp(EMAIL.source, 'g'), (m) => marker('CORREO', m, m.toLowerCase()))
    .replace(new RegExp(DNI_TOKEN.source, 'gi'), (m) =>
      marker('DNI', m, m.replace(/[\s-]/g, '').toUpperCase()),
    )
    .replace(new RegExp(PHONE_TOKEN.source, 'g'), (m) => {
      const tail = /[\s.\-()]*$/.exec(m)?.[0] ?? '';
      const phone = m.slice(0, m.length - tail.length);
      return marker('TELEFONO', phone, phoneKey(phone)) + tail;
    })
    .replace(new RegExp(PLATE.source, 'gi'), (m) => marker('MATRICULA', m, plateKey(m)));
  return { text: out, map };
}

/** Devuelve los valores originales en lugar de los marcadores. */
export function reinjectPersonalData(text: string, map: PersonalDataMap) {
  return text.replace(/\[(?:MATRICULA|TELEFONO|CORREO|DNI)_\d+\]/g, (token) => map[token] ?? token);
}

/** ¿El valor es exactamente un marcador generado por tokenizePersonalData? */
export function isPersonalDataMarker(value: string, map: PersonalDataMap) {
  return Object.prototype.hasOwnProperty.call(map, value.trim());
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
