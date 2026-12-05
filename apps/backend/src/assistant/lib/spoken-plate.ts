import { PLATE, stripAccents } from '../../estimations/lib/job-text';

/**
 * Normalizador de matrículas habladas o escritas ("uno dos tres cuatro be ce de",
 * "mil doscientos treinta y cuatro be de Barcelona ce de casa de de dinamarca", "M 1234 AB").
 * Determinista y sin IA. Lo que no reconoce no inventa: devuelve `plate: null`.
 */

const PLATE_EXACT = new RegExp(`^(?:${PLATE.source})$`, 'i');

/** Códigos provinciales del formato antiguo (prefijo). */
const PROVINCES = new Set(
  (
    'A AB AL AV B BA BI BU C CA CC CE CO CR CS CU GC GI GR GU H HU J L LE LO LU M MA ML MU NA O OR OU P PM PO ' +
    'S SA SE SG SO SS T TE TF TO V VA VI Z ZA'
  ).split(' '),
);

/** Provinciales de dos letras que además son palabras corrientes: no se aceptan como prefijo. */
const PROVINCES_AMBIGUOUS = new Set([
  'AL',
  'LE',
  'LO',
  'SE',
  'TE',
  'TO',
  'CA',
  'CO',
  'NA',
  'MA',
]);

/** Palabras de dos letras que no son letras de matrícula. */
const STOP_TWO = new Set([
  'la',
  'el',
  'en',
  'al',
  'lo',
  'le',
  'un',
  'es',
  'se',
  'si',
  'no',
  'me',
  'mi',
  'su',
  'ya',
  'ok',
  'ot',
  'os',
  'tu',
  'yo',
  'ni',
  'ha',
  'he',
  'va',
  'ir',
  'oh',
  'ay',
  'eh',
]);

const UNITS: Record<string, number> = {
  cero: 0,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
};
const TEENS: Record<string, number> = {
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
};
const TENS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
};
const HUNDREDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
};

/** Nombre hablado de cada letra → [letra, ambigua]. Ambigua = también es palabra corriente. */
const LETTER_NAMES: Record<string, [string, boolean]> = {
  be: ['B', false],
  ce: ['C', false],
  de: ['D', true],
  efe: ['F', false],
  ge: ['G', false],
  hache: ['H', false],
  jota: ['J', false],
  ka: ['K', false],
  ele: ['L', false],
  eme: ['M', false],
  ene: ['N', false],
  pe: ['P', false],
  cu: ['Q', false],
  erre: ['R', false],
  ese: ['S', true],
  te: ['T', true],
  uve: ['V', false],
  ve: ['V', true],
  equis: ['X', false],
  ye: ['Y', false],
  zeta: ['Z', false],
  zeda: ['Z', false],
};

const VOWEL_LIKE = new Set(['a', 'e', 'i', 'o', 'u', 'y']);

type SymBody =
  | { t: 'digits'; v: string }
  | { t: 'letters'; v: string; amb: boolean }
  | { t: 'other' };
/** Cada símbolo recuerda los tokens de los que sale: `[from, to)`. */
type Sym = SymBody & { from: number; to: number };

