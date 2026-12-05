import { PHONE_TOKEN, stripAccents } from '../../estimations/lib/job-text';

/**
 * Teléfonos dictados ("seiscientos doce treinta y cuatro cincuenta y seis setenta y ocho",
 * "seis cero cero uno dos tres cuatro cinco seis", "600 doce 34 56", "más treinta y cuatro ..."):
 * se pasan a cifras para que `tokenizePersonalData` los reconozca como [TELEFONO_n].
 * Determinista y sin IA, como `spoken-email`. Solo se reescribe cuando el resultado tiene forma de
 * teléfono español (9 cifras que empiezan por 6, 7, 8 o 9, con +34 / 0034 opcional); en otro caso el
 * texto queda intacto, de modo que "treinta minutos", "a las diez" o "dos litros" no se tocan.
 *
 * Cada palabra aporta sus cifras y se concatenan ("seiscientos doce" = 600 + 12), no se suman: así
 * se dicta un teléfono. Una secuencia solo con cifras ya escritas no se reescribe (la tokenización
 * normal la detecta y conserva el formato original).
 */

const UNITS: Record<string, string> = {
  cero: '0',
  un: '1',
  uno: '1',
  una: '1',
  dos: '2',
  tres: '3',
  cuatro: '4',
  cinco: '5',
  seis: '6',
  siete: '7',
  ocho: '8',
  nueve: '9',
};
const TEENS: Record<string, string> = {
  diez: '10',
  once: '11',
  doce: '12',
  trece: '13',
  catorce: '14',
  quince: '15',
  dieciseis: '16',
  diecisiete: '17',
  dieciocho: '18',
  diecinueve: '19',
  veinte: '20',
  veintiuno: '21',
  veintiun: '21',
  veintiuna: '21',
  veintidos: '22',
  veintitres: '23',
  veinticuatro: '24',
  veinticinco: '25',
  veintiseis: '26',
  veintisiete: '27',
  veintiocho: '28',
  veintinueve: '29',
};
const TENS: Record<string, number> = {
  treinta: 3,
  cuarenta: 4,
  cincuenta: 5,
  sesenta: 6,
  setenta: 7,
  ochenta: 8,
  noventa: 9,
};
const HUNDREDS: Record<string, string> = {
  seiscientos: '600',
  seiscientas: '600',
  setecientos: '700',
  setecientas: '700',
  ochocientos: '800',
  ochocientas: '800',
  novecientos: '900',
  novecientas: '900',
};

interface Piece {
  /** Cifras que aporta ('' para "más"). */
  digits: string;
  word: boolean;
  plus: boolean;
  /** Centenas dichas con palabra ("seiscientos"): permiten la lectura aditiva ("seiscientos doce" = 612). */
  hundred?: boolean;
  start: number;
  end: number;
}

const TOKEN = /[\p{L}\p{N}]+/gu;
const PHONE_SHAPE = /^(?:(?:00)?34)?[6-9]\d{8}$/;

