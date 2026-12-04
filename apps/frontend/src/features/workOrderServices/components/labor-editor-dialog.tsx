import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FormModal } from '@/shared/ui/form-modal'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { DurationInput } from '@/shared/ui/duration-input'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useDefaultLaborRate } from '@/features/settings/hooks/use-labor-defaults'
import { getAssignableUsersRequest } from '@/features/users/api/users-api'
import {
  createWorkOrderLaborRequest,
  updateWorkOrderLaborRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from '@/features/workOrderServices/model/types'
import { parseTagsInput } from '@/features/workOrders/lib/parse-tags-input'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

const FORM_ID = 'labor-editor-form'

const LABOR_STATUS_OPTIONS: Array<{ value: WorkOrderServiceLabor['status']; label: string }> = [
  { value: 'PENDING', label: 'Pendiente' },
  { value: 'IN_PROGRESS', label: 'En curso' },
  { value: 'DONE', label: 'Hecha' },
  { value: 'CANCELLED', label: 'Cancelada' },
]

export function LaborEditorDialog({
  open,
  onOpenChange,
  workOrderId,
  services,
  labor,
  presetServiceId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
  services: WorkOrderService[]
  labor: WorkOrderServiceLabor | null
  presetServiceId?: string | null
}) {
  const isEditing = Boolean(labor)

  const [form, setForm] = useState({
    serviceId: '',
    name: '',
    description: '',
    status: 'PENDING' as WorkOrderServiceLabor['status'],
    mechanicId: '',
    billedMinutes: '',
    rateSnapshot: null as string | null,
    discountPercent: '',
    tagsText: '',
  })
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    // The modal intentionally snapshots the selected labor whenever it opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm({
      serviceId: labor?.serviceId ?? presetServiceId ?? '',
      name: labor?.name ?? '',
      description: labor?.description ?? '',
      status: (labor?.status ?? 'PENDING') as WorkOrderServiceLabor['status'],
      mechanicId: labor?.mechanicId ?? '',
      billedMinutes: labor?.billedMinutes != null ? String(labor.billedMinutes) : '',
      rateSnapshot: labor ? (labor.rateSnapshot != null ? String(labor.rateSnapshot) : '') : null,
      discountPercent: labor?.discountPercent != null ? String(labor.discountPercent) : '',
      tagsText: (labor?.tags ?? []).join(', '),
    })
    setErrorMessage('')
  }, [labor, presetServiceId, open])

  const defaultLaborRate = useDefaultLaborRate(open && !labor)
  // Alta nueva: mientras no se escriba nada, la tarifa es la del taller.
  const rateValue = form.rateSnapshot ?? (isEditing ? '' : (defaultLaborRate ?? ''))

  const assignableUsersQuery = useQuery({
    queryKey: queryKeys.usersAssignable,
    queryFn: getAssignableUsersRequest,
    enabled: open,
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        serviceId: form.serviceId || null,
        name: form.name,
        description: form.description || undefined,
        status: form.status,
        mechanicId: form.mechanicId || null,
        billedMinutes: form.billedMinutes ? Number(form.billedMinutes) : null,
        rateSnapshot: rateValue || null,
        discountPercent: form.discountPercent || null,
        tags: parseTagsInput(form.tagsText),
      }
      if (labor) {
        return updateWorkOrderLaborRequest(workOrderId, labor.id, payload)
      }
      return createWorkOrderLaborRequest(workOrderId, payload)
    },
    onMutate: async () => {
      if (!labor) return undefined
      const key = queryKeys.workOrderLabors(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(key)
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) =>
        current.map((item) =>
          item.id === labor.id
            ? {
                ...item,
                serviceId: form.serviceId || null,
                service: services.find((service) => service.id === form.serviceId) ?? null,
                name: form.name,
                description: form.description || null,
                status: form.status,
                mechanicId: form.mechanicId || null,
                billedMinutes: form.billedMinutes ? Number(form.billedMinutes) : null,
                rateSnapshot: rateValue || null,
                discountPercent: form.discountPercent || null,
                tags: parseTagsInput(form.tagsText),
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
      const serviceIds = new Set(
        [labor?.serviceId, form.serviceId || null].filter((id): id is string => Boolean(id)),
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
        ...[...serviceIds].map((serviceId) =>
          queryClient.invalidateQueries({
            queryKey: queryKeys.workOrderServiceLabors(workOrderId, serviceId),
          }),
        ),
      ])
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={labor ? `M.O. · ${labor.name}` : 'Nueva M.O.'}
      formId={FORM_ID}
      submitLabel={isEditing ? 'Guardar' : 'Crear M.O.'}
      isSubmitting={saveMutation.isPending}
      errorMessage={errorMessage}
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
          <Label htmlFor="labor-name">Nombre *</Label>
          <Input
            id="labor-name"
            value={form.name}
            onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="labor-description">Descripción</Label>
          <Textarea
            id="labor-description"
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            rows={2}
            className="resize-none"
          />
        </div>

        <EntityPicker<WorkOrderService>
          label="Servicio"
          placeholder="Extra de OT"
          value={form.serviceId || null}
          items={services}
          getItemId={(service) => service.id}
          getItemLabel={(service) => service.name}
          onSelect={(id) => setForm((prev) => ({ ...prev, serviceId: id ?? '' }))}
          clearOptionLabel="Extra de OT"
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="labor-status">Estado</Label>
            <Select
              id="labor-status"
              value={form.status}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  status: event.target.value as WorkOrderServiceLabor['status'],
                }))
              }
            >
              {LABOR_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="labor-mechanic">Técnico</Label>
            <Select
              id="labor-mechanic"
              value={form.mechanicId}
              onChange={(event) => setForm((prev) => ({ ...prev, mechanicId: event.target.value }))}
            >
              <option value="">Sin asignar</option>
              {(assignableUsersQuery.data ?? []).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.displayName?.trim() || user.email}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <DurationInput
          value={form.billedMinutes}
          onChange={(minutes) =>
            setForm((prev) => ({
              ...prev,
              billedMinutes: minutes === null ? '' : String(minutes),
            }))
          }
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="labor-rate">Tarifa (€/h)</Label>
            <Input
              id="labor-rate"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={rateValue}
              onChange={(event) => setForm((prev) => ({ ...prev, rateSnapshot: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="labor-discount">Descuento %</Label>
            <Input
              id="labor-discount"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.01"
              value={form.discountPercent}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, discountPercent: event.target.value }))
              }
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="labor-tags">Tags (separadas por coma)</Label>
          <Input
            id="labor-tags"
            value={form.tagsText}
            onChange={(event) => setForm((prev) => ({ ...prev, tagsText: event.target.value }))}
          />
        </div>
      </form>
    </FormModal>
  )
}
