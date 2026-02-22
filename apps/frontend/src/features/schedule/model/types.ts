export type ScheduleResourceType = 'CAPACITY' | 'MECHANIC' | 'BAY'

export type ScheduleResource = {
  id: string
  tenantId: string
  type: ScheduleResourceType
  refId?: string | null
  name: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type ScheduleSlot = {
  id: string
  tenantId: string
  resourceId: string
  date: string
  startTime: string
  endTime: string
  capacityMinutes: number
  bookedMinutes: number
  remainingMinutes: number
  createdAt: string
  updatedAt: string
}

export type AvailabilityPreference = 'AM' | 'PM' | 'ANY'

export type ScheduleAvailability = {
  date: string
  resourceId: string
  requestedMinutes: number
  summary: {
    totalCapacityMinutes: number
    totalBookedMinutes: number
    totalRemainingMinutes: number
  }
  windows: {
    amRemainingMinutes: number
    pmRemainingMinutes: number
  }
  suggestions: Array<{
    startTime: string
    endTime: string
    preferenceBucket: 'AM' | 'PM'
    remainingAfterBooking: number
  }>
}

export type BulkUpsertSlotsDto = {
  from: string
  to: string
  weekdays: number[]
  startTime: string
  endTime: string
  slotMinutes: number
  capacityPerSlotMinutes: number
  resourceId?: string
}