function tokenize(text: string): string[] {
  return stripAccents(text.toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

function under1000(tk: string[], start: number) {
  let value = 0;
  let pos = start;
  let matched = false;
  const hundred = HUNDREDS[tk[pos]];
  if (hundred !== undefined) {
    value += hundred;
    pos++;
    matched = true;
  }
  const tok = tk[pos];
  if (tok !== undefined) {
    if (TENS[tok] !== undefined) {
      value += TENS[tok];
      pos++;
      matched = true;
      const unit = UNITS[tk[pos + 1]];
      if (tk[pos] === 'y' && unit !== undefined && unit > 0) {
        value += unit;
        pos += 2;
      }
    } else if (TEENS[tok] !== undefined) {
      value += TEENS[tok];
      pos++;
      matched = true;
    } else if (UNITS[tok] !== undefined && (!matched || UNITS[tok] > 0)) {
      value += UNITS[tok];
      pos++;
      matched = true;
    }
  }
  return { value, next: pos, matched };
}

/** Un número dicho ("mil doscientos treinta y cuatro" → 1234) a partir de `start`, o null. */
function parseCardinal(
  tk: string[],
  start: number,
): { value: number; next: number } | null {
  let multiplier: number;
  let pos: number;
  if (tk[start] === 'mil') {
    multiplier = 1;
    pos = start + 1;
  } else {
    const head = under1000(tk, start);
    if (!head.matched) return null;
    if (tk[head.next] !== 'mil') return { value: head.value, next: head.next };
    multiplier = head.value;
    pos = head.next + 1;
  }
  const tail = under1000(tk, pos);
  return {
    value: multiplier * 1000 + (tail.matched ? tail.value : 0),
    next: tail.matched ? tail.next : pos,
  };
}

function isLetterWord(word: string) {
  return (
    word in LETTER_NAMES ||
    word === 'doble' ||
    word === 'griega' ||
    /^[a-z]$/.test(word)
  );
}

/** Letra deletreada que empieza en `i`: "be", "uve doble", "i griega", "be de Barcelona". */
function parseLetterName(
  tk: string[],
  i: number,
): { letter: string; amb: boolean; next: number } | null {
  const w = tk[i];
  let letter: string | null = null;
  let amb = false;
  let next = i + 1;

  if ((w === 'uve' || w === 've') && tk[i + 1] === 'doble') {
    letter = 'W';
    next = i + 2;
  } else if (w === 'doble' && (tk[i + 1] === 've' || tk[i + 1] === 'uve')) {
    letter = 'W';
    next = i + 2;
  } else if (w === 'i' && tk[i + 1] === 'griega') {
    letter = 'Y';
    next = i + 2;
  } else if (w in LETTER_NAMES) {
    [letter, amb] = LETTER_NAMES[w];
  } else {
    return null;
  }

  // "be de Barcelona": la palabra de apoyo empieza por la misma letra y no es otra letra.
  const support = tk[next + 1];
  if (
    tk[next] === 'de' &&
    support &&
    support[0] === letter.toLowerCase() &&
    !isLetterWord(support) &&
    !/^\d/.test(support)
  ) {
    return { letter, amb: false, next: next + 2 };
  }
  return { letter, amb, next };
}

function toSymbols(tk: string[]): Sym[] {
  const out: Sym[] = [];
  let i = 0;
  while (i < tk.length) {
    const body: SymBody[] = [];
    const next = readSymbols(tk, i, body);
    for (const sym of body) out.push({ ...sym, from: i, to: next });
    i = next;
  }
  return out;
}

/** Lee los símbolos que empiezan en el token `i` y devuelve el siguiente token por leer. */
function readSymbols(tk: string[], i: number, out: SymBody[]): number {
  const w = tk[i];
  if (/^\d+$/.test(w)) {
    out.push({ t: 'digits', v: w });
    return i + 1;
  }
  const compact = /^([a-z]{0,2})(\d{4})([a-z]{0,3})$/.exec(w);
  if (compact) {
    if (compact[1])
      out.push({ t: 'letters', v: compact[1].toUpperCase(), amb: false });
    out.push({ t: 'digits', v: compact[2] });
    if (compact[3])
      out.push({ t: 'letters', v: compact[3].toUpperCase(), amb: false });
    return i + 1;
  }
  const cardinal = parseCardinal(tk, i);
  if (cardinal) {
    out.push({ t: 'digits', v: String(cardinal.value) });
    return cardinal.next;
  }
  const named = parseLetterName(tk, i);
  if (named) {
    out.push({ t: 'letters', v: named.letter, amb: named.amb });
    return named.next;
  }
  if (/^[a-z]$/.test(w)) {
    out.push({ t: 'letters', v: w.toUpperCase(), amb: VOWEL_LIKE.has(w) });
  } else if (/^[bcdfghjklmnpqrstvwxyz]{2,3}$/.test(w)) {
    out.push({ t: 'letters', v: w.toUpperCase(), amb: false });
  } else if (/^[a-z]{2}$/.test(w) && !STOP_TWO.has(w)) {
    const upper = w.toUpperCase();
    out.push({
      t: 'letters',
      v: upper,
      amb: !PROVINCES.has(upper) || PROVINCES_AMBIGUOUS.has(upper),
    });
  } else {
    out.push({ t: 'other' });
  }
  return i + 1;
}

function mergeDigits(syms: Sym[]): Sym[] {
  const out: Sym[] = [];
  for (const s of syms) {
    const last = out[out.length - 1];
    if (s.t === 'digits' && last?.t === 'digits') {
      out[out.length - 1] = {
        t: 'digits',
        v: last.v + s.v,
        from: last.from,
        to: s.to,
      };
    } else {
      out.push(s);
    }
  }
  return out;
}

export interface ExtractedPlate {
  /** Matrícula completa normalizada (`1234BCD`, `M1234AB`) o null. */
  plate: string | null;
  /** Primer grupo de 4 dígitos, aunque la matrícula no esté completa ("la del 1234"). */
  digits: string | null;
}

interface PlateScan extends ExtractedPlate {
  /** Tokens `[from, to)` que forman la matrícula, si hay matrícula completa. */
  span: { from: number; to: number } | null;
}

/**
 * Safari transcribe «1234 BCD» como «un 234 BCD». Si un «un» delante de un grupo de 3 cifras
 * hace que aparezca una matrícula completa que lo incluye, se lee como «1». Mantiene el número
 * de tokens para no descuadrar los rangos de `replaceSpokenPlates`; sin esa matrícula, «un 2…»
 * es una frase corriente y no se toca.
 */
function scanTokens(tk: string[]): PlateScan {
  const plain = scanTokensPlain(tk);
  if (plain.plate) return plain;
  for (let i = 0; i < tk.length - 1; i++) {
    if (tk[i] !== 'un' || !/^\d{3}$/.test(tk[i + 1])) continue;
    const fixed = [...tk];
    fixed[i] = '1';
    const scan = scanTokensPlain(fixed);
    if (scan.plate && scan.span && scan.span.from <= i && scan.span.to > i + 1)
      return scan;
  }
  return plain;
}

function scanTokensPlain(tk: string[]): PlateScan {
  const syms = mergeDigits(toSymbols(tk));
  let firstDigits: string | null = null;

  for (let idx = 0; idx < syms.length; idx++) {
    const sym = syms[idx];
    if (sym.t !== 'digits' || sym.v.length !== 4) continue;
    firstDigits ??= sym.v;

    let suffix = '';
    let lastSuffix = idx;
    for (let j = idx + 1; j < syms.length; j++) {
      const s = syms[j];
      if (s.t !== 'letters' || suffix.length + s.v.length > 3) break;
      suffix += s.v;
      lastSuffix = j;
      if (suffix.length === 3) break;
    }

    if (
      suffix.length === 3 &&
      PLATE_EXACT.test(`${sym.v}${suffix}`) &&
      /^[BCDFGHJKLMNPRSTVWXYZ]{3}$/.test(suffix)
    ) {
      return {
        plate: `${sym.v}${suffix}`,
        digits: sym.v,
        span: { from: sym.from, to: syms[lastSuffix].to },
      };
    }

    let prefix = '';
    let firstPrefix = idx;
    for (let j = idx - 1; j >= 0; j--) {
      const s = syms[j];
      if (s.t !== 'letters' || s.amb || prefix.length + s.v.length > 2) break;
      prefix = s.v + prefix;
      firstPrefix = j;
    }
    if (
      prefix &&
      PROVINCES.has(prefix) &&
      suffix.length >= 1 &&
      suffix.length <= 2 &&
      PLATE_EXACT.test(`${prefix}${sym.v}${suffix}`)
    ) {
      return {
        plate: `${prefix}${sym.v}${suffix}`,
        digits: sym.v,
        span: { from: syms[firstPrefix].from, to: syms[lastSuffix].to },
      };
    }
  }
  return { plate: null, digits: firstDigits, span: null };
}

/** Busca una matrícula en un texto escrito o dictado. */
export function extractPlate(text: string): ExtractedPlate {
  const { plate, digits } = scanTokens(tokenize(text));
  return { plate, digits };
}

interface Word {
  tokens: string[];
  start: number;
  end: number;
}

/** Palabras del texto original con sus desplazamientos; sus tokens son los de `tokenize`. */
function wordsWithOffsets(text: string): Word[] {
  const words: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    const tokens = tokenize(m[0]);
    if (tokens.length > 0)
      words.push({
        tokens,
        start: m.index,
        end: m.index + m[0].length,
      });
  }
  return words;
}

const MAX_SPOKEN_PLATES = 3;

/**
 * Devuelve el texto con cada matrícula (dicha con palabras o escrita) sustituida por su forma
 * canónica (`1234 BCD`, `M 1234 AB`). Así el tokenizador de datos personales la reconoce y
 * al LLM le llega `[MATRICULA_n]` y no los dígitos ni las letras dictadas. Lo que no es una
 * matrícula completa se deja igual. No altera `extractPlate`.
 */
export function replaceSpokenPlates(text: string): string {
  let out = '';
  let rest = text;
  for (let n = 0; n < MAX_SPOKEN_PLATES; n++) {
    const words = wordsWithOffsets(rest);
    const owner: number[] = [];
    words.forEach((w, wi) => w.tokens.forEach(() => owner.push(wi)));
    const scan = scanTokens(words.flatMap((w) => w.tokens));
    if (!scan.plate || !scan.span) break;
    const first = words[owner[scan.span.from]];
    const last = words[owner[scan.span.to - 1]];
    out += rest.slice(0, first.start) + formatPlate(scan.plate);
    rest = rest.slice(last.end);
  }
  return out + rest;
}

export interface LocatedPlate {
  /** Matrícula normalizada (`1234BCD`). */
  plate: string;
  /** Posición en el texto original (la primera y la última palabra que la forman). */
  start: number;
  end: number;
}

/**
 * Dónde está cada matrícula (dicha con palabras o escrita) en el texto original, con las mismas
 * reglas y el mismo límite que `replaceSpokenPlates`, pero con desplazamientos absolutos. No
 * altera lo que devuelven `extractPlate` ni `replaceSpokenPlates`.
 */
export function locatePlates(text: string): LocatedPlate[] {
  const words = wordsWithOffsets(text);
  const found: LocatedPlate[] = [];
  let from = 0;
  for (let n = 0; n < MAX_SPOKEN_PLATES && from < words.length; n++) {
    const rest = words.slice(from);
    const owner: number[] = [];
    rest.forEach((w, wi) => w.tokens.forEach(() => owner.push(wi)));
    const scan = scanTokens(rest.flatMap((w) => w.tokens));
    if (!scan.plate || !scan.span) break;
    const first = owner[scan.span.from];
    const last = owner[scan.span.to - 1];
    found.push({
      plate: scan.plate,
      start: rest[first].start,
      end: rest[last].end,
    });
    from += last + 1;
  }
  return found;
}

/** Matrícula para comparar: mayúsculas, sin tildes, espacios ni guiones. */
export function normalizePlate(value: string | null | undefined): string {
  return stripAccents((value ?? '').toUpperCase()).replace(/[^A-Z0-9]/g, '');
}

/** Compara dos matrículas normalizando los dos lados. */
export function platesEqual(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = normalizePlate(a);
  return left.length > 0 && left === normalizePlate(b);
}

/** ¿La matrícula contiene esos dígitos? (coincidencia parcial "la del 1234"). */
export function plateContainsDigits(
  plate: string | null | undefined,
  digits: string,
): boolean {
  return digits.length > 0 && normalizePlate(plate).includes(digits);
}

/** Matrícula legible para mensajes: `1234 BCD`, `M 1234 AB`. */
export function formatPlate(plate: string): string {
  const p = normalizePlate(plate);
  const modern = /^(\d{4})([A-Z]{3})$/.exec(p);
  if (modern) return `${modern[1]} ${modern[2]}`;
  const old = /^([A-Z]{1,2})(\d{4})([A-Z]{1,2})$/.exec(p);
  if (old) return `${old[1]} ${old[2]} ${old[3]}`;
  return p;
}

/** Tramos de solo letras o solo dígitos de una matrícula normalizada ("AB123CD" → AB, 123, CD). */
export function plateRuns(value: string | null | undefined): string[] {
  return normalizePlate(value).match(/[A-Z]+|\d+/g) ?? [];
}

/**
 * Tramos con los que buscar en BD una matrícula completa que puede estar guardada con espacios
 * o guiones ("B MW 123", "AB-123-CD"): el tramo de dígitos más largo si tiene 3 o más (es el
 * más selectivo y los separadores casi nunca lo parten); si no, los tramos de 2 o más
 * caracteres (el de dígitos y el de letras más largos) y, como último recurso, el más largo.
 * El resultado es un OR de `contains`: quien lo use debe filtrar después con `platesEqual`.
 */
export function plateSearchKeys(plate: string | null | undefined): string[] {
  const runs = plateRuns(plate);
  const longest = (list: string[]) =>
    list.reduce((best, r) => (r.length > best.length ? r : best), '');
  const digits = longest(runs.filter((r) => /^\d/.test(r)));
  const letters = longest(runs.filter((r) => /^[A-Z]/.test(r)));
  if (digits.length >= 3) return [digits];
  const keys = [...new Set([digits, letters].filter((k) => k.length >= 2))];
  if (keys.length > 0) return keys;
  const any = longest(runs);
  return any ? [any] : [];
}

// ── Matrículas «no estándar» (extranjeras, antiguas o mal dictadas) ─────────────────────────────
// La agenda manual acepta cualquier texto como matrícula temporal; el asistente reconoce una
// escrita («7777 AA», «M 1234 AB», «AB 123 CD») cuando la precede un disparador claro.

/** Disparadores fuertes: «matrícula», «vehículo», «coche»… Aceptan 3 o más cifras. */
const STRONG_PLATE_TRIGGER =
  /(?<![\p{L}\p{N}])(?:matr[ií]cula|veh[ií]culo|coche|furgoneta|furg[oó]n|moto|cami[oó]n|turismo)\s+(?:(?:es|de|del|con)\s+)*/giu;
/** Disparadores débiles («la», «el»): exigen 4 o más cifras para no confundir «el 206 HDI». */
const WEAK_PLATE_TRIGGER = /(?<![\p{L}\p{N}])(?:la|el)\s+/giu;
/** Hasta 3 grupos alfanuméricos en MAYÚSCULAS separados por espacio o guion. */
const PLATE_CANDIDATE =
  /[A-Z0-9]{1,8}(?:[ -][A-Z0-9]{1,8}){0,2}(?![\p{L}\p{N}])/uy;
/** Grupos de letras que son unidades u otras siglas, no parte de una matrícula. */
const NOT_PLATE_LETTERS = new Set([
  'AM',
  'PM',
  'KM',
  'KG',
  'ML',
  'CL',
  'CM',
  'MM',
  'MIN',
  'HS',
  'HRS',
  'UD',
  'OT',
  'ITV',
  'DNI',
  'NIE',
  'CV',
  'KW',
]);
const MAX_NON_STANDARD_PLATES = 3;

function plateCandidateOk(raw: string, minDigits: number): boolean {
  const groups = raw.split(/[ -]/);
  if (groups.some((g) => NOT_PLATE_LETTERS.has(g.replace(/\d/g, ''))))
    return false;
  const compact = raw.replace(/[ -]/g, '');
  if (compact.length < 4 || compact.length > 10) return false;
  const digits = compact.replace(/\D/g, '').length;
  const letters = compact.replace(/[^A-Z]/g, '').length;
  if (digits < minDigits || digits > 6 || letters < 1) return false;
  if (/^\d{1,2}W\d{2}$/.test(compact)) return false; // viscosidad del aceite (5W30)
  return true;
}

/** Matrícula española completa: ya la trata `replaceSpokenPlates` y el tokenizador. */
const isStandardPlate = (raw: string) =>
  /^(\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}|[A-Z]{1,2}\d{4}[A-Z]{1,2})$/.test(
    raw.replace(/[ -]/g, ''),
  );

