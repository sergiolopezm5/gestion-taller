/**
 * Longitudes máximas de los ajustes del taller. Mismos valores que el `@MaxLength` de
 * `UpdateTenantSettingsDto` (datos de empresa y pie de factura, D-387), `PurgeDataDto`
 * (confirmación) y `UpdateBrandingDto` (nombre corto).
 */
export const SETTINGS_LIMITS = {
  companyName: 200,
  companyCif: 20,
  companyAddress: 300,
  companyCity: 100,
  companyProvince: 100,
  companyPostalCode: 20,
  companyPhone: 50,
  companyEmail: 254,
  invoiceFooterText: 2000,
  timeZone: 64,
  purgeConfirmation: 20,
  shortName: 12,
} as const
