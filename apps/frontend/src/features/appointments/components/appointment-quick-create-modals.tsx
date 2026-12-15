import { useState } from 'react'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { FormModal } from '@/shared/ui/form-modal'

/**
 * Alta rápida de cliente y de vehículo desde la cita. Son modales hermanos del formulario de la
 * cita (no anidados): cada uno lleva su propio formulario y su propio banner de error.
 */
export function AppointmentQuickCreateModals({
  formId,
  customers,
  customerId,
  customerInitialName,
  customerInitialPhone,
  vehicleInitialPlate,
  customerOpen,
  onCustomerOpenChange,
  vehicleOpen,
  onVehicleOpenChange,
  openVehicleAfterCustomer,
  onOpenVehicleAfterCustomerChange,
  onCustomerCreated,
  onVehicleCreated,
}: {
  formId: string
  customers: Customer[]
  customerId: string
  /** Lo escrito en el picker (o el contacto temporal) con lo que se abre el alta. */
  customerInitialName?: string
  customerInitialPhone?: string
  vehicleInitialPlate?: string
  customerOpen: boolean
  onCustomerOpenChange: (open: boolean) => void
  vehicleOpen: boolean
  onVehicleOpenChange: (open: boolean) => void
  openVehicleAfterCustomer: boolean
  onOpenVehicleAfterCustomerChange: (value: boolean) => void
  onCustomerCreated: (customer: Customer) => void
  onVehicleCreated: (vehicle: Vehicle) => void
}) {
  const [customerSubmitting, setCustomerSubmitting] = useState(false)
  const [vehicleSubmitting, setVehicleSubmitting] = useState(false)
  const [customerError, setCustomerError] = useState<string>()
  const [vehicleError, setVehicleError] = useState<string>()

  return (
    <>
      <FormModal
        open={customerOpen}
        onOpenChange={(open) => {
          onCustomerOpenChange(open)
          if (!open) {
            setCustomerError(undefined)
            setCustomerSubmitting(false)
            onOpenVehicleAfterCustomerChange(false)
          }
        }}
        title="Nuevo cliente"
        formId={`${formId}-quick-create-customer`}
        submitLabel="Crear cliente"
        isSubmitting={customerSubmitting}
        errorMessage={customerError}
        maxWidthClassName="max-w-xl"
      >
        <CreateCustomerForm
          formId={`${formId}-quick-create-customer`}
          hideSubmitButton
          initialName={customerInitialName}
          initialPhone={customerInitialPhone}
          onSubmittingChange={setCustomerSubmitting}
          onErrorMessageChange={setCustomerError}
          onSuccess={(createdCustomer) => {
            if (!createdCustomer) return
            onCustomerCreated(createdCustomer)
            onCustomerOpenChange(false)
            setCustomerError(undefined)
            if (openVehicleAfterCustomer) {
              onOpenVehicleAfterCustomerChange(false)
              setTimeout(() => onVehicleOpenChange(true), 0)
            }
          }}
        />
      </FormModal>

      <FormModal
        open={vehicleOpen}
        onOpenChange={(open) => {
          onVehicleOpenChange(open)
          if (!open) {
            setVehicleError(undefined)
            setVehicleSubmitting(false)
          }
        }}
        title="Nuevo vehículo"
        formId={`${formId}-quick-create-vehicle`}
        submitLabel="Crear vehículo"
        isSubmitting={vehicleSubmitting}
        errorMessage={vehicleError}
        maxWidthClassName="max-w-xl"
      >
        <CreateVehicleForm
          customers={customers}
          formId={`${formId}-quick-create-vehicle`}
          hideSubmitButton
          initialCustomerId={customerId || undefined}
          initialPlate={vehicleInitialPlate}
          lockCustomer={Boolean(customerId)}
          onSubmittingChange={setVehicleSubmitting}
          onErrorMessageChange={setVehicleError}
          onSuccess={(createdVehicle) => {
            if (!createdVehicle) return
            onVehicleCreated(createdVehicle)
            onVehicleOpenChange(false)
            setVehicleError(undefined)
          }}
        />
      </FormModal>
    </>
  )
}
