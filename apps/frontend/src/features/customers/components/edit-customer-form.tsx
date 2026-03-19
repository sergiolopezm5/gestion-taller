import type { Customer } from '@/features/customers/model/types'
import { CreateCustomerForm } from './create-customer-form'

export function EditCustomerForm({
  customer,
  formId,
  hideSubmitButton,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  customer: Customer
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: (updated?: Customer) => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  return (
    <CreateCustomerForm
      formId={formId}
      initialData={customer}
      hideSubmitButton={hideSubmitButton}
      onSuccess={onSuccess}
      onSubmittingChange={onSubmittingChange}
      onErrorMessageChange={onErrorMessageChange}
    />
  )
}
