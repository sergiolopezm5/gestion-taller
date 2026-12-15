import { z } from 'zod'
import { VEHICLE_LIMITS as L } from '@/features/vehicles/model/limits'
import type { FuelType, Vehicle } from '@/features/vehicles/model/types'
import { intString } from '@/shared/forms/number-fields'
import '@/shared/forms/zod-es'

const optionalText = (max: number) => z.string().max(max)

/**
 * Esquema del formulario de vehículo (alta y edición): mismas reglas que `CreateVehicleDto`.
 * Los números se guardan como texto y se convierten al enviar. En edición no se pide el cliente.
 */
export function vehicleFormSchema(requireCustomer: boolean) {
  return z.object({
    customerId: requireCustomer ? z.string().min(1, 'Selecciona un cliente') : z.string(),
    plate: z
      .string()
      .trim()
      .min(1, 'Obligatorio')
      .min(L.plateMin, `Mínimo ${L.plateMin} caracteres`)
      .max(L.plate),
    vin: optionalText(L.vin),
    brand: optionalText(L.brand),
    model: optionalText(L.model),
    year: intString({ min: L.yearMin, max: new Date().getFullYear() + 1 }),
    color: optionalText(L.color),
    fuelType: z.string(),
    engineCc: intString({ min: L.engineCcMin }),
    engineType: optionalText(L.engineType),
    itvExpiryDate: z.string(),
    insuranceExpiryDate: z.string(),
    currentKm: intString({ min: 0 }),
    notes: optionalText(L.notes),
  })
}

export type VehicleFormValues = z.infer<ReturnType<typeof vehicleFormSchema>>

export function vehicleFormDefaults(opts: {
  initialData?: Vehicle
  initialCustomerId?: string
  initialPlate?: string
  initialBrand?: string
  initialModel?: string
}): VehicleFormValues {
  const { initialData, initialCustomerId, initialPlate, initialBrand, initialModel } = opts
  return {
    customerId: initialData?.customerId ?? initialCustomerId ?? '',
    plate: initialData?.plate ?? initialPlate ?? '',
    vin: initialData?.vin ?? '',
    brand: initialData?.brand ?? initialBrand ?? '',
    model: initialData?.model ?? initialModel ?? '',
    year: initialData?.year ? String(initialData.year) : '',
    color: initialData?.color ?? '',
    fuelType: initialData?.fuelType ?? '',
    engineCc: initialData?.engineCc ? String(initialData.engineCc) : '',
    engineType: initialData?.engineType ?? '',
    itvExpiryDate: initialData?.itvExpiryDate ? initialData.itvExpiryDate.slice(0, 10) : '',
    insuranceExpiryDate: initialData?.insuranceExpiryDate ? initialData.insuranceExpiryDate.slice(0, 10) : '',
    currentKm: initialData?.currentKm != null ? String(initialData.currentKm) : '',
    notes: initialData?.notes ?? '',
  }
}

/** Cuerpo para el servidor (sin `customerId`): los textos vacíos se omiten. */
export function vehicleFormPayload(values: VehicleFormValues) {
  const num = (value: string) => (value.trim() ? Number(value) : undefined)
  return {
    plate: values.plate.trim(),
    brand: values.brand || undefined,
    model: values.model || undefined,
    vin: values.vin || undefined,
    year: num(values.year),
    color: values.color || undefined,
    fuelType: (values.fuelType || undefined) as FuelType | undefined,
    engineCc: num(values.engineCc),
    engineType: values.engineType || undefined,
    notes: values.notes || undefined,
    itvExpiryDate: values.itvExpiryDate || undefined,
    insuranceExpiryDate: values.insuranceExpiryDate || undefined,
    currentKm: num(values.currentKm),
  }
}
