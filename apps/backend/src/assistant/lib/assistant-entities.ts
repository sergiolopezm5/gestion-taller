import { DNI_TOKEN } from '../../estimations/lib/job-text';
import type { AssistantUnit, ParsedQuotes } from './assistant-actions.parser';
import type {
  AssistantActionType,
  AssistantActionV1,
  AssistantEntity,
  AssistantEntityKind,
} from './assistant.types';
import { DEFAULT_JOB_WARNING } from './assistant-limits';
import {
  SpokenDay,
  locateDays,
  locateTimes,
  sameSpokenDay,
  sameSpokenTime,
} from './spoken-date';
import { locateEmails } from './spoken-email';
import {
  locateDurations,
  locateQuantities,
  pickDuration,
  pickQuantity,
} from './spoken-amount';
import { normalizePlate, locatePlates } from './spoken-plate';
import { locatePhones } from './spoken-phone';
import { locateStatusVerbs } from './spoken-status';
import { Span, findFolded, foldWithMap, overlapsAny } from './text-fold';

/**
 * Datos extraídos de la frase (T-0027a, D-225 a D-230). Dos funciones puras:
 * - `locateSpans`: al interpretar, dónde se dijo cada dato en la frase ORIGINAL (D-228). Se guarda
 *   en `spans` de la acción y solo se recalcula al reinterpretar.
 * - `buildEntities`: en cada lectura, la lista `entities` con el valor actual (`resolved`), la
 *   duda o el aviso de cada dato y si el usuario lo corrigió. No guarda nada.
 * Una posición solo sale de una búsqueda local en la frase, nunca de lo que diga el LLM: si no se
 * encuentra, el dato es `INFERRED`.
 */

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v : null;
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

export const MAX_ENTITIES = 20;

// ── Localizar (al interpretar) ───────────────────────────────────────────────────────────────────

/** `quote` por texto libre y por trabajo, ya validados por el analizador. */
export interface SpanQuotes extends ParsedQuotes {
  jobs?: Array<string | null | undefined>;
}

const EXISTING_TYPES: readonly AssistantActionType[] = [
  'RESCHEDULE_APPOINTMENT',
  'SET_APPOINTMENT_STATUS',
  'ADD_APPOINTMENT_JOBS',
  'ASSIGN_APPOINTMENT_MECHANIC',
];

const last9 = (digits: string) => digits.replace(/\D/g, '').slice(-9);

/**
 * Posición en `transcript` de cada dato dicho de la acción, por slot (el mismo que lleva el `id`
 * de la entidad). Prioridad cuando dos datos se pisan: matrícula > teléfono > nombre > día y hora
 * > duración y cantidad > estado > mecánico > material y trabajo > nota; el que pierde queda sin
 * posición. Los datos personales (matrícula, teléfono, correo, DNI) se reservan siempre, también
 * los que no son de esta acción, para que ningún texto libre los señale.
 */
