export type WorkflowListColumnKey =
  | 'orderId'
  | 'customerName'
  | 'vehiclePlate'
  | 'vehicleBrandModel'
  | 'status'
  | 'tags'
  | 'km'
  | 'consentGiven'
  | 'createdAt'
  | 'updatedAt'

export const WORKFLOW_LIST_COLUMN_DEFAULTS: WorkflowListColumnKey[] = [
  'orderId',
  'customerName',
  'vehiclePlate',
  'status',
  'createdAt',
]

export const WORKFLOW_LIST_COLUMNS: Array<{ key: WorkflowListColumnKey; label: string }> = [
  { key: 'orderId', label: 'OT' },
  { key: 'customerName', label: 'Cliente' },
  { key: 'vehiclePlate', label: 'Matrícula' },
  { key: 'vehicleBrandModel', label: 'Vehículo' },
  { key: 'status', label: 'Estado' },
  { key: 'tags', label: 'Tags' },
  { key: 'km', label: 'KM' },
  { key: 'consentGiven', label: 'Consentimiento' },
  { key: 'createdAt', label: 'Creada' },
  { key: 'updatedAt', label: 'Actualizada' },
]

const workflowListColumnKeySet = new Set<WorkflowListColumnKey>(WORKFLOW_LIST_COLUMNS.map((c) => c.key))

export function sanitizeWorkflowListVisibleColumns(value: string[] | undefined | null) {
  const filtered = (value ?? []).filter(
    (key): key is WorkflowListColumnKey => workflowListColumnKeySet.has(key as WorkflowListColumnKey),
  )

  if (filtered.length === 0) return [...WORKFLOW_LIST_COLUMN_DEFAULTS]
  return [...new Set(filtered)]
}
