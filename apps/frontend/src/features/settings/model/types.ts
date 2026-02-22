export type AgendaMode = 'CAPACITY' | 'MECHANICS' | 'BAYS' | 'MIXED'
export type CapacityMode = 'SLOTS' | 'DAILY_TOTAL'

export type TenantSettings = {
  id: string
  tenantId: string
  workdayStartTime: string
  workdayEndTime: string
  slotMinutes: number
  agendaMode: AgendaMode
  capacityMode: CapacityMode
  defaultDailyCapacityMinutes: number | null
  trackInventory: boolean
  allowNegativeStock: boolean
  createdAt: string
  updatedAt: string
}

export type UpdateTenantSettingsDto = {
  workdayStartTime: string
  workdayEndTime: string
  slotMinutes: number
  agendaMode: AgendaMode
  capacityMode: CapacityMode
  defaultDailyCapacityMinutes?: number | null
  trackInventory: boolean
  allowNegativeStock: boolean
}
