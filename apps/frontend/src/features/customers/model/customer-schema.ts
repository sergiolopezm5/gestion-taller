import { z } from 'zod'
import { CUSTOMER_LIMITS as L } from '@/features/customers/model/limits'
import type { Customer } from '@/features/customers/model/types'
import '@/shared/forms/zod-es'

const optionalText = (max: number) => z.string().max(max)

/** Esquema del formulario de cliente (alta y edición). Los textos opcionales vacíos no se envían. */
export const customerFormSchema = z.object({
  customerType: z.enum(['INDIVIDUAL', 'COMPANY']),
  name: z.string().trim().min(1, 'Obligatorio').max(L.name),
  companyName: optionalText(L.companyName),
  nif: optionalText(L.nif),
  phone: optionalText(L.phone),
  phone2: optionalText(L.phone2),
  email: z
    .string()
    .trim()
    .max(L.email)
    .refine((value) => value === '' || z.email().safeParse(value).success, 'Email no válido'),
  address: optionalText(L.address),
  city: optionalText(L.city),
  province: optionalText(L.province),
  postalCode: optionalText(L.postalCode),
  country: optionalText(L.country),
  notes: optionalText(L.notes),
})

export type CustomerFormValues = z.infer<typeof customerFormSchema>

export function customerFormDefaults(
  initialData?: Customer,
  initialName?: string,
  initialPhone?: string,
): CustomerFormValues {
  return {
    customerType: initialData?.customerType ?? 'INDIVIDUAL',
    name: initialData?.name ?? initialName ?? '',
    companyName: initialData?.companyName ?? '',
    nif: initialData?.nif ?? '',
    phone: initialData?.phone ?? initialPhone ?? '',
    phone2: initialData?.phone2 ?? '',
    email: initialData?.email ?? '',
    address: initialData?.address ?? '',
    city: initialData?.city ?? '',
    province: initialData?.province ?? '',
    postalCode: initialData?.postalCode ?? '',
    country: initialData?.country ?? 'España',
    notes: initialData?.notes ?? '',
  }
}

/** Cuerpo para el servidor: los textos vacíos se omiten. */
export function customerFormPayload(values: CustomerFormValues) {
  return {
    name: values.name,
    customerType: values.customerType,
    companyName: values.companyName || undefined,
    nif: values.nif || undefined,
    phone: values.phone || undefined,
    phone2: values.phone2 || undefined,
    email: values.email || undefined,
    address: values.address || undefined,
    city: values.city || undefined,
    province: values.province || undefined,
    postalCode: values.postalCode || undefined,
    country: values.country || undefined,
    notes: values.notes || undefined,
  }
}
