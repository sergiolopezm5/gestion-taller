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
  fluidsLookupAllowed: boolean
  fluidsLookupEnabled: boolean
  brandColor: string
  ctaColor: string
  timeZone: string
  weeklySchedule: Record<string, Array<{ start: string; end: string }>> | null
  parallelCapacity: number
  autoPlanEnabled: boolean
  breakPolicy?: 'MOVE_TO_NEXT_SPAN' | 'SPLIT_ACROSS_BREAK'
  boardHideClosedAfterDays: number
  tvShowCustomerName: boolean
  tvRotationSeconds: number
  // Datos de empresa
  companyName?: string | null
  companyCif?: string | null
  companyAddress?: string | null
  companyCity?: string | null
  companyPostalCode?: string | null
  companyProvince?: string | null
  companyPhone?: string | null
  companyEmail?: string | null
  /** Solo lectura: ya no se edita (T-0035); el logo se sube en /settings/logo. */
  companyLogoUrl?: string | null
  defaultIvaPercent?: string | null
  defaultLaborRate?: string | null
  invoiceFooterText?: string | null
  createdAt: string
  updatedAt: string
}

export type TenantBranding = {
  appKey: string
  appName: string
  appShortName: string | null
  logoVersion: number
  hasLogo: boolean
}

export type TenantAppearance = {
  brandColor: string
  ctaColor: string
  /** Ausente en la caché local y en los valores por defecto. */
  branding?: TenantBranding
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
  brandColor?: string
  ctaColor?: string
  // Datos de empresa (siempre opcionales)
  companyName?: string
  companyCif?: string
  companyAddress?: string
  companyCity?: string
  companyPostalCode?: string
  companyProvince?: string
  companyPhone?: string
  companyEmail?: string
  defaultIvaPercent?: number
  /** `null` borra la tarifa por defecto. */
  defaultLaborRate?: number | null
  invoiceFooterText?: string
}

export type UpdateAppearanceSettingsDto = Pick<
  UpdateTenantSettingsDto,
  'brandColor' | 'ctaColor'
>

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
  | 'defaultIvaPercent'
  | 'defaultLaborRate'
  | 'invoiceFooterText'
>

export type UpdatePlanningSettingsDto = {
  agendaMode?: AgendaMode
  weeklySchedule?: Record<string, Array<{ start: string; end: string }>>
  parallelCapacity?: number
  slotMinutes?: number
  autoPlanEnabled?: boolean
  breakPolicy?: 'MOVE_TO_NEXT_SPAN' | 'SPLIT_ACROSS_BREAK'
  boardHideClosedAfterDays?: number
  timeZone?: string
  tvShowCustomerName?: boolean
  tvRotationSeconds?: number
  trackInventory?: boolean
  allowNegativeStock?: boolean
}

export type LaborDefaults = {
  /** Tarifa del taller en €/h (p. ej. `"45.00"`), o `null` si no hay. */
  defaultLaborRate: string | null
}
