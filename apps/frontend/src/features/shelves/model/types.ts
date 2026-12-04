export type ShelfKitStatus = 'PENDING' | 'PARTIAL' | 'READY'

export type Shelf = {
  id: string
  code: string
  isActive: boolean
  assignments: Array<{
    id: string
    kitStatus: ShelfKitStatus
    workOrder: {
      id: string
      internalNumber: string
      vehiclePlateText?: string | null
      vehicleBrandText?: string | null
      vehicleModelText?: string | null
      vehicle?: { plate: string; brand?: string | null; model?: string | null } | null
    }
  }>
}

export type ShelfAssignment = {
  id: string
  workOrderId: string
  stagingSlotId: string
  kitStatus: ShelfKitStatus
  needsReview: boolean
  pickupNote?: string | null
  pickupNotedAt?: string | null
  assignedAt: string
  stagingSlot: { id: string; code: string }
}