export function locateSpans(
  transcript: string,
  action: { type: AssistantActionType; input: Record<string, unknown> },
  quotes: SpanQuotes = {},
): Record<string, [number, number]> {
  const text = transcript ?? '';
  const spans: Record<string, [number, number]> = {};
  if (!text.trim()) return spans;
  const { type, input } = action;
  const existing = EXISTING_TYPES.includes(type);
  const folded = foldWithMap(text);

  const plates = locatePlates(text);
  const phones = locatePhones(text);
  const blocked: Span[] = [
    ...plates.map((p): Span => [p.start, p.end]),
    ...phones.map((p): Span => [p.start, p.end]),
    ...locateEmails(text),
    ...Array.from(
      text.matchAll(new RegExp(DNI_TOKEN.source, 'gi')),
      (m): Span => [m.index, m.index + m[0].length],
    ),
  ];
  const claim = (slot: string, span: Span | null | undefined) => {
    if (!span) return;
    spans[slot] = [span[0], span[1]];
    blocked.push(span);
  };
  const free = (value: string | null | undefined, quote?: string | null) =>
    findFolded(folded, value, blocked) ?? findFolded(folded, quote, blocked);

  // 1. Matrícula (también la no estándar, que viaja como texto).
  const plateHint = str(input.plateHint);
  let plateSpan: Span | null = null;
  if (plateHint) {
    const wanted = normalizePlate(plateHint);
    const hit = plates.find((p) => normalizePlate(p.plate) === wanted);
    plateSpan = hit
      ? [hit.start, hit.end]
      : (findFolded(folded, str(input.plateText)) ??
        findFolded(folded, plateHint));
  } else if (str(input.digitsHint)) {
    plateSpan = findFolded(folded, str(input.digitsHint));
  }
  if (plateSpan) blocked.push(plateSpan);
  if (!existing && plateSpan) spans.plate = [plateSpan[0], plateSpan[1]];

  // 2. Teléfono y nombre del cliente (el valor reinyectado, buscado en local).
  const contact = isObject(input.contact) ? input.contact : null;
  const phone = str(contact?.phone);
  if (phone) {
    const wanted = last9(phone);
    const hit = phones.find((p) => last9(p.digits) === wanted);
    if (hit) spans.phone = [hit.start, hit.end];
  }
  claim('person', findFolded(folded, str(contact?.name), blocked));

  // 3. Día y hora. En una cita existente, primero la cita de origen (`target`) y después lo nuevo.
  const days = locateDays(text);
  const times = locateTimes(text);
  const dayOf = (day: unknown): Span | null => {
    if (!isObject(day)) return null;
    const hit = days.find(
      (d) =>
        sameSpokenDay(d.day, day as unknown as SpokenDay) &&
        !overlapsAny([d.start, d.end], blocked),
    );
    return hit ? [hit.start, hit.end] : null;
  };
  const timeOf = (time: unknown): Span | null => {
    const wanted = str(time);
    if (!wanted) return null;
    const hit = times.find(
      (t) =>
        sameSpokenTime(wanted, t.time) &&
        !overlapsAny([t.start, t.end], blocked),
    );
    return hit ? [hit.start, hit.end] : null;
  };
  if (existing) {
    const target = isObject(input.target) ? input.target : null;
    const targetDay = target ? dayOf(target.day) : null;
    if (targetDay) blocked.push(targetDay);
    const targetTime = target ? timeOf(target.time) : null;
    if (targetTime) blocked.push(targetTime);
    // La cita señala una sola cosa: la matrícula, si no el día y si no la hora de origen.
    const origin = plateSpan ?? targetDay ?? targetTime;
    if (origin) spans.appointment = [origin[0], origin[1]];
  }
  const when = isObject(input.when) ? input.when : null;
  if (when) {
    claim('day', dayOf(when.day));
    claim('time', timeOf(when.time));
  }

  // 4. Duración, cantidad y estado.
  const jobs = Array.isArray(input.jobs) ? input.jobs : [];
  if (type === 'ADD_LABOR' && num(input.minutes) !== null)
    claim(
      'minutes',
      pickDuration(
        locateDurations(text),
        num(input.minutes) as number,
        blocked,
      ),
    );
  if (type === 'CREATE_APPOINTMENT' || type === 'ADD_APPOINTMENT_JOBS') {
    const durations = locateDurations(text);
    jobs.forEach((job, i) => {
      const minutes = isObject(job) ? num(job.minutes) : null;
      if (minutes !== null)
        claim(`jobs.${i}.minutes`, pickDuration(durations, minutes, blocked));
    });
  }
  if (type === 'ADD_MATERIAL' && num(input.quantity) !== null)
    claim(
      'quantity',
      pickQuantity(
        locateQuantities(text),
        {
          quantity: num(input.quantity) as number,
          unit: str(input.unit) as AssistantUnit | null,
        },
        blocked,
      ),
    );
  if (type === 'SET_APPOINTMENT_STATUS') {
    const hit = locateStatusVerbs(text).find(
      (s) =>
        s.status === input.status && !overlapsAny([s.start, s.end], blocked),
    );
    if (hit) claim('status', [hit.start, hit.end]);
  }

  // 5. Mecánico, material, trabajos y nota: el valor propio y, si no aparece, el `quote`.
  claim('mechanic', free(str(input.mechanicHint), quotes.mechanicHint));
  if (type === 'ADD_MATERIAL')
    claim('material', free(str(input.query), quotes.query));
  if (type === 'CLOCK_START' || type === 'ADD_LABOR' || type === 'ADD_MATERIAL')
    claim('job', free(str(input.jobHint), quotes.jobHint));
  jobs.forEach((job, i) => {
    const name = isObject(job) ? str(job.name) : null;
    claim(`jobs.${i}`, free(name, quotes.jobs?.[i]));
  });
  if (type === 'ADD_LABOR' || type === 'CREATE_APPOINTMENT')
    claim('note', free(str(input.note), quotes.note));

  return spans;
}

