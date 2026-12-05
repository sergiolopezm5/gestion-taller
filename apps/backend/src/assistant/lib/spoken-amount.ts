import type { AssistantUnit } from './assistant-actions.parser';
import { convertQuantity } from './unit-conversion';
import {
  Folded,
  Span,
  foldWithMap,
  overlapsAny,
  spanOfFolded,
} from './text-fold';

/**
 * Duraciones y cantidades dictadas, con su posición en la frase original (T-0027a, D-228):
 * «tres horas», «media hora», «hora y media», «90 minutos», «dos filtros», «500 ml», «medio litro».
 * Solo localiza: el valor que manda es el que devolvió el analizador, y estas funciones sirven
 * para encontrar en qué trozo del texto se dijo. Lo que no reconocen no se inventa.
 */

/** Números de 0 a 30 dichos con palabras (ya sin tildes), también como horas y días. */
export const SMALL_NUMBER_WORDS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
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
  veintiun: 21,
  veintiuno: 21,
  veintiuna: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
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

export interface LocatedAmount<T> {
  /** Posición en el texto original. */
  start: number;
  end: number;
  value: T;
}

interface Token {
  word: string;
  /** Índices en el texto plegado. */
  from: number;
  to: number;
}

/** Palabras y números (con decimales «1,5» o «1.5») del texto plegado. */
function tokenize(folded: Folded): Token[] {
  return Array.from(
    folded.text.matchAll(/[\p{L}\p{N}]+(?:[.,]\p{N}+)?/gu),
    (m) => ({
      word: m[0],
      from: m.index,
      to: m.index + m[0].length,
    }),
  );
}

interface Num {
  value: number;
  /** Índice del siguiente token. */
  next: number;
  /** Dicho con cifras («4») y no con palabras («cuatro»). */
  digits: boolean;
}

function under100(
  tk: Token[],
  i: number,
): { value: number; next: number } | null {
  const w = tk[i]?.word;
  if (w === undefined) return null;
  if (w in TENS) {
    const unit = SMALL_NUMBER_WORDS[tk[i + 2]?.word ?? ''];
    if (tk[i + 1]?.word === 'y' && unit !== undefined && unit > 0 && unit < 10)
      return { value: TENS[w] + unit, next: i + 3 };
    return { value: TENS[w], next: i + 1 };
  }
  if (w in SMALL_NUMBER_WORDS)
    return { value: SMALL_NUMBER_WORDS[w], next: i + 1 };
  return null;
}

function under1000(
  tk: Token[],
  i: number,
): { value: number; next: number } | null {
  const w = tk[i]?.word;
  if (w !== undefined && w in HUNDREDS) {
    const rest = under100(tk, i + 1);
    // «cero» detrás de un cien no es un número.
    return rest && rest.value > 0
      ? { value: HUNDREDS[w] + rest.value, next: rest.next }
      : { value: HUNDREDS[w], next: i + 1 };
  }
  return under100(tk, i);
}

/** Número que empieza en el token `i`: cifras, o palabras hasta 9.999 («mil doscientos»). */
function numberAt(tk: Token[], i: number): Num | null {
  const w = tk[i]?.word;
  if (w === undefined) return null;
  if (/^\d+(?:[.,]\d+)?$/.test(w))
    return { value: Number(w.replace(',', '.')), next: i + 1, digits: true };
  if (w === 'mil') {
    const tail = under1000(tk, i + 1);
    return {
      value: 1000 + (tail?.value ?? 0),
      next: tail?.next ?? i + 1,
      digits: false,
    };
  }
  const head = under1000(tk, i);
  if (!head) return null;
  if (tk[head.next]?.word === 'mil') {
    const tail = under1000(tk, head.next + 1);
    return {
      value: head.value * 1000 + (tail?.value ?? 0),
      next: tail?.next ?? head.next + 1,
      digits: false,
    };
  }
  return { value: head.value, next: head.next, digits: false };
}

const HOUR_WORDS = new Set(['hora', 'horas', 'h', 'hr', 'hrs']);
const MINUTE_WORDS = new Set(['minuto', 'minutos', 'min', 'mins']);
const HALF_WORDS = new Set(['media', 'medio']);

/** Cifra y palabra pegadas («2h», «30min», «500ml»): [número, resto]. */
function glued(word: string): [number, string] | null {
  const m = /^(\d+(?:[.,]\d+)?)([a-z]+)$/.exec(word);
  return m ? [Number(m[1].replace(',', '.')), m[2]] : null;
}

const toOriginal = (folded: Folded, tk: Token[], a: number, b: number): Span =>
  spanOfFolded(folded, tk[a].from, tk[b].to);

/**
 * Duraciones dichas, con los minutos que valen: «tres horas», «hora y media», «media hora»,
 * «dos horas y media», «una hora y cuarto», «2 horas 30 minutos», «90 minutos», «cuarto de hora».
 * Una cifra suelta o «a las 9» no es una duración: hace falta la unidad.
 */