function tokenize(text: string) {
  return Array.from(text.matchAll(TOKEN), (m) => ({
    raw: m[0],
    norm: stripAccents(m[0].toLowerCase()),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** Piezas numéricas del texto; `null` marca lo que no es número y corta la secuencia. */
function toPieces(text: string, additive: boolean): Array<Piece | null> {
  const tokens = tokenize(text);
  const pieces: Array<Piece | null> = [];
  const onlySpace = (a: number, b: number) =>
    /^\s+$/.test(text.slice(tokens[a].end, tokens[b].start));
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const base = { start: t.start, end: t.end, plus: false };
    if (/^\d+$/.test(t.norm)) {
      pieces.push({ ...base, digits: t.norm, word: false });
    } else if (t.norm in UNITS) {
      pieces.push({ ...base, digits: UNITS[t.norm], word: true });
    } else if (t.norm in TEENS) {
      pieces.push({ ...base, digits: TEENS[t.norm], word: true });
    } else if (t.norm in HUNDREDS) {
      pieces.push({
        ...base,
        digits: HUNDREDS[t.norm],
        word: true,
        hundred: true,
      });
    } else if (t.norm in TENS) {
      const y = tokens[i + 1];
      const unit = tokens[i + 2];
      if (
        y?.norm === 'y' &&
        unit &&
        UNITS[unit.norm] &&
        unit.norm !== 'cero' &&
        onlySpace(i, i + 1) &&
        onlySpace(i + 1, i + 2)
      ) {
        pieces.push({
          ...base,
          end: unit.end,
          digits: `${TENS[t.norm]}${UNITS[unit.norm]}`,
          word: true,
        });
        i += 2;
      } else {
        pieces.push({ ...base, digits: `${TENS[t.norm]}0`, word: true });
      }
    } else if (t.norm === 'mas') {
      pieces.push({ ...base, digits: '', word: true, plus: true });
    } else {
      pieces.push(null);
    }
    // Un separador que no sea solo espacio ("," o ".") corta la secuencia.
    const next = tokens[i + 1];
    if (next && !onlySpace(i, i + 1)) pieces.push(null);
  }
  return additive ? mergeHundreds(pieces) : pieces;
}

/** "seiscientos" + "doce" = 612 (lectura aditiva), en lugar de 600 12. */
function mergeHundreds(pieces: Array<Piece | null>): Array<Piece | null> {
  const out: Array<Piece | null> = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i];
    const q = pieces[i + 1];
    if (
      p?.hundred &&
      q?.word &&
      !q.plus &&
      q.digits.length <= 2 &&
      q.digits !== '' &&
      q.digits !== '0' &&
      !q.hundred
    ) {
      out.push({
        ...p,
        end: q.end,
        digits: String(Number(p.digits) + Number(q.digits)),
        hundred: false,
      });
      i += 1;
    } else {
      out.push(p);
    }
  }
  return out;
}

function findPhones(text: string, additive: boolean) {
  const pieces = toPieces(text, additive);
  const edits: Array<{ start: number; end: number; value: string }> = [];

  for (let s = 0; s < pieces.length; s += 1) {
    const first = pieces[s];
    if (!first) continue;
    let digits = '';
    let hasWord = false;
    let match = -1;
    for (let e = s; e < pieces.length; e += 1) {
      const p = pieces[e];
      if (!p || (p.plus && e !== s)) break;
      digits += p.digits;
      hasWord ||= p.word;
      if (digits.length > 13) break;
      if (!PHONE_SHAPE.test(digits)) continue;
      // El prefijo 34 solo se admite si se dijo "más" o "cero cero".
      const prefixed = digits.length > 9;
      if (prefixed && !first.plus && !digits.startsWith('00')) continue;
      if (!prefixed && first.plus) continue;
      // Si detrás sigue otra cifra no es un teléfono bien agrupado (p. ej. 10 cifras): no se toca.
      if (pieces[e + 1]) break;
      match = e;
      break;
    }
    if (match < 0 || !hasWord) continue;
    const last = pieces[match] as Piece;
    edits.push({
      start: first.start,
      end: last.end,
      value: `${first.plus ? '+' : ''}${digits}`,
    });
    s = match;
  }
  return edits;
}

/**
 * Dos lecturas: primero la de cifras concatenadas ("seiscientos doce" = 600 12); si con ella no sale
 * ningún teléfono, la aditiva ("seiscientos doce" = 612).
 */
export function replaceSpokenPhones(text: string): string {
  if (!text) return text;
  let edits = findPhones(text, false);
  if (edits.length === 0) edits = findPhones(text, true);
  let out = text;
  for (const edit of edits.reverse()) {
    out = out.slice(0, edit.start) + edit.value + out.slice(edit.end);
  }
  return out;
}

export interface LocatedPhone {
  /** Posición en el texto original. */
  start: number;
  end: number;
  /** Solo las cifras, con el prefijo si lo hay (`600123456`, `34600123456`). */
  digits: string;
}

/**
 * Dónde hay un teléfono en el texto original: el dictado con palabras (las mismas dos lecturas
 * que `replaceSpokenPhones`) y el escrito con cifras, como lo detecta la tokenización. No altera
 * `replaceSpokenPhones`.
 */
export function locatePhones(text: string): LocatedPhone[] {
  if (!text) return [];
  let spoken = findPhones(text, false);
  if (spoken.length === 0) spoken = findPhones(text, true);
  const found: LocatedPhone[] = spoken.map((e) => ({
    start: e.start,
    end: e.end,
    digits: e.value.replace(/\D/g, ''),
  }));
  for (const m of text.matchAll(new RegExp(PHONE_TOKEN.source, 'g'))) {
    const tail = /[\s.\-()]*$/.exec(m[0])?.[0] ?? '';
    const raw = m[0].slice(0, m[0].length - tail.length);
    const start = m.index;
    const end = start + raw.length;
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 9) continue;
    if (found.some((f) => f.start < end && start < f.end)) continue;
    found.push({ start, end, digits });
  }
  return found.sort((a, b) => a.start - b.start);
}
