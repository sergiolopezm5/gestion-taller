import { stripAccents } from '../../estimations/lib/job-text';
import { extractPlate } from './spoken-plate';

/**
 * Analizador determinista de CLOCK_START / CLOCK_STOP (sin IA).
 * Tolerante a mayúsculas, tildes y puntuación. No guarda ni registra el texto.
 */

export interface ParsedClockAction {
  type: 'CLOCK_START' | 'CLOCK_STOP';
  /** Matrícula completa normalizada (`1234BCD`) o null. */
  plateHint: string | null;
  /** Cuatro dígitos sueltos ("la del 1234") cuando no hay matrícula completa. */
  digitsHint: string | null;
  /** Trabajo mencionado ("trabajo de embrague"), como texto libre. */
  jobHint: string | null;
}

export interface ClockParseResult {
  action: ParsedClockAction | null;
  /** El texto habla de mano de obra, material o crear OT (acciones de plan). */
  mentionsAiActions: boolean;
}

const START_VERBS = new Set([
  'empieza',
  'empiezo',
  'empezar',
  'empecemos',
  'inicia',
  'inicio',
  'iniciar',
  'comienza',
  'comienzo',
  'comenzar',
  'arranca',
  'arranco',
  'arrancar',
  'ficha',
  'fichar',
  'ficho',
  'fichame',
  'ponme',
  'pon',
]);
const STOP_VERBS = new Set([
  'paro',
  'parar',
  'termino',
  'termine',
  'terminar',
  'termina',
  'acabo',
  'acabe',
  'acabar',
  'acaba',
  'finalizo',
  'finalizar',
  'finaliza',
  'deten',
  'detener',
  'detengo',
  'cierro',
  'cerrar',
  'cierra',
]);
/** Verbos de inicio que solo cuentan si el texto habla de fichar o de trabajar. */
const NEEDS_CLOCK_CONTEXT = new Set([
  'empieza',
  'empiezo',
  'empezar',
  'empecemos',
  'inicia',
  'inicio',
  'iniciar',
  'comienza',
  'comienzo',
  'comenzar',
  'arranca',
  'arranco',
  'arrancar',
  'ponme',
  'pon',
]);

const AI_ACTIONS_HINT =
  /\b(mano de obra|material(es)?|recambios?|piezas?|litros?|horas?|abre una|crea una|nueva ot|nueva orden|orden de (trabajo|reparacion)|aniade|anade|apunta|anota|cita|citas|hueco)\b/;

export function normalizeCommandText(text: string): string {
  return stripAccents(text.toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mentionsClock(tokens: string[]): boolean {
  return tokens.some(
    (t) =>
      /^fichaj/.test(t) ||
      t === 'ficha' ||
      t === 'fichar' ||
      /^trabaj/.test(t) ||
      /^cronometr/.test(t) ||
      t === 'reloj' ||
      t === 'tiempo',
  );
}

function isStopPara(tokens: string[]): boolean {
  const idx = tokens.indexOf('para');
  if (idx < 0) return false;
  const next = tokens[idx + 1];
  const afterNext = tokens[idx + 2];
  if (next === 'fichaje' || next === 'fichar') return true;
  if (
    (next === 'el' || next === 'mi' || next === 'mis') &&
    afterNext &&
    /^(fichaj|reloj|cronometr)/.test(afterNext)
  )
    return true;
  if (idx === 0 && (next === undefined || next === 'ya' || next === 'ahora'))
    return true;
  return false;
}

function extractJobHint(normalized: string): string | null {
  const match =
    /\b(?:trabajo|tarea|servicio|labor)\s+(?:de\s+la\s+|de\s+los\s+|de\s+las\s+|del\s+|de\s+)?([a-z][a-z0-9 ]{1,100})$/.exec(
      normalized,
    );
  if (!match) return null;
  const hint = match[1].trim().slice(0, 120);
  return hint.length >= 2 ? hint : null;
}

export function parseClockCommand(text: string): ClockParseResult {
  const normalized = normalizeCommandText(text);
  const tokens = normalized.split(' ').filter(Boolean);
  const mentionsAiActions = AI_ACTIONS_HINT.test(normalized);
  if (tokens.length === 0) return { action: null, mentionsAiActions };

  const clockContext = mentionsClock(tokens);
  const startIdx = tokens.findIndex((t, i) => {
    if (!START_VERBS.has(t)) return false;
    if (
      t === 'ficha' &&
      ['tecnica', 'cliente', 'del'].includes(tokens[i + 1] ?? '')
    )
      return false;
    return !NEEDS_CLOCK_CONTEXT.has(t) || clockContext;
  });
  const isStart = startIdx >= 0;
  const isStop = tokens.some((t) => STOP_VERBS.has(t)) || isStopPara(tokens);

  // Una frase que pide empezar y parar a la vez no se interpreta: un fichaje va solo.
  if (isStart === isStop) return { action: null, mentionsAiActions };

  // "inicio"/"termino"/"paro" sueltos con otro sentido (p. ej. "el inicio de la OT") no cuentan sin contexto.
  if (isStop && !clockContext && tokens.length > 4)
    return { action: null, mentionsAiActions };

  const { plate, digits } = extractPlate(text);
  return {
    action: {
      type: isStart ? 'CLOCK_START' : 'CLOCK_STOP',
      plateHint: plate,
      digitsHint: plate ? null : digits,
      jobHint: isStart ? extractJobHint(normalized) : null,
    },
    mentionsAiActions,
  };
}