export function locateDurations(text: string): LocatedAmount<number>[] {
  const folded = foldWithMap(text, { keepPunctuation: true });
  const tk = tokenize(folded);
  const out: LocatedAmount<number>[] = [];
  const push = (a: number, b: number, minutes: number) => {
    const rounded = Math.round(minutes);
    if (rounded < 1 || rounded > 2400) return;
    const [start, end] = toOriginal(folded, tk, a, b);
    out.push({ start, end, value: rounded });
  };

  for (let i = 0; i < tk.length; i++) {
    const w = tk[i].word;

    // «media hora», «cuarto de hora», «tres cuartos de hora»
    if (HALF_WORDS.has(w) && HOUR_WORDS.has(tk[i + 1]?.word ?? '')) {
      push(i, i + 1, 30);
      i += 1;
      continue;
    }
    if (
      w === 'cuarto' &&
      tk[i + 1]?.word === 'de' &&
      tk[i + 2]?.word === 'hora'
    ) {
      push(i, i + 2, 15);
      i += 2;
      continue;
    }
    if (
      w === 'tres' &&
      tk[i + 1]?.word === 'cuartos' &&
      tk[i + 2]?.word === 'de' &&
      tk[i + 3]?.word === 'hora'
    ) {
      push(i, i + 3, 45);
      i += 3;
      continue;
    }
    // «hora y media» (con número delante lo trata el caso de abajo)
    if (w === 'hora' && tk[i + 1]?.word === 'y') {
      const extra = tk[i + 2]?.word;
      if (extra === 'media') {
        push(i, i + 2, 90);
        i += 2;
        continue;
      }
      if (extra === 'cuarto') {
        push(i, i + 2, 75);
        i += 2;
        continue;
      }
    }

    // Número + unidad de tiempo, con «2h» o «30min» pegados.
    let hours: number | null = null;
    let minutes: number | null = null;
    let last = i;
    const g = glued(w);
    if (g && HOUR_WORDS.has(g[1])) {
      hours = g[0];
    } else if (g && MINUTE_WORDS.has(g[1])) {
      minutes = g[0];
    } else {
      const n = numberAt(tk, i);
      const unit = n ? tk[n.next]?.word : undefined;
      if (n && unit !== undefined && HOUR_WORDS.has(unit)) {
        hours = n.value;
        last = n.next;
      } else if (n && unit !== undefined && MINUTE_WORDS.has(unit)) {
        minutes = n.value;
        last = n.next;
      }
    }
    if (hours === null && minutes === null) continue;

    let total = (hours ?? 0) * 60 + (minutes ?? 0);
    if (hours !== null) {
      // «dos horas y media», «una hora y cuarto», «dos horas y 30 minutos», «2 horas 30 minutos»
      let j = last + 1;
      if (tk[j]?.word === 'y') j += 1;
      const tail = tk[j]?.word;
      if (tail === 'media') {
        total += 30;
        last = j;
      } else if (tail === 'cuarto') {
        total += 15;
        last = j;
      } else {
        const extra = numberAt(tk, j);
        const gl = glued(tail ?? '');
        if (extra && MINUTE_WORDS.has(tk[extra.next]?.word ?? '')) {
          total += extra.value;
          last = extra.next;
        } else if (gl && MINUTE_WORDS.has(gl[1])) {
          total += gl[0];
          last = j;
        }
      }
    }
    push(i, last, total);
    i = last;
  }
  return out;
}

export interface SpokenQuantity {
  quantity: number;
  /** `null` si se dijo sin unidad («dos filtros»). */
  unit: AssistantUnit | null;
}

/** Unidades del esquema y cómo se dicen. `strict`: abreviaturas que solo valen detrás de una cifra. */
const UNIT_WORDS: Record<string, { unit: AssistantUnit; strict?: boolean }> = {
  ud: { unit: 'ud' },
  uds: { unit: 'ud' },
  unidad: { unit: 'ud' },
  unidades: { unit: 'ud' },
  l: { unit: 'L', strict: true },
  lt: { unit: 'L', strict: true },
  lts: { unit: 'L', strict: true },
  litro: { unit: 'L' },
  litros: { unit: 'L' },
  ml: { unit: 'ml' },
  mililitro: { unit: 'ml' },
  mililitros: { unit: 'ml' },
  cl: { unit: 'cl' },
  centilitro: { unit: 'cl' },
  centilitros: { unit: 'cl' },
  kg: { unit: 'kg' },
  kgs: { unit: 'kg' },
  kilo: { unit: 'kg' },
  kilos: { unit: 'kg' },
  kilogramo: { unit: 'kg' },
  kilogramos: { unit: 'kg' },
  g: { unit: 'g', strict: true },
  gr: { unit: 'g', strict: true },
  grs: { unit: 'g', strict: true },
  gramo: { unit: 'g' },
  gramos: { unit: 'g' },
  m: { unit: 'm', strict: true },
  metro: { unit: 'm' },
  metros: { unit: 'm' },
  cm: { unit: 'cm' },
  centimetro: { unit: 'cm' },
  centimetros: { unit: 'cm' },
  mm: { unit: 'mm' },
  milimetro: { unit: 'mm' },
  milimetros: { unit: 'mm' },
};

