/** Longitudes máximas de la OT. Mismos valores que el `@MaxLength` de `CreateWorkOrderDto`, `UpdateWorkOrderDto`, `ConvertAppointmentToWorkOrderDto` y `WorkOrderConsentSignatureDto` (D-380). */
export const WORK_ORDER_LIMITS = {
  title: 120,
  customerContactName: 200,
  customerContactPhone: 50,
  vehiclePlateText: 20,
  vehicleBrandText: 60,
  vehicleModelText: 60,
  notes: 2000,
  jobName: 200,
  jobDescription: 2000,
  consentSignerName: 200,
  consentText: 4000,
} as const
