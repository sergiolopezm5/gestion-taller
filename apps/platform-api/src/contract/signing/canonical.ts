import { createHash } from 'node:crypto';

/** JSON canónico: claves ordenadas a cualquier profundidad, sin espacios. Los `undefined` se omiten. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(',')}]`;
  }
  const entries = Object.keys(value as Record<string, unknown>)
    .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
    .sort()
    .map(
      (key) =>
        `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`,
    );
  return `{${entries.join(',')}}`;
}

/** Campos que cambian en cada respuesta y que no cuentan para saber si el contenido cambió. */
const VOLATILE = ['nonce', 'seq', 'iat', 'exp'] as const;

/** SHA-256 (hex) del estado deseado sin `nonce`/`seq`/`iat`/`exp`: `seq` sube solo si cambia. */
export function desiredStateHash(state: Record<string, unknown>): string {
  const stable: Record<string, unknown> = { ...state };
  for (const key of VOLATILE) delete stable[key];
  return createHash('sha256')
    .update(canonicalJson(stable), 'utf8')
    .digest('hex');
}
