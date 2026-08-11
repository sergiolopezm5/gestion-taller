import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { FormModal } from '@/shared/ui/form-modal'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ServiceTimeEntriesSection } from '@/features/timeEntries/components/service-time-entries-section'
import {
  createWorkOrderServiceRequest,
  updateWorkOrderServiceRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { parseTagsInput } from '@/features/workOrders/lib/parse-tags-input'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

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

  const [form, setForm] = useState({
    name: '',
    description: '',
    note: '',
    status: 'DRAFT' as WorkOrderService['status'],
    tagsText: '',
    position: '0',
    estimatedMinutes: '',
  })
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    // The modal intentionally snapshots the selected service whenever it opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm({
      name: service?.name ?? '',
      description: service?.description ?? '',
      note: service?.note ?? '',
      status: (service?.status ?? 'DRAFT') as WorkOrderService['status'],
      tagsText: (service?.tags ?? []).join(', '),
      position: String(service?.position ?? servicesCount),
      estimatedMinutes: String(service?.estimatedMinutes ?? 0),
    })
    setErrorMessage('')
  }, [service, servicesCount, open])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        description: form.description || undefined,
        note: form.note || undefined,
        status: form.status,
        tags: parseTagsInput(form.tagsText),
        position: Number(form.position || 0),
        estimatedMinutes: Number(form.estimatedMinutes || 0),
      }
      if (service) {
        return updateWorkOrderServiceRequest(workOrderId, service.id, payload)
      }
      return createWorkOrderServiceRequest(workOrderId, payload)
    },
    onMutate: async () => {
      if (!service) return undefined
      const key = queryKeys.workOrderServices(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderService[]>(key)
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) =>
        current.map((item) =>
          item.id === service.id
            ? {
                ...item,
                name: form.name,
                description: form.description || null,
                note: form.note || null,
                status: form.status,
                tags: parseTagsInput(form.tagsText),
                position: Number(form.position || 0),
                estimatedMinutes: Number(form.estimatedMinutes || 0),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
      setErrorMessage(getErrorMessage(error))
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

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={service ? `Servicio · ${service.name}` : 'Nuevo servicio'}
      formId={FORM_ID}
      submitLabel={isEditing ? 'Guardar' : 'Crear servicio'}
      isSubmitting={saveMutation.isPending}
      errorMessage={errorMessage}
      maxWidthClassName="sm:max-w-2xl"
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          setErrorMessage('')
          saveMutation.mutate()
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="service-name">Nombre *</Label>
          <Input
            id="service-name"
            value={form.name}
            onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="service-description">Descripción</Label>
          <Textarea
            id="service-description"
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            rows={3}
            className="resize-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="service-status">Estado</Label>
            <select
              id="service-status"
              className="h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              value={form.status}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  status: event.target.value as WorkOrderService['status'],
                }))
              }
            >
              {SERVICE_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="service-position">Posición</Label>
            <Input
              id="service-position"
              type="number"
              min={0}
              value={form.position}
              onChange={(event) => setForm((prev) => ({ ...prev, position: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="service-estimated">Min. estimados</Label>
            <Input
              id="service-estimated"
              type="number"
              min={0}
              value={form.estimatedMinutes}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, estimatedMinutes: event.target.value }))
              }
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="service-note">Nota</Label>
          <Textarea
            id="service-note"
            value={form.note}
            onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))}
            rows={2}
            className="resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="service-tags">Tags (separadas por coma)</Label>
          <Input
            id="service-tags"
            value={form.tagsText}
            onChange={(event) => setForm((prev) => ({ ...prev, tagsText: event.target.value }))}
          />
        </div>
      </form>

      {service ? (
        <div className="mt-4 border-t pt-4">
          <ServiceTimeEntriesSection workOrderServiceId={service.id} />
        </div>
      ) : null}
    </FormModal>
  )
}