/**
 * Matrículas que no tienen formato español, tal como están escritas en el texto, cuando las
 * precede un disparador («matrícula», «vehículo», «coche», «la», «el»…): de 4 a 10 caracteres
 * en mayúsculas que mezclan cifras y letras (hasta 6 cifras). Se rechazan horas, teléfonos,
 * minutos, cantidades, fechas, números de OT y viscosidades (no llevan disparador, no mezclan
 * cifras y letras en mayúsculas o están en la lista de siglas). Devuelve como mucho 3.
 */
export function findNonStandardPlates(text: string): string[] {
  const found: string[] = [];
  const scan = (trigger: RegExp, minDigits: number) => {
    for (const m of text.matchAll(trigger)) {
      const start = (m.index ?? 0) + m[0].length;
      PLATE_CANDIDATE.lastIndex = start;
      const hit = PLATE_CANDIDATE.exec(text);
      if (!hit) continue;
      // Una cola de palabras en mayúsculas ("7777 AA CAMBIO") no es parte de la matrícula.
      let candidate = hit[0];
      if (isStandardPlate(candidate)) continue;
      while (candidate && !plateCandidateOk(candidate, minDigits)) {
        const cut = candidate.search(/[ -][A-Z0-9]+$/);
        if (cut < 0) {
          candidate = '';
          break;
        }
        candidate = candidate.slice(0, cut);
      }
      if (candidate && !found.includes(candidate)) found.push(candidate);
    }
  };
  scan(STRONG_PLATE_TRIGGER, 3);
  scan(WEAK_PLATE_TRIGGER, 4);
  return found.slice(0, MAX_NON_STANDARD_PLATES);
}
