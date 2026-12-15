import { useId, useState } from 'react'
import type { Customer } from '@/features/customers/model/types'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import type { Vehicle } from '@/features/vehicles/model/types'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import { FormModal } from '@/shared/ui/form-modal'

type QuickCreateEntityDialogProps =
  | {
      mode: 'customer'
      open: boolean
      initialValue: string
      initialPhone?: string
      onOpenChange: (open: boolean) => void
      onCustomerCreated: (customer: Customer) => void
    }
  | {
      mode: 'vehicle'
      open: boolean
      initialValue: string
      initialBrand?: string
      initialModel?: string
      customerId: string
      customers: Customer[]
      onOpenChange: (open: boolean) => void
      onVehicleCreated: (vehicle: Vehicle) => void
    }

export function WorkOrderQuickCreateEntityDialog(props: QuickCreateEntityDialogProps) {
  const formId = useId()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()

  if (props.mode === 'customer') {
    return (
      <FormModal
        open={props.open}
        onOpenChange={props.onOpenChange}
        title="Nuevo cliente"
        description="Crea un cliente rápido sin salir de la orden de trabajo."
        formId={formId}
        isSubmitting={isSubmitting}
        errorMessage={errorMessage}
        submitLabel="Crear cliente"
      >
        <CreateCustomerForm
          formId={formId}
          hideSubmitButton
          initialName={props.initialValue}
          initialPhone={props.initialPhone}
          onSubmittingChange={setIsSubmitting}
          onErrorMessageChange={setErrorMessage}
          onSuccess={(customer) => {
            if (!customer) return
            props.onCustomerCreated(customer)
            props.onOpenChange(false)
          }}
        />
      </FormModal>
    )
  }

  return (
    <FormModal
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Nuevo vehículo"
      description="Crea un vehículo para el cliente seleccionado."
      formId={formId}
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      submitLabel="Crear vehículo"
    >
      <CreateVehicleForm
        customers={props.customers}
        formId={formId}
        hideSubmitButton
        initialCustomerId={props.customerId}
        initialPlate={props.initialValue}
        initialBrand={props.initialBrand}
        initialModel={props.initialModel}
        lockCustomer
        onSubmittingChange={setIsSubmitting}
        onErrorMessageChange={setErrorMessage}
        onSuccess={(vehicle) => {
          if (!vehicle) return
          props.onVehicleCreated(vehicle)
          props.onOpenChange(false)
        }}
      />
    </FormModal>
  )
}
