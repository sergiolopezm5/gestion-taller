/**
 * Plegado de texto con mapa de índices al original (T-0027a, D-228). Sirve para buscar en la frase
 * tal como se guarda (`draft.transcript`) un trozo que puede venir con otras mayúsculas, tildes,
 * puntuación o espacios. Un índice del texto plegado se traduce a posiciones del original, así que
 * ninguna búsqueda depende de que la normalización conserve la longitud (NFD la cambia).
 */

/** Posición `[start, end)` en caracteres (unidades UTF-16) del texto original. */
export type Span = [number, number];

export interface Folded {
  /** Minúsculas, sin tildes y con los espacios colapsados (ni al principio ni al final). */
  text: string;
  /** `starts[i]` / `ends[i]`: de dónde sale el carácter `i` del texto plegado, en el original. */
  starts: number[];
  ends: number[];
}

export interface FoldOptions {
  /**
   * Conserva la puntuación (`:`, `.`, `,`…). Por defecto cualquier carácter que no sea letra ni
   * cifra cuenta como un espacio, que es lo que quiere una búsqueda de texto libre.
   */
  keepPunctuation?: boolean;
}

const ALNUM = /[\p{L}\p{N}]/u;
const MARK = /\p{M}/u;

/** Pliega `text` y recuerda de qué parte del original sale cada carácter. */
export function foldWithMap(text: string, options: FoldOptions = {}): Folded {
  const out: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let index = 0;
  for (const char of text) {
    const start = index;
    const end = index + char.length;
    index = end;
    const base = [...char.normalize('NFD')]
      .filter((c) => !MARK.test(c))
      .join('')
      .toLowerCase();
    // Una marca suelta (tilde ya descompuesta) se pega al carácter anterior.
    if (base === '' && ends.length > 0) ends[ends.length - 1] = end;
    // Un carácter como «İ» puede dar varios; todos apuntan al mismo carácter original.
    for (const piece of base) {
      const keep =
        ALNUM.test(piece) || (options.keepPunctuation && !/\s/.test(piece));
      const value = keep ? piece : ' ';
      if (value === ' ' && (out.length === 0 || out[out.length - 1] === ' ')) {
        // El espacio colapsado amplía el final del anterior sin ocupar un índice nuevo.
        if (out.length > 0) ends[ends.length - 1] = end;
        continue;
      }
      out.push(value);
      starts.push(start);
      ends.push(end);
    }
  }
  while (out[out.length - 1] === ' ') {
    out.pop();
    starts.pop();
    ends.pop();
  }
  return { text: out.join(''), starts, ends };
}

/** Texto plegado sin mapa (comparaciones y búsquedas). */
export function foldText(text: string, options: FoldOptions = {}): string {
  return foldWithMap(text, options).text;
}

/** Posición en el original de `[from, to)` del texto plegado. */
export function spanOfFolded(folded: Folded, from: number, to: number): Span {
  return [folded.starts[from], folded.ends[to - 1]];
}

/** ¿Se pisan dos posiciones? */
export function overlaps(a: Span, b: Span): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

export const overlapsAny = (span: Span, used: readonly Span[]): boolean =>
  used.some((u) => overlaps(span, u));

const isBoundary = (char: string | undefined) => !char || !ALNUM.test(char);

/**
 * Primera aparición de `needle` en `text` (sin mayúsculas, tildes, puntuación ni espacios
 * múltiples), en límite de palabra y que no pise ninguna posición de `used`. Devuelve la
 * posición en el texto original o `null`. Una pista de menos de 2 caracteres no se busca.
 */
export function findFolded(
  text: string | Folded,
  needle: string | null | undefined,
  used: readonly Span[] = [],
): Span | null {
  const haystack = typeof text === 'string' ? foldWithMap(text) : text;
  const wanted = foldText(needle ?? '');
  if (wanted.length < 2) return null;
  let from = 0;
  for (;;) {
    const at = haystack.text.indexOf(wanted, from);
    if (at < 0) return null;
    from = at + 1;
    const to = at + wanted.length;
    if (!isBoundary(haystack.text[at - 1]) || !isBoundary(haystack.text[to]))
      continue;
    const span = spanOfFolded(haystack, at, to);
    if (!overlapsAny(span, used)) return span;
  }
}
