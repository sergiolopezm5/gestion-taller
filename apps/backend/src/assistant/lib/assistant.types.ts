export const ASSISTANT_ACTION_TYPES = [
  'CLOCK_START',
  'CLOCK_STOP',
  'ADD_LABOR',
  'ADD_MATERIAL',
  'CREATE_WORK_ORDER',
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

export type AssistantDoubtKind = 'MULTIPLE' | 'MISSING';

export interface AssistantDoubtOption {
  id: string;
  label: string;
}

export interface AssistantDoubt {
  field: string;
  kind: AssistantDoubtKind;
  options?: AssistantDoubtOption[];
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
  // ADD_LABOR
  serviceId?: string;
  newServiceName?: string;
  minutes?: number;
  // ADD_MATERIAL
  inventoryItemId?: string;
  isPlaceholder?: boolean;
  placeholderLabel?: string;
  quantity?: number;
  unit?: string;
  // CREATE_WORK_ORDER
  vehicleId?: string;
  jobs?: AssistantPatchJob[];
}