// ── Avisos → dato ────────────────────────────────────────────────────────────────────────────────

/** A qué dato afecta un aviso conocido. */
export type WarningTarget =
  | 'WORK_ORDER'
  | 'JOB'
  | 'VEHICLE'
  | 'MECHANIC'
  | 'SLOT'
  | 'DEFAULT_DURATION';

const WARNING_RULES: Array<[RegExp, WarningTarget]> = [
  // `openWorkOrderWarning`, y el fichaje en marcha de otra OT.
  [/^La OT .+ está (?:entregada|terminada)$/, 'WORK_ORDER'],
  [/^Tu fichaje en marcha es de la /, 'WORK_ORDER'],
  // `jobWarning`.
  [/^El trabajo «.+» está (?:terminado|cancelado)$/, 'JOB'],
  // `assistant-owner.resolver`: vehículo con OT abierta, temporal o con formato raro.
  [/^La .+ ya tiene una OT abierta \(OT .+\)$/, 'VEHICLE'],
  [/^La matrícula .+ no está dada de alta: /, 'VEHICLE'],
  [/^La matrícula .+ no tiene el formato habitual: /, 'VEHICLE'],
  // Mecánico que no se encontró o que ya tenía la cita.
  [/^No encuentro a ningún mecánico llamado /, 'MECHANIC'],
  [/^La cita ya la tiene asignada /, 'MECHANIC'],
  // Minutos por defecto.
  [/^Tiempo por defecto \(1 h\)/, 'DEFAULT_DURATION'],
  // Hueco: avisos de la capacidad (`checkPlacements` y `checkDayOnly`) y los propios del hueco.
  [/^El taller está cerrado ese día\.?$/, 'SLOT'],
  [/^Fuera del horario de trabajo/, 'SLOT'],
  [/^Continúa después del descanso/, 'SLOT'],
  [/^Termina al día siguiente/, 'SLOT'],
  [/ no está: /, 'SLOT'],
  [/ ya tiene (?!una OT abierta)/, 'SLOT'],
  [/ está ocupado con /, 'SLOT'],
  [/^No queda ningún elevador libre/, 'SLOT'],
  [/^Ese día ya está completo/, 'SLOT'],
  [/^Esa hora no existe por el cambio de hora/, 'SLOT'],
  [/^La fecha de la cita ya ha pasado$/, 'SLOT'],
  [/^La cita ya está (?:a esa hora|ese día sin hora)$/, 'SLOT'],
  [/ no cabe$/, 'SLOT'],
];

/**
 * Dato al que apunta un aviso conocido; `null` si no se reconoce (sigue visible en la tarjeta,
 * pero no marca ningún dato). Ver `assistant-entities.spec.ts` para cada mensaje.
 */
export function classifyWarning(message: string): WarningTarget | null {
  if (message === DEFAULT_JOB_WARNING) return 'DEFAULT_DURATION';
  return WARNING_RULES.find(([re]) => re.test(message))?.[1] ?? null;
}

// ── Construir (en cada lectura) ──────────────────────────────────────────────────────────────────

/** Etiqueta de cada estado al que el asistente puede llevar una cita. */
export const STATUS_LABELS: Record<string, string> = {
  CANCELLED: 'Anular',
  NO_SHOW: 'No se presentó',
  SCHEDULED: 'Reactivar',
};

interface Item {
  slot: string;
  kind: AssistantEntityKind;
  field: string | null;
  label: string | null;
  /** Campos de `PATCH` que, si se tocaron, marcan el dato como corregido. */
  editFields: string[];
  /** Campos de `doubts` que, si tienen una duda abierta, lo marcan como `DOUBT`. */
  doubtFields: string[];
  warns?: WarningTarget[];
  /** Nunca se dijo en la frase (la tarifa). */
  neverSaid?: boolean;
}

