import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Form, TextFormField } from '@/components/ui/form'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import {
  saveServiceAsTemplateSchema,
  serviceTemplateBasePayload,
  type ServiceTemplateBaseValues,
} from '@/features/serviceTemplates/model/service-template-form-schema'
import { saveServiceAsTemplateRequest } from '@/features/workOrderServices/api/work-order-services-api'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

export function SaveServiceAsTemplateDialog({
  open,
  onOpenChange,
  workOrderId,
  service,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
  service: WorkOrderService | null
}) {
  const [serverError, setServerError] = useState<string>()
  const form = useForm<ServiceTemplateBaseValues>({
    resolver: zodResolver(saveServiceAsTemplateSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    // Cada vez que cambia el servicio, el formulario arranca con sus datos.
    values: { name: service?.name ?? '', description: service?.description ?? '' },
  })

  const saveMutation = useMutation({
    mutationFn: (values: ServiceTemplateBaseValues) =>
      saveServiceAsTemplateRequest(workOrderId, service!.id, serviceTemplateBasePayload(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.serviceTemplates('false') })
    },
  })

  function reset() {
    form.reset()
    setServerError(undefined)
  }

  async function save(values: ServiceTemplateBaseValues) {
    if (!service) return
    setServerError(undefined)
    try {
      await saveMutation.mutateAsync(values)
      reset()
      onOpenChange(false)
    } catch (error) {
      setServerError(applyServerErrors(form, error))
    }
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Guardar como predeterminado"
      description="Crea una plantilla a partir de este servicio de la orden."
      formId="save-service-as-template-form"
      submitLabel="Guardar plantilla"
      isSubmitting={saveMutation.isPending}
      isDirty={form.formState.isDirty}
      onCancel={reset}
      errorMessage={serverError}
    >
      <Form {...form}>
        <form
          id="save-service-as-template-form"
          noValidate
          className="space-y-4"
          onSubmit={formSubmitHandler(form, save)}
        >
          <TextFormField name="name" label="Nombre" max={L.name} required />
          <TextFormField name="description" label="Descripción" max={L.description} multiline rows={4} />
        </form>
      </Form>
    </FormModal>
  )
}
