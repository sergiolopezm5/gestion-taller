import { z } from 'zod'
import { SETTINGS_LIMITS as L } from '@/features/settings/model/limits'
import type { TenantSettings, UpdateCompanySettingsDto } from '@/features/settings/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

const text = (max: number) => z.string().max(max)

/** Hasta dos decimales, como `@IsNumber({ maxDecimalPlaces: 2 })` del DTO. */
const twoDecimals = (value: string) => {
  const trimmed = value.trim()
  return trimmed === '' || /^-?\d+(\.\d{1,2})?$/.test(trimmed)
}

/** Esquema de «Datos de empresa»: mismas reglas que `UpdateTenantSettingsDto` (D-387). */
export const companySettingsFormSchema = z.object({
  companyName: text(L.companyName),
  companyCif: text(L.companyCif),
  companyAddress: text(L.companyAddress),
  companyCity: text(L.companyCity),
  companyPostalCode: text(L.companyPostalCode),
  companyProvince: text(L.companyProvince),
  companyPhone: text(L.companyPhone),
  companyEmail: text(L.companyEmail).refine(
    (value) => value.trim() === '' || z.email().safeParse(value.trim()).success,
    'Email no válido',
  ),
  defaultIvaPercent: decimalString({ min: 0, max: 100 }),
  defaultLaborRate: decimalString({ min: 0, max: 9999.99 }).refine(twoDecimals, 'Máximo 2 decimales'),
  invoiceFooterText: text(L.invoiceFooterText),
})

export type CompanySettingsFormValues = z.infer<typeof companySettingsFormSchema>

const numberText = (value: string | null | undefined) => (value ? String(parseFloat(value)) : '')

export function companySettingsFormValues(settings: TenantSettings): CompanySettingsFormValues {
  return {
    companyName: settings.companyName ?? '',
    companyCif: settings.companyCif ?? '',
    companyAddress: settings.companyAddress ?? '',
    companyCity: settings.companyCity ?? '',
    companyPostalCode: settings.companyPostalCode ?? '',
    companyProvince: settings.companyProvince ?? '',
    companyPhone: settings.companyPhone ?? '',
    companyEmail: settings.companyEmail ?? '',
    defaultIvaPercent: numberText(settings.defaultIvaPercent) || '21',
    defaultLaborRate: numberText(settings.defaultLaborRate),
    invoiceFooterText: settings.invoiceFooterText ?? '',
  }
}

/** Vacío = no se manda (conserva lo guardado), salvo la tarifa, donde vacío la quita (`null`). */
export function companySettingsPayload(values: CompanySettingsFormValues): UpdateCompanySettingsDto {
  const optional = (value: string) => value.trim() || undefined
  const iva = values.defaultIvaPercent.trim()
  const rate = values.defaultLaborRate.trim()
  return {
    companyName: optional(values.companyName),
    companyCif: optional(values.companyCif),
    companyAddress: optional(values.companyAddress),
    companyCity: optional(values.companyCity),
    companyPostalCode: optional(values.companyPostalCode),
    companyProvince: optional(values.companyProvince),
    companyPhone: optional(values.companyPhone),
    companyEmail: optional(values.companyEmail),
    defaultIvaPercent: iva ? Number(iva) : undefined,
    defaultLaborRate: rate ? Number(rate) : null,
    invoiceFooterText: optional(values.invoiceFooterText),
  }
}