const spanish = (n: number) =>
  String(Math.round(n * 1000) / 1000).replace('.', ',');

function minutesLabel(value: unknown): string | null {
  const m = num(value);
  if (m === null || m <= 0) return null;
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  if (hours === 0) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function quantityLabel(quantity: unknown, unit: unknown): string | null {
  const q = num(quantity);
  if (q === null || q <= 0) return null;
  const u = str(unit);
  return u ? `${spanish(q)} ${u}` : spanish(q);
}

function rateLabel(r: Json): string | null {
  const rate = str(r.rateSnapshot);
  if (rate) return `${rate.replace('.', ',')} €/h`;
  return r.rateSnapshot === null && r.rateSource === 'MANUAL'
    ? 'Sin tarifa'
    : null;
}

/** La OT del fichaje, la mano de obra o el material: la matrícula si se dictó, si no la OT. */
function workOrderItem(r: Json, said: boolean, field: string | null): Item {
  return {
    slot: said ? 'plate' : 'workOrder',
    kind: said ? 'PLATE' : 'WORK_ORDER',
    field,
    label: str(r.workOrderLabel),
    editFields: ['workOrderId'],
    doubtFields: ['workOrderId'],
    warns: ['WORK_ORDER'],
  };
}

function vehicleItem(r: Json): Item {
  const hasVehicleId = typeof r.vehicleId === 'string';
  return {
    slot: 'plate',
    kind: 'PLATE',
    field:
      hasVehicleId || !str(r.vehiclePlateText)
        ? 'vehicleId'
        : 'vehiclePlateText',
    label: str(r.vehicleLabel) ?? str(r.vehiclePlateText),
    editFields: ['vehicleId', 'vehiclePlateText'],
    doubtFields: ['vehicleId'],
    warns: ['VEHICLE'],
  };
}

function contactItems(r: Json): Item[] {
  return [
    {
      slot: 'person',
      kind: 'PERSON',
      field: 'customerContactName',
      label: str(r.customerContactName),
      editFields: ['customerContactName'],
      doubtFields: [],
    },
    {
      slot: 'phone',
      kind: 'PHONE',
      field: 'customerContactPhone',
      label: str(r.customerContactPhone),
      editFields: ['customerContactPhone'],
      doubtFields: [],
    },
  ];
}

function mechanicItem(r: Json): Item {
  return {
    slot: 'mechanic',
    kind: 'MECHANIC',
    field: 'mechanicId',
    label: str(r.mechanicLabel),
    editFields: ['mechanicId'],
    doubtFields: ['mechanicId'],
    warns: ['MECHANIC'],
  };
}

function appointmentItem(r: Json): Item {
  const appointment = isObject(r.appointment) ? r.appointment : null;
  return {
    slot: 'appointment',
    kind: 'APPOINTMENT',
    field: 'appointmentId',
    label: str(appointment?.label),
    editFields: ['appointmentId'],
    doubtFields: ['appointmentId'],
  };
}

/** Día y hora del hueco propuesto o elegido (`resolved.slot`). */
function slotItems(r: Json, input: Json): Item[] {
  const slot = isObject(r.slot) ? r.slot : null;
  const when = isObject(input.when) ? input.when : null;
  const timed = !!slot && typeof slot.startAt === 'string';
  const base = {
    field: 'slotId',
    editFields: ['slotId', 'startAt', 'scheduledDate'],
    doubtFields: ['slot'],
  };
  const items: Item[] = [
    {
      ...base,
      slot: 'day',
      kind: 'DAY',
      label: slot ? (str(slot.dayLabel) ?? str(slot.label)) : null,
      warns: timed ? [] : ['SLOT'],
    },
  ];
  // Sin hueco pero con una hora dictada (duda de hora pasada o ambigua): «Falta…» también en la hora.
  if (timed || (!slot && str(when?.time)))
    items.push({
      ...base,
      slot: 'time',
      kind: 'TIME',
      label: slot ? (str(slot.timeLabel) ?? str(slot.label)) : null,
      warns: ['SLOT'],
    });
  return items;
}

/** Un trabajo por elemento de `resolved.jobs` (cita) o `resolved.services` (OT), con su duración. */
function jobItems(list: unknown, withDuration: boolean): Item[] {
  const items: Item[] = [];
  (Array.isArray(list) ? list : []).forEach((job, i) => {
    if (!isObject(job)) return;
    const doubt = `jobs[${i}].estimatedMinutes`;
    items.push({
      slot: `jobs.${i}`,
      kind: 'JOB',
      field: 'jobs',
      label: str(job.name),
      editFields: ['jobs'],
      doubtFields: [doubt],
    });
    if (withDuration)
      items.push({
        slot: `jobs.${i}.minutes`,
        kind: 'DURATION',
        field: 'jobs',
        label: minutesLabel(job.minutes),
        editFields: ['jobs'],
        doubtFields: [doubt],
        warns: job.source === 'DEFAULT' ? ['DEFAULT_DURATION'] : [],
      });
  });
  return items;
}

function noteItem(label: unknown, field: string): Item {
  return {
    slot: 'note',
    kind: 'NOTE',
    field,
    label: str(label),
    editFields: [field],
    doubtFields: [],
  };
}

function itemsOf(
  action: AssistantActionV1,
  hasSpan: (slot: string) => boolean,
): Item[] {
  const r = action.resolved ?? {};
  const input = action.input ?? {};
  const said = hasSpan;
  const items: Item[] = [];

  switch (action.type) {
    case 'CLOCK_START': {
      const service = str(r.workOrderServiceName);
      const labor = str(r.workOrderServiceLaborName);
      items.push(workOrderItem(r, said('plate'), 'workOrderId'), {
        slot: 'job',
        kind: 'JOB',
        field: 'workOrderServiceId',
        label: service && labor ? `${service} · ${labor}` : service,
        editFields: ['workOrderServiceId', 'workOrderServiceLaborId'],
        doubtFields: ['workOrderServiceId', 'workOrderServiceLaborId'],
      });
      items.push(noteItem(r.notes, 'notes'));
      break;
    }
    case 'CLOCK_STOP':
      items.push(workOrderItem(r, said('plate'), null));
      break;
    case 'ADD_LABOR': {
      const created = !r.serviceId && !!str(r.newServiceName);
      items.push(
        workOrderItem(r, said('plate'), 'workOrderId'),
        {
          slot: 'job',
          kind: 'JOB',
          field: created ? 'newServiceName' : 'serviceId',
          label: str(r.serviceName) ?? str(r.newServiceName),
          editFields: ['serviceId', 'newServiceName'],
          doubtFields: ['serviceId'],
          warns: ['JOB'],
        },
        {
          slot: 'minutes',
          kind: 'DURATION',
          field: 'minutes',
          label: minutesLabel(r.minutes),
          editFields: ['minutes'],
          doubtFields: ['minutes'],
        },
        {
          slot: 'rate',
          kind: 'RATE',
          field: 'rateSnapshot',
          label: rateLabel(r),
          editFields: ['rateSnapshot'],
          doubtFields: [],
          neverSaid: true,
        },
        noteItem(r.note, 'note'),
      );
      break;
    }
    case 'ADD_MATERIAL':
      items.push(
        workOrderItem(r, said('plate'), 'workOrderId'),
        {
          slot: 'job',
          kind: 'JOB',
          field: 'serviceId',
          label:
            r.noService === true ? 'Sin trabajo concreto' : str(r.serviceName),
          editFields: ['serviceId'],
          doubtFields: ['serviceId'],
          warns: ['JOB'],
        },
        {
          slot: 'material',
          kind: 'MATERIAL',
          field: 'inventoryItemId',
          label: str(r.materialLabel) ?? str(r.placeholderLabel),
          editFields: ['inventoryItemId', 'isPlaceholder', 'placeholderLabel'],
          doubtFields: ['inventoryItemId'],
        },
        {
          slot: 'quantity',
          kind: 'QUANTITY',
          field: 'quantity',
          label: quantityLabel(r.quantity, r.unit),
          editFields: ['quantity', 'unit'],
          doubtFields: ['quantity'],
        },
      );
      break;
    case 'CREATE_WORK_ORDER':
      items.push(
        vehicleItem(r),
        ...contactItems(r),
        ...jobItems(r.services, false),
      );
      break;
    case 'CREATE_APPOINTMENT':
      items.push(
        vehicleItem(r),
        ...contactItems(r),
        ...jobItems(r.jobs, true),
        ...slotItems(r, input),
        mechanicItem(r),
        noteItem(r.notes, 'notes'),
      );
      break;
    case 'RESCHEDULE_APPOINTMENT':
      items.push(appointmentItem(r), ...slotItems(r, input), mechanicItem(r));
      break;
    case 'SET_APPOINTMENT_STATUS':
      items.push(appointmentItem(r), {
        slot: 'status',
        kind: 'STATUS',
        field: 'newStatus',
        label: STATUS_LABELS[str(r.newStatus) ?? ''] ?? null,
        editFields: ['newStatus'],
        doubtFields: [],
      });
      break;
    case 'ADD_APPOINTMENT_JOBS':
      items.push(appointmentItem(r), ...jobItems(r.jobs, true));
      break;
    case 'ASSIGN_APPOINTMENT_MECHANIC':
      items.push(appointmentItem(r), mechanicItem(r));
      break;
  }
  return items;
}

/** `[start, end]` válido dentro de la frase, o `null`. */
function validSpan(value: unknown, length: number): Span | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [start, end] = value;
  return Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end > start &&
    end <= length
    ? [start, end]
    : null;
}

