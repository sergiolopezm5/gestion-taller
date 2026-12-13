import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { FormModal } from '@/shared/ui/form-modal'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { ServiceTimeEntriesSection } from '@/features/timeEntries/components/service-time-entries-section'
import {
  createWorkOrderServiceRequest,
  updateWorkOrderServiceRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import { WORK_ORDER_SERVICE_LIMITS as L } from '@/features/workOrderServices/model/limits'
import {
  serviceFormDefaults,
  serviceFormSchema,
  type ServiceFormValues,
} from '@/features/workOrderServices/model/service-form-schema'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { parseTagsInput } from '@/features/workOrders/lib/parse-tags-input'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { formSubmitHandler } from '@/shared/forms/submit'
import { applyServerErrors } from '@/shared/forms/server-errors'

const FORM_ID = 'service-editor-form'

const SERVICE_STATUS_OPTIONS: Array<{ value: WorkOrderService['status']; label: string }> = [
  { value: 'DRAFT', label: 'Borrador' },
  { value: 'IN_PROGRESS', label: 'En curso' },
  { value: 'DONE', label: 'Hecho' },
  { value: 'CANCELLED', label: 'Cancelado' },
]

export function ServiceEditorDialog({
  open,
  onOpenChange,
  workOrderId,
  service,
  servicesCount,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
  service: WorkOrderService | null
  servicesCount: number
}) {
  const isEditing = Boolean(service)
  const form = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: serviceFormDefaults(service, servicesCount),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [errorMessage, setErrorMessage] = useState<string>()

  useEffect(() => {
    // El diálogo toma una copia del servicio elegido cada vez que se abre.
    form.reset(serviceFormDefaults(service, servicesCount))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setErrorMessage(undefined)
  }, [form, service, servicesCount, open])

  const saveMutation = useMutation({
    mutationFn: async (values: ServiceFormValues) => {
      const payload = {
        name: values.name,
        description: values.description || undefined,
        note: values.note || undefined,
        status: values.status,
        tags: parseTagsInput(values.tagsText),
        position: Number(values.position || 0),
        estimatedMinutes: Number(values.estimatedMinutes || 0),
      }
      if (service) {
        return updateWorkOrderServiceRequest(workOrderId, service.id, payload)
      }
      return createWorkOrderServiceRequest(workOrderId, payload)
    },
    onMutate: async (values) => {
      if (!service) return undefined
      const key = queryKeys.workOrderServices(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderService[]>(key)
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) =>
        current.map((item) =>
          item.id === service.id
            ? {
                ...item,
                name: values.name,
                description: values.description || null,
                note: values.note || null,
                status: values.status,
                tags: parseTagsInput(values.tagsText),
                position: Number(values.position || 0),
                estimatedMinutes: Number(values.estimatedMinutes || 0),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
      setErrorMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(FORM_ID))
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
      ])
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
      setErrorMessage(undefined)
      await saveMutation.mutateAsync(values).catch(() => undefined)
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={service ? `Servicio · ${service.name}` : 'Nuevo servicio'}
      formId={FORM_ID}
      submitLabel={isEditing ? 'Guardar' : 'Crear servicio'}
      isSubmitting={saveMutation.isPending}
      errorMessage={errorMessage}
      isDirty={form.formState.isDirty}
      maxWidthClassName="sm:max-w-2xl"
    >
      <Form {...form}>
        <form
          id={FORM_ID}
          noValidate
          className="space-y-4"
          onSubmit={submit}
        >
          <TextFormField name="name" label="Nombre" required max={L.name} />

          <TextFormField
            name="description"
            label="Descripción"
            multiline
            rows={3}
            max={L.description}
            inputClassName="resize-none"
          />

          <div className="grid grid-cols-3 gap-3">
            <FormField
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Estado</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      {SERVICE_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="position"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Posición</FormLabel>
                  <FormControl>
                    <Input {...field} type="number" min={0} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="estimatedMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Min. estimados</FormLabel>
                  <FormControl>
                    <Input {...field} type="number" min={0} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <TextFormField
            name="note"
            label="Nota"
            multiline
            rows={2}
            max={L.note}
            inputClassName="resize-none"
          />

          <TextFormField name="tagsText" label="Tags (separadas por coma)" />
        </form>
      </Form>

      {service ? (
        <div className="mt-4 border-t pt-4">
          <ServiceTimeEntriesSection workOrderServiceId={service.id} />
        </div>
      ) : null}
    </FormModal>
  )
}
