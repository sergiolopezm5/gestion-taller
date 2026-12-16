import { FluidsSourceError } from './fluid-profile.types';

/** Tope de nodos del array «flatted» y de profundidad al reconstruirlo. */
export const FLATTED_MAX_NODES = 50_000;
export const FLATTED_MAX_DEPTH = 64;
/**
 * Elementos (valores de objetos y arrays) que se visitan en total, también los que apuntan a un
 * nodo ya reconstruido: sin él, referencias compartidas dan un grafo grande con pocos bytes.
 */
export const FLATTED_MAX_VISITS = 200_000;
/**
 * Un nodo de texto más largo se trunca (no falla): `details` de Motul trae descripciones HTML
 * largas que no se usan, y rechazar la página por ellas la inutilizaría.
 */
export const FLATTED_MAX_STRING = 5_000;

/**
 * Reconstruye un array en formato «flatted» (el que usa Motul): el nodo 0 es la raíz; dentro de
 * objetos y arrays, un valor string es el índice (en texto) de otro nodo; un nodo string es un
 * valor; números, booleanos y null van en línea. Tolera ciclos (un nodo se reconstruye una vez).
 * Una referencia inválida, demasiados nodos o demasiada profundidad es `BAD_RESPONSE`.
 */
export function reviveFlatted(nodes: unknown): unknown {
  if (
    !Array.isArray(nodes) ||
    nodes.length === 0 ||
    nodes.length > FLATTED_MAX_NODES
  )
    throw new FluidsSourceError('BAD_RESPONSE');

  const memo = new Map<number, unknown>();
  let visits = 0;
  const bad = () => new FluidsSourceError('BAD_RESPONSE');

  const index = (ref: string): number => {
    if (!/^\d{1,9}$/.test(ref)) throw bad();
    const i = Number(ref);
    if (i >= nodes.length) throw bad();
    return i;
  };

  const resolve = (value: unknown, depth: number): unknown => {
    if (++visits > FLATTED_MAX_VISITS) throw bad();
    return typeof value === 'string'
      ? node(index(value), depth)
      : inline(value);
  };

  const inline = (value: unknown): unknown => {
    if (value === null) return null;
    if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'undefined'
    )
      return value;
    // Un objeto o array dentro de un nodo no es «flatted».
    throw bad();
  };

  const node = (i: number, depth: number): unknown => {
    if (memo.has(i)) return memo.get(i);
    if (depth > FLATTED_MAX_DEPTH) throw bad();
    const raw: unknown = nodes[i];
    if (Array.isArray(raw)) {
      const out: unknown[] = [];
      memo.set(i, out);
      for (const item of raw) out.push(resolve(item, depth + 1));
      return out;
    }
    if (typeof raw === 'object' && raw !== null) {
      const out: Record<string, unknown> = {};
      memo.set(i, out);
      for (const [key, item] of Object.entries(raw)) {
        if (key === '__proto__') continue;
        out[key] = resolve(item, depth + 1);
      }
      return out;
    }
    // Primitivo: el valor del nodo (los strings se quedan como texto).
    const value =
      typeof raw === 'string' && raw.length > FLATTED_MAX_STRING
        ? raw.slice(0, FLATTED_MAX_STRING)
        : raw;
    memo.set(i, value);
    return value;
  };

  return node(0, 0);
}