/**
 * Datos extraídos de una acción para la respuesta. Sin `spans` guardados (borrador anterior a
 * T-0027a) no hay datos: `[]` (D-227). Con `spans` vacíos (se cambió el texto, D-230) todos salen
 * `INFERRED`. El `label` sale siempre de `resolved`, así que refleja las ediciones; la lista va
 * ordenada por posición (lo deducido, al final), sin solapes y con 20 elementos como mucho.
 */
export function buildEntities(
  action: AssistantActionV1,
  transcript: string,
): AssistantEntity[] {
  if (!action.spans || !isObject(action.spans)) return [];
  const spans = action.spans as Record<string, unknown>;
  const patched = new Set(
    Array.isArray(action.patched)
      ? action.patched.filter((f): f is string => typeof f === 'string')
      : [],
  );
  const doubts = (Array.isArray(action.doubts) ? action.doubts : []).filter(
    (d) => isObject(d) && d.kind !== 'CHOICE',
  );
  const warned = new Set(
    (action.warnings ?? []).flatMap((w) => classifyWarning(w) ?? []),
  );
  const length = transcript?.length ?? 0;

  const out: AssistantEntity[] = [];
  for (const item of itemsOf(
    action,
    (slot) => validSpan(spans[slot], length) !== null,
  )) {
    const doubt = doubts.some((d) => item.doubtFields.includes(d.field));
    // Un dato sin valor solo sale si hay una duda abierta sobre él («Falta…»).
    if (item.label === null && !doubt) continue;
    const span = item.neverSaid ? null : validSpan(spans[item.slot], length);
    out.push({
      id: `${action.key}.${item.slot}`,
      kind: item.kind,
      field: item.field,
      start: span ? span[0] : null,
      end: span ? span[1] : null,
      source: span ? 'SAID' : 'INFERRED',
      label: item.label,
      status: doubt
        ? 'DOUBT'
        : (item.warns ?? []).some((w) => warned.has(w))
          ? 'WARNING'
          : 'OK',
      edited: item.editFields.some((f) => patched.has(f)),
    });
  }

  const said = out
    .filter((e) => e.start !== null)
    .sort((a, b) => (a.start as number) - (b.start as number));
  const kept: AssistantEntity[] = [];
  for (const entity of said) {
    const previous = kept[kept.length - 1];
    if (previous && (entity.start as number) < (previous.end as number)) {
      // Defensa: dos posiciones que se pisan no pueden salir las dos.
      entity.start = null;
      entity.end = null;
      entity.source = 'INFERRED';
    } else kept.push(entity);
  }
  const inferred = out.filter((e) => e.start === null);
  return [...kept, ...inferred].slice(0, MAX_ENTITIES);
}
