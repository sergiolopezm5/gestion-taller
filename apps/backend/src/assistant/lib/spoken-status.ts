import type { SettableStatus } from './appointment-target';
import { foldWithMap, spanOfFolded } from './text-fold';

/**
 * Verbos que piden cambiar el estado de una cita (T-0027a): «anula», «no se presentó»,
 * «reactiva». Solo localiza el trozo en la frase original; el estado que manda es el que
 * validó el analizador.
 */

const VERBS: Record<SettableStatus, string> = {
  CANCELLED:
    'anula|anular|anulala|anulalo|anulado|anulada|cancela|cancelar|cancelala|cancelalo|cancelado|cancelada',
  NO_SHOW:
    'no se presento|no se ha presentado|no se presenta|no vino|no ha venido|no viene|no aparecio|no ha aparecido|no acudio|no ha acudido',
  SCHEDULED:
    'reactiva|reactivar|reactivala|reactivalo|reactivada|recupera|recuperar|recuperala|recuperalo|recuperada',
};

const PATTERNS = (Object.keys(VERBS) as SettableStatus[]).map((status) => ({
  status,
  re: new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${VERBS[status]})(?![\\p{L}\\p{N}])`,
    'gu',
  ),
}));

export interface LocatedStatus {
  start: number;
  end: number;
  status: SettableStatus;
}

/** Verbos de estado de cita en el texto original, ordenados por posición. */
export function locateStatusVerbs(text: string): LocatedStatus[] {
  const folded = foldWithMap(text);
  const found: LocatedStatus[] = [];
  for (const { status, re } of PATTERNS)
    for (const m of folded.text.matchAll(re)) {
      const [start, end] = spanOfFolded(folded, m.index, m.index + m[0].length);
      found.push({ start, end, status });
    }
  return found.sort((a, b) => a.start - b.start);
}
