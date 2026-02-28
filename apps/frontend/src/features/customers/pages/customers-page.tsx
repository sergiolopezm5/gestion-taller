import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import { CustomerList } from '@/features/customers/components/customer-list'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function CustomersPage() {
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string>()

  const customersQuery = useQuery({
    queryKey: queryKeys.customers,
    queryFn: getCustomersRequest,
  })

  return (
    <PageContainer className="space-y-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Clientes</h1>
        <Button onClick={() => setIsCreateOpen(true)}>Nuevo cliente</Button>
      </header>

      <FormModal
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open)
          if (!open) {
            setFormError(undefined)
            setIsSubmitting(false)
          }
        }}
        title="Nuevo cliente"
        description="Completa los datos básicos para registrar un cliente."
        formId="create-customer-modal-form"
        submitLabel="Guardar cliente"
        isSubmitting={isSubmitting}
        errorMessage={formError}
      >
        <CreateCustomerForm
          formId="create-customer-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsCreateOpen(false)
            setFormError(undefined)
          }}
          onSubmittingChange={setIsSubmitting}
          onErrorMessageChange={setFormError}
        />
      </FormModal>

      {customersQuery.isLoading ? <LoadingState label="Cargando clientes..." /> : null}
      {customersQuery.error ? <ErrorState message={customersQuery.error.message} /> : null}
      {customersQuery.data ? <CustomerList customers={customersQuery.data} /> : null}
    </PageContainer>
  )
}
