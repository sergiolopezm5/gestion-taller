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
  deleteWorkOrderLaborRequest,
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
import { DEFAULT_LABOR_NAME } from '@/features/workOrderServices/lib/labor-defaults'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const FORM_ID = 'labor-editor-form'

/** Servicio principal sin nombre (D-312) y líneas sin servicio, tal como se ven en el selector. */
const DEFAULT_SERVICE_LABEL = 'Servicio principal'
const GENERAL_LABEL = 'General de la OT'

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
  const { confirm } = useAppAlert()
  // Con un solo servicio todo va al principal (T-0054): no hay nada que elegir.
  const showServicePicker = services.length >= 2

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
      name: labor ? labor.name : DEFAULT_LABOR_NAME,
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
  // Una M.O. sin tiempo no sirve: horas o minutos obligatorios (T-0054).
  const hasTime = Number(form.billedMinutes) > 0

  const assignableUsersQuery = useQuery({
    queryKey: queryKeys.usersAssignable,
    queryFn: getAssignableUsersRequest,
    enabled: open,
  })

  async function invalidateLaborQueries(serviceIds: Array<string | null | undefined>) {
    const ids = new Set(serviceIds.filter((id): id is string => Boolean(id)))
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
      ...[...ids].map((serviceId) =>
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServiceLabors(workOrderId, serviceId),
        }),
      ),
    ])
  }

  // Con un solo servicio no se envía: al crear va al principal y al editar se queda donde está.
  const nextServiceId = showServicePicker ? form.serviceId || null : undefined

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...(nextServiceId !== undefined ? { serviceId: nextServiceId } : {}),
        name: form.name.trim() || DEFAULT_LABOR_NAME,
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
      const serviceId = nextServiceId !== undefined ? nextServiceId : labor.serviceId
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) =>
        current.map((item) =>
          item.id === labor.id
            ? {
                ...item,
                serviceId,
                service: services.find((service) => service.id === serviceId) ?? null,
                name: form.name.trim() || DEFAULT_LABOR_NAME,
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
    onSuccess: async (saved) => {
      await invalidateLaborQueries([labor?.serviceId, form.serviceId || null, saved?.serviceId])
      onOpenChange(false)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteWorkOrderLaborRequest(workOrderId, labor!.id),
    onError: (error) => setErrorMessage(getErrorMessage(error)),
    onSuccess: async () => {
      await invalidateLaborQueries([labor?.serviceId])
      onOpenChange(false)
    },
  })

  async function handleDelete() {
    if (!labor) return
    const shouldDelete = await confirm({
      tone: 'danger',
      title: 'Eliminar M.O.',
      description: `¿Eliminar M.O. "${labor.name || DEFAULT_LABOR_NAME}"?`,
      confirmAction: { label: 'Eliminar', variant: 'destructive' },
    })
    if (!shouldDelete) return
    setErrorMessage('')
    deleteMutation.mutate()
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={labor ? `M.O. · ${labor.name || DEFAULT_LABOR_NAME}` : 'Nueva M.O.'}
      formId={FORM_ID}
      submitLabel={isEditing ? 'Guardar' : 'Crear M.O.'}
      isSubmitting={saveMutation.isPending || deleteMutation.isPending}
      submitDisabled={!hasTime}
      errorMessage={errorMessage}
      secondaryAction={labor ? { label: 'Eliminar', onClick: () => void handleDelete() } : undefined}
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!hasTime) return
          setErrorMessage('')
          saveMutation.mutate()
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="labor-name">Nombre</Label>
          <Input
            id="labor-name"
            value={form.name}
            placeholder={DEFAULT_LABOR_NAME}
            onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            onFocus={(event) => {
              // Alta nueva con el nombre por defecto: se selecciona para escribir encima.
              if (!labor && event.target.value === DEFAULT_LABOR_NAME) event.target.select()
            }}
          />
        </div>

        <div className="space-y-1">
          <DurationInput
            label="Tiempo *"
            value={form.billedMinutes}
            onChange={(minutes) =>
              setForm((prev) => ({
                ...prev,
                billedMinutes: minutes === null ? '' : String(minutes),
              }))
            }
          />
          {!hasTime ? <p className="text-xs text-warning">Indica horas o minutos</p> : null}
        </div>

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

        {showServicePicker ? (
          <EntityPicker<WorkOrderService>
            label="Servicio"
            placeholder={GENERAL_LABEL}
            value={form.serviceId || null}
            items={services}
            getItemId={(service) => service.id}
            getItemLabel={(service) => service.name.trim() || DEFAULT_SERVICE_LABEL}
            onSelect={(id) => setForm((prev) => ({ ...prev, serviceId: id ?? '' }))}
            clearOptionLabel={GENERAL_LABEL}
          />
        ) : null}

        <CollapsibleSection title="Más opciones" description="Descripción, estado, técnico y tags">
          <div className="space-y-4">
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

            <div className="space-y-1.5">
              <Label htmlFor="labor-tags">Tags (separadas por coma)</Label>
              <Input
                id="labor-tags"
                value={form.tagsText}
                onChange={(event) => setForm((prev) => ({ ...prev, tagsText: event.target.value }))}
              />
            </div>
          </div>
        </CollapsibleSection>
      </form>
    </FormModal>
  )
}