/** Palabras que, detrás de un número, indican que no es una cantidad de material. */
const NOT_A_COUNT = new Set([
  ...HOUR_WORDS,
  ...MINUTE_WORDS,
  'dia',
  'dias',
  'semana',
  'semanas',
  'mes',
  'meses',
  'ano',
  'anos',
  'km',
  'kilometro',
  'kilometros',
  'euro',
  'euros',
  'de',
  'del',
  'a',
  'y',
  'o',
  'por',
  'en',
  'para',
  'con',
  'la',
  'el',
  'las',
  'los',
  'veces',
  'vez',
  'cuartos',
]);

/**
 * Cantidades dichas: «500 ml», «dos litros», «medio litro», «litro y medio», «4 L» y, sin
 * unidad, «dos filtros» o «4 bujías» (la posición es la del número). «un filtro» no se localiza:
 * el 1 solo vale con cifra o con unidad explícita («1 filtro», «un litro»).
 */
export function locateQuantities(
  text: string,
): LocatedAmount<SpokenQuantity>[] {
  const folded = foldWithMap(text, { keepPunctuation: true });
  const tk = tokenize(folded);
  const out: LocatedAmount<SpokenQuantity>[] = [];
  const push = (a: number, b: number, value: SpokenQuantity) => {
    if (!(value.quantity > 0) || value.quantity > 9999) return;
    const [start, end] = toOriginal(folded, tk, a, b);
    out.push({ start, end, value });
  };

  for (let i = 0; i < tk.length; i++) {
    const w = tk[i].word;

    // «medio litro»
    if (HALF_WORDS.has(w)) {
      const u = UNIT_WORDS[tk[i + 1]?.word ?? ''];
      if (u && !u.strict && u.unit !== 'ud') {
        push(i, i + 1, { quantity: 0.5, unit: u.unit });
        i += 1;
      }
      continue;
    }

    // «500ml», «4L» pegados
    const g = glued(w);
    if (g) {
      const u = UNIT_WORDS[g[1]];
      if (u) push(i, i, { quantity: g[0], unit: u.unit });
      continue;
    }

    const n = numberAt(tk, i);
    if (!n) continue;
    const prev = tk[i - 1]?.word;
    // «a las 9»: una hora, no una cantidad.
    if (prev === 'las' || prev === 'la') {
      i = n.next - 1;
      continue;
    }
    const nextWord = tk[n.next]?.word;
    const u = nextWord !== undefined ? UNIT_WORDS[nextWord] : undefined;
    if (u && (!u.strict || n.digits)) {
      let quantity = n.value;
      let last = n.next;
      // «dos litros y medio»
      if (
        tk[last + 1]?.word === 'y' &&
        HALF_WORDS.has(tk[last + 2]?.word ?? '')
      ) {
        quantity += 0.5;
        last += 2;
      }
      push(i, last, { quantity, unit: u.unit });
      i = last;
      continue;
    }
    if (
      nextWord !== undefined &&
      !NOT_A_COUNT.has(nextWord) &&
      !(n.value === 1 && !n.digits) &&
      !(n.value === 0)
    ) {
      push(i, n.next - 1, { quantity: n.value, unit: null });
    }
    i = n.next - 1;
  }
  return out;
}

/**
 * ¿Una cantidad localizada es la que devolvió el analizador? Misma cantidad y, si las dos traen
 * unidad, la misma o convertible («500 ml» = 0,5 L). Sin unidad en una de ellas, basta la cifra.
 */
export function quantityMatches(
  found: SpokenQuantity,
  wanted: { quantity: number; unit: AssistantUnit | null },
): boolean {
  if (found.unit && wanted.unit && found.unit !== wanted.unit) {
    const converted = convertQuantity(found.quantity, found.unit, wanted.unit);
    return converted.ok && converted.quantity === wanted.quantity;
  }
  return Math.abs(found.quantity - wanted.quantity) < 1e-9;
}

/** Primera cantidad localizada que coincide con la pedida y no pisa lo ya ocupado. */
export function pickQuantity(
  found: LocatedAmount<SpokenQuantity>[],
  wanted: { quantity: number; unit: AssistantUnit | null },
  used: readonly Span[],
): Span | null {
  const hit = found.find(
    (f) =>
      quantityMatches(f.value, wanted) && !overlapsAny([f.start, f.end], used),
  );
  return hit ? [hit.start, hit.end] : null;
}

/** Primera duración localizada con esos minutos que no pisa lo ya ocupado. */
export function pickDuration(
  found: LocatedAmount<number>[],
  minutes: number,
  used: readonly Span[],
): Span | null {
  const hit = found.find(
    (f) => f.value === minutes && !overlapsAny([f.start, f.end], used),
  );
  return hit ? [hit.start, hit.end] : null;
}
