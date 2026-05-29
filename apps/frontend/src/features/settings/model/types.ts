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
  plateLookupAllowed: boolean
  plateLookupEnabled: boolean
  // Datos de empresa
  companyName?: string | null
  companyCif?: string | null
  companyAddress?: string | null
  companyCity?: string | null
  companyPostalCode?: string | null
  companyProvince?: string | null
  companyPhone?: string | null
  companyEmail?: string | null
  companyLogoUrl?: string | null
  defaultIvaPercent?: string | null
  invoiceFooterText?: string | null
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
  plateLookupEnabled?: boolean
  // Datos de empresa (siempre opcionales)
  companyName?: string
  companyCif?: string
  companyAddress?: string
  companyCity?: string
  companyPostalCode?: string
  companyProvince?: string
  companyPhone?: string
  companyEmail?: string
  companyLogoUrl?: string
  defaultIvaPercent?: number
  invoiceFooterText?: string
}

export type UpdateCompanySettingsDto = Pick<
  UpdateTenantSettingsDto,
  | 'companyName'
  | 'companyCif'
  | 'companyAddress'
  | 'companyCity'
  | 'companyPostalCode'
  | 'companyProvince'
  | 'companyPhone'
  | 'companyEmail'
  | 'companyLogoUrl'
  | 'defaultIvaPercent'
  | 'invoiceFooterText'
>
