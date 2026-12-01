import { jobTokens } from '../../estimations/lib/job-text';
import { PriorActionHint } from './assistant-prompt';
import { AssistantActionV1 } from './assistant.types';

type Json = Record<string, unknown>;

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v : null;
const numeric = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const norm = (v: unknown) => jobTokens(text(v) ?? '').join(' ');

/**
 * Borrador actual resumido como pistas para el LLM: tipos y lo que se dictó (trabajo,
 * material, cantidades, minutos). Sin ids, sin nombres de personas y sin matrículas.
 */
export function priorHints(actions: AssistantActionV1[]): PriorActionHint[] {
  return actions
    .filter((a) => a.status !== 'REJECTED')
    .map((a) => {
      const input = a.input as Json;
      const jobs = Array.isArray(input.jobs)
        ? (input.jobs as Json[]).flatMap((j) =>
            text(j.name)
              ? [{ name: String(j.name), minutes: numeric(j.minutes) }]
              : [],
          )
        : undefined;
      return {
        type: a.type,
        jobHint: text(input.jobHint),
        query: text(input.query),
        quantity: numeric(input.quantity),
        unit: text(input.unit),
        minutes: numeric(input.minutes),
        ...(jobs?.length ? { jobs } : {}),
      };
    });
}

/** Pista normalizada de una acción, sin la matrícula. */
function hintKey(action: AssistantActionV1): string {
  const input = action.input as Json;
  const jobs = Array.isArray(input.jobs)
    ? (input.jobs as Json[]).map((j) => norm(j.name)).join('|')
    : '';
  return [action.type, norm(input.jobHint), norm(input.query), jobs].join('#');
}

const plateOf = (action: AssistantActionV1) => {
  const input = action.input as Json;
  return `${norm(input.plateHint)}/${text(input.digitsHint) ?? ''}`;
};

/**
 * Misma acción = mismo `type` y misma pista normalizada (`jobTokens`: sin orden, sin tildes
 * ni palabras vacías). Si la corrección cambia la pista no es la misma acción y no se
 * conserva nada. La matrícula solo cuenta si la corrección la repite: quien corrige con
 * "mejor dos horas" no vuelve a dictarla, y se entiende que sigue siendo la misma OT; si dicta
 * otra matrícula, es otra acción.
 */
export function isSameAction(
  before: AssistantActionV1,
  now: AssistantActionV1,
): boolean {
  if (hintKey(before) !== hintKey(now)) return false;
  const dictated = plateOf(now);
  return dictated === '/' || dictated === plateOf(before);
}

/**
 * Para cada acción nueva, lo que se conserva del `resolved` de la acción anterior equivalente
 * (cada una se usa una sola vez). Los números (minutos, cantidad, unidad) solo se conservan
 * si lo dictado no cambió: si el usuario dijo otra cifra, manda la nueva; si la cifra dictada
 * es la misma, una corrección a mano posterior sigue valiendo.
 */
export function carryChoices(
  previous: AssistantActionV1[],
  next: AssistantActionV1[],
): (Json | null)[] {
  const used = new Set<number>();
  return next.map((action) => {
    const index = previous.findIndex(
      (p, i) =>
        !used.has(i) &&
        p.status !== 'REJECTED' &&
        Object.keys(p.resolved).length > 0 &&
        isSameAction(p, action),
    );
    if (index < 0) return null;
    used.add(index);
    const before = previous[index];
    const resolved: Json = { ...before.resolved };
    const was = before.input as Json;
    const now = action.input as Json;
    if (numeric(was.minutes) !== numeric(now.minutes)) delete resolved.minutes;
    if (
      numeric(was.quantity) !== numeric(now.quantity) ||
      text(was.unit) !== text(now.unit)
    ) {
      delete resolved.quantity;
      delete resolved.unit;
      delete resolved.unitConfirmed;
    }
    return resolved;
  });
}

const RANK = { READY: 0, NEEDS_INPUT: 1, BLOCKED: 2 } as const;

/** ¿La resolución con lo conservado es igual o mejor que la nueva? Si no, se queda la nueva. */
export function isNotWorse(
  conserved: keyof typeof RANK,
  fresh: keyof typeof RANK,
): boolean {
  return RANK[conserved] <= RANK[fresh];
}
