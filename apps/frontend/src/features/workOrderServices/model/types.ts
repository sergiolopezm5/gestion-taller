export type DecimalLike = string | number

export type WorkOrderServiceStatus = 'DRAFT' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type WorkOrderServiceLaborStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'

export type WorkOrderService = {
  id: string
  tenantId: string
  workOrderId: string
  /** Vacío en el servicio principal si no se le ha puesto nombre. */
  name: string
  /** Servicio principal de la OT (D-312): uno por OT, no se borra. */
  isDefault: boolean
  description: string | null
  note: string | null
  status: WorkOrderServiceStatus
  tags: string[]
  position: number
  estimatedMinutes: number
  workedMinutes: number
  billedMinutes: number
  createdAt: string
  updatedAt: string
}

export type WorkOrderServiceLabor = {
  id: string
  tenantId: string
  workOrderId: string
  serviceId: string | null
  position: number
  mechanicId: string | null
  name: string
  description: string | null
  status: WorkOrderServiceLaborStatus
  tags: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  estimatedMinutes: number | null
  billedMinutes: number | null
  rateSnapshot: DecimalLike | null
  discountPercent: DecimalLike | null
  discountAmount: DecimalLike | null
  subtotalSnapshot: DecimalLike | null
  createdAt: string
  updatedAt: string
  service?: {
    id: string
    name: string
    status: string
    position: number
  } | null
}

export type CreateWorkOrderServiceDto = {
  name: string
  description?: string
  note?: string
  tags?: string[]
  position?: number
  estimatedMinutes?: number
}

export type ApplyServiceTemplateDto = {
  templateId: string
}

export type SaveServiceAsTemplateDto = {
  name?: string
  description?: string | null
}

export type UpdateWorkOrderServiceDto = Partial<{
  name: string
  description: string | null
  note: string | null
  status: WorkOrderServiceStatus
  tags: string[]
  position: number
  estimatedMinutes: number
}>

export type CreateWorkOrderServiceLaborDto = {
  name: string
  description?: string
  position?: number
  mechanicId?: string | null
  status?: WorkOrderServiceLaborStatus
  tags?: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  estimatedMinutes?: number | null
  billedMinutes?: number | null
  rateSnapshot?: DecimalLike | null
  discountPercent?: DecimalLike | null
  discountAmount?: DecimalLike | null
  subtotalSnapshot?: DecimalLike | null
}

export type UpdateWorkOrderServiceLaborDto = Partial<CreateWorkOrderServiceLaborDto>

export type CreateWorkOrderLaborDto = CreateWorkOrderServiceLaborDto & {
  serviceId?: string | null
}

export type UpdateWorkOrderLaborDto = Partial<CreateWorkOrderLaborDto>

export type ReorderWorkOrderServiceLaborsDto = {
  orderedIds: string[]
}

export type ReorderWorkOrderLaborsDto = {
  serviceId?: string | null
  orderedIds: string[]
}

export type ReorderWorkOrderServicesDto = {
  orderedIds: string[]
}

export type WorkflowTagColorKey =
  | 'slate'
  | 'gray'
  | 'red'
  | 'orange'
  | 'amber'
  | 'green'
  | 'teal'
  | 'blue'
  | 'indigo'
  | 'rose'
