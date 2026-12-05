export const ASSISTANT_ACTION_TYPES = [
  'CLOCK_START',
  'CLOCK_STOP',
  'ADD_LABOR',
  'ADD_MATERIAL',
  'CREATE_WORK_ORDER',
  'CREATE_APPOINTMENT',
  'RESCHEDULE_APPOINTMENT',
  'SET_APPOINTMENT_STATUS',
  'ADD_APPOINTMENT_JOBS',
  'ASSIGN_APPOINTMENT_MECHANIC',
] as const;

export type AssistantActionType = (typeof ASSISTANT_ACTION_TYPES)[number];

export type AssistantActionStatus =
  | 'READY'
  | 'NEEDS_INPUT'
  | 'BLOCKED'
  | 'PENDING_APPROVAL'
  | 'APPLIED'
  | 'FAILED'
  | 'REJECTED';

/**
 * `CHOICE` es una duda con valor por defecto (`defaultOptionId`): ya está aplicado en `resolved`,
 * no impide `READY` y el cliente puede cambiarlo.
 */
export type AssistantDoubtKind = 'MULTIPLE' | 'MISSING' | 'CHOICE';

export interface AssistantDoubtOption {
  id: string;
  label: string;
}

export interface AssistantDoubt {
  field: string;
  kind: AssistantDoubtKind;
  options?: AssistantDoubtOption[];
  /** Solo con `kind: 'CHOICE'`: la opción ya elegida. */
  defaultOptionId?: string;
  /** Motivo en español para mostrar (huecos sin opciones, hora pasada, fuera de horario…). */
  message?: string;
}

/** Acción guardada en `AssistantDraft.actions` (esquema v1). */
export interface AssistantActionV1 {
  key: string;
  type: AssistantActionType;
  status: AssistantActionStatus;
  blockedReason: string | null;
  input: Record<string, unknown>;
  resolved: Record<string, unknown>;
  doubts: AssistantDoubt[];
  warnings: string[];
  result: Record<string, unknown> | null;
  error: string | null;
  /**
   * Interno (T-0027a, D-226): posición `[start, end)` en `draft.transcript` de cada dato dicho,
   * por slot (`plate`, `minutes`, `jobs.0`…). Nunca lo envía el cliente ni sale en la respuesta.
   * Sin él (borrador antiguo) la acción no devuelve `entities`; vacío = todo `INFERRED`.
   */
  spans?: Record<string, [number, number]>;
  /** Interno: campos de `resolved` que el usuario corrigió con `PATCH` (marca `edited`). */
  patched?: string[];
}

export type AssistantEntityKind =
  | 'PLATE'
  | 'WORK_ORDER'
  | 'JOB'
  | 'DURATION'
  | 'RATE'
  | 'NOTE'
  | 'MATERIAL'
  | 'QUANTITY'
  | 'PERSON'
  | 'PHONE'
  | 'DAY'
  | 'TIME'
  | 'MECHANIC'
  | 'APPOINTMENT'
  | 'STATUS';

/** Dato extraído de la frase (T-0027a): solo lectura, se calcula en cada respuesta. */
export interface AssistantEntity {
  /** `${action.key}.${slot}`: `a1.plate`, `a1.minutes`, `a1.jobs.0`, `a1.jobs.0.minutes`… */
  id: string;
  kind: AssistantEntityKind;
  /** Campo de `PATCH /assistant/drafts/:id` que lo corrige; `null` si no es editable. */
  field: string | null;
  /** Posición en `draft.transcript`; `null` si lo dedujo el asistente. */
  start: number | null;
  end: number | null;
  source: 'SAID' | 'INFERRED';
  /** Valor actual (de `resolved`); `null` si falta y hay una duda abierta. */
  label: string | null;
  status: 'OK' | 'DOUBT' | 'WARNING';
  /** El usuario lo corrigió con `PATCH`. */
  edited: boolean;
}

/** Trabajo de una OT nueva (`CREATE_WORK_ORDER`). */
export interface AssistantPatchJob {
  name: string;
  estimatedMinutes: number;
}

/** Campos que el cliente puede corregir con PATCH en `resolved`. */
export interface AssistantResolvedPatch {
  workOrderId?: string;
  workOrderServiceId?: string;
  workOrderServiceLaborId?: string;
  timeEntryId?: string;
  // CLOCK_START
  notes?: string;
  // ADD_LABOR
  /** En ADD_MATERIAL también admite `'none'` (sin trabajo concreto). */
  serviceId?: string;
  newServiceName?: string;
  minutes?: number;
  /** Cadena decimal ≥ 0 con 2 decimales como mucho, o null (sin tarifa). */
  rateSnapshot?: string | null;
  note?: string;
  // ADD_MATERIAL
  inventoryItemId?: string;
  isPlaceholder?: boolean;
  placeholderLabel?: string;
  quantity?: number;
  unit?: string;
  // CREATE_WORK_ORDER
  vehicleId?: string;
  /** Matrícula temporal (sin vehículo dado de alta); excluye a `vehicleId`. */
  vehiclePlateText?: string;
  /** Marca y modelo del vehículo temporal; solo cuentan sin `vehicleId`. Vacío los borra. */
  vehicleBrandText?: string;
  vehicleModelText?: string;
  /** Contacto temporal; solo cuenta cuando no hay vehículo. Vacío lo borra. */
  customerContactName?: string;
  customerContactPhone?: string;
  jobs?: AssistantPatchJob[];
  // CREATE_APPOINTMENT
  /** Id sintético de un hueco propuesto: `startAtISO|mechanicId|bayId` o, sin hora, `AAAA-MM-DD|mechanicId|`. */
  slotId?: string;
  /** «Otra hora»: ISO 8601, no en el pasado. */
  startAt?: string;
  /** «Sin hora»: día `AAAA-MM-DD` (excluye `slotId` y `startAt`). */
  scheduledDate?: string;
  /** Mecánico de la cita; `null` = sin mecánico. */
  mechanicId?: string | null;
  /** Vuelve a pedir huecos a la capacidad (también tras un hueco ocupado). */
  refreshSlots?: boolean;
  // RESCHEDULE_APPOINTMENT, SET_APPOINTMENT_STATUS, ADD_APPOINTMENT_JOBS, ASSIGN_APPOINTMENT_MECHANIC
  /** Cita elegida entre las candidatas de la duda `appointmentId`. */
  appointmentId?: string;
  /** `SET_APPOINTMENT_STATUS`: `CANCELLED`, `NO_SHOW` o `SCHEDULED`. */
  newStatus?: string;
}
