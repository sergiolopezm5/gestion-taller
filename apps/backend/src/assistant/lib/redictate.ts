import { jobTokens } from '../../estimations/lib/job-text';
import { PriorActionHint } from './assistant-prompt';
import { isAppointmentAction } from './appointment-target';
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
        ...(a.type === 'CREATE_APPOINTMENT' || isAppointmentAction(a.type)
          ? {
              ...(input.when ? { when: input.when } : {}),
              mechanicHint: text(input.mechanicHint),
            }
          : {}),
        ...(isAppointmentAction(a.type)
          ? {
              ...(input.target ? { target: input.target } : {}),
              status: text(input.status),
            }
          : {}),
      };
    });
}

/** Pista normalizada de una acción, sin la matrícula. */
function hintKey(action: AssistantActionV1): string {
  const input = action.input as Json;
  // En una cita los minutos dictados cuentan: otra duración es otra cita (cambia los huecos).
  const withMinutes =
    action.type === 'CREATE_APPOINTMENT' ||
    action.type === 'ADD_APPOINTMENT_JOBS';
  const jobs = Array.isArray(input.jobs)
    ? (input.jobs as Json[])
        .map(
          (j) => norm(j.name) + (withMinutes ? `:${numeric(j.minutes)}` : ''),
        )
        .join('|')
    : '';
  // En las acciones sobre una cita existente, otra cita (`target`) u otro estado es otra acción.
  const existing = isAppointmentAction(action.type)
    ? `${JSON.stringify(input.target ?? null)}#${text(input.status) ?? ''}`
    : '';
  return [
    action.type,
    norm(input.jobHint),
    norm(input.query),
    jobs,
    existing,
  ].join('#');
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
    const was2 = (was.contact ?? {}) as Json;
    const now2 = (now.contact ?? {}) as Json;
    if (
      text(was2.name) !== text(now2.name) ||
      text(was2.phone) !== text(now2.phone)
    ) {
      delete resolved.customerContactName;
      delete resolved.customerContactPhone;
      delete resolved.contactEdited;
    }
    const was3 = (was.vehicle ?? {}) as Json;
    const now3 = (now.vehicle ?? {}) as Json;
    if (
      text(was3.brand) !== text(now3.brand) ||
      text(was3.model) !== text(now3.model)
    ) {
      delete resolved.vehicleBrandText;
      delete resolved.vehicleModelText;
      delete resolved.vehicleEdited;
    }
    if (action.type === 'CREATE_APPOINTMENT') {
      // El hueco y el mecánico elegidos solo valen si la pista (cuándo y quién) es la misma.
      const sameWhen =
        JSON.stringify(before.resolved.when ?? null) ===
        JSON.stringify(action.resolved.when ?? null);
      const sameMechanic = norm(was.mechanicHint) === norm(now.mechanicHint);
      if (!sameWhen || !sameMechanic) {
        delete resolved.slot;
        delete resolved.slotSource;
        delete resolved.acceptedConflicts;
      }
      if (!sameMechanic) {
        delete resolved.mechanicId;
        delete resolved.mechanicLabel;
        delete resolved.mechanicEdited;
      }
    }
    if (isAppointmentAction(action.type)) {
      // La cita elegida entre varias solo vale si la pista (matrícula y `target`, ya en la clave)
      // es la misma. El hueco o el mecánico, solo si lo dictado (cuándo y quién) no cambió.
      const sameWhen =
        JSON.stringify(was.when ?? null) === JSON.stringify(now.when ?? null);
      const sameMechanic = norm(was.mechanicHint) === norm(now.mechanicHint);
      if (!sameWhen) {
        delete resolved.slot;
        delete resolved.slotSource;
        delete resolved.acceptedConflicts;
      }
      if (!sameMechanic) {
        delete resolved.mechanicId;
        delete resolved.mechanicLabel;
        delete resolved.mechanicEdited;
        if (action.type === 'RESCHEDULE_APPOINTMENT') {
          delete resolved.slot;
          delete resolved.slotSource;
          delete resolved.acceptedConflicts;
        }
      }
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
