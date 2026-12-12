import { z } from 'zod'
import { SUPPLIER_LIMITS as L } from '@/features/suppliers/model/limits'
import type { CreateSupplierDto } from '@/features/suppliers/model/types'
import '@/shared/forms/zod-es'

const optionalText = (max: number) => z.string().max(max)

/** Como `@IsUrl` del backend: un dominio con punto, con o sin protocolo (proveedor.es, https://proveedor.es). */
const URL_REGEX = /^(https?:\/\/)?[^\s/$.?#][^\s/$?#]*\.[^\s/$?#][^\s]*$/i

/** Esquema del alta de proveedor: mismas reglas que `CreateSupplierDto`. */
export const supplierFormSchema = z.object({
  name: z.string().trim().min(1, 'Obligatorio').max(L.name),
  taxId: z.string().trim().min(1, 'Obligatorio').max(L.taxId),
  contactName: optionalText(L.contactName),
  phone: optionalText(L.phone),
  email: z
    .string()
    .trim()
    .max(L.email)
    .refine((value) => value === '' || z.email().safeParse(value).success, 'Email no válido'),
  website: z
    .string()
    .trim()
    .max(L.website)
    .refine((value) => value === '' || URL_REGEX.test(value), 'Web no válida, p. ej. proveedor.es'),
  address: optionalText(L.address),
  city: optionalText(L.city),
  postalCode: optionalText(L.postalCode),
  country: optionalText(L.country),
  notes: optionalText(L.notes),
})

export type SupplierFormValues = z.infer<typeof supplierFormSchema>

export const supplierFormDefaults: SupplierFormValues = {
  name: '',
  taxId: '',
  contactName: '',
  phone: '',
  email: '',
  website: '',
  address: '',
  city: '',
  postalCode: '',
  country: '',
  notes: '',
}

/** Cuerpo para el servidor: los textos vacíos se omiten. */
export function supplierFormPayload(values: SupplierFormValues): CreateSupplierDto {
  const optional = (value: string) => value.trim() || undefined
  return {
    name: values.name.trim(),
    taxId: values.taxId.trim(),
    phone: optional(values.phone),
    email: optional(values.email),
    address: optional(values.address),
    city: optional(values.city),
    postalCode: optional(values.postalCode),
    country: optional(values.country),
    contactName: optional(values.contactName),
    website: optional(values.website),
    notes: optional(values.notes),
  }
}
