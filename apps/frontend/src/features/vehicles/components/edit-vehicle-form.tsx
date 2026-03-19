import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { CreateVehicleForm } from './create-vehicle-form'

export function EditVehicleForm({
  vehicle,
  customers,
  formId,
  hideSubmitButton,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  vehicle: Vehicle
  customers?: Customer[]
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: (updated?: Vehicle) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  return (
    <CreateVehicleForm
      customers={customers ?? []}
      formId={formId}
      initialData={vehicle}
      hideSubmitButton={hideSubmitButton}
      onSuccess={onSuccess}
      onSubmittingChange={onSubmittingChange}
      onErrorMessageChange={onErrorMessageChange}
    />
  )
}
