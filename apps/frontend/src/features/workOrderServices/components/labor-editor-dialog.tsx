import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { FormModal } from '@/shared/ui/form-modal'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { DurationInput } from '@/shared/ui/duration-input'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  Form,
  FormCharCount,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { useDefaultLaborRate } from '@/features/settings/hooks/use-labor-defaults'
import { getAssignableUsersRequest } from '@/features/users/api/users-api'
import {
  createWorkOrderLaborRequest,
  deleteWorkOrderLaborRequest,
  updateWorkOrderLaborRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import {
  laborFormDefaults,
  laborFormSchema,
  mapLaborServerPath,
  type LaborFormValues,
} from '@/features/workOrderServices/model/labor-form-schema'
import { WORK_ORDER_SERVICE_LIMITS as L } from '@/features/workOrderServices/model/limits'
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from '@/features/workOrderServices/model/types'
import { parseTagsInput } from '@/features/workOrders/lib/parse-tags-input'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { formSubmitHandler } from '@/shared/forms/submit'
import { applyServerErrors } from '@/shared/forms/server-errors'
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

  const form = useForm<LaborFormValues>({
    resolver: zodResolver(laborFormSchema),
    defaultValues: laborFormDefaults(labor, presetServiceId),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [errorMessage, setErrorMessage] = useState<string>()

  useEffect(() => {
    // El diálogo toma una copia de la M.O. elegida cada vez que se abre.
    form.reset(laborFormDefaults(labor, presetServiceId))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setErrorMessage(undefined)
  }, [form, labor, presetServiceId, open])

  const defaultLaborRate = useDefaultLaborRate(open && !labor)
  const [watchedRate, watchedBilledMinutes] = useWatch({ control: form.control, name: ['rateSnapshot', 'billedMinutes'] })
  // Alta nueva: mientras no se escriba nada, la tarifa es la del taller.
  const rateFor = (rateSnapshot: string | null) => rateSnapshot ?? (isEditing ? '' : (defaultLaborRate ?? ''))
  const rateValue = rateFor(watchedRate)
  // Una M.O. sin tiempo no sirve: horas o minutos obligatorios (T-0054).
  const hasTime = Number(watchedBilledMinutes) > 0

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
  const nextServiceIdFor = (values: LaborFormValues) => (showServicePicker ? values.serviceId || null : undefined)

  const saveMutation = useMutation({
    mutationFn: async (values: LaborFormValues) => {
      const nextServiceId = nextServiceIdFor(values)
      const payload = {
        ...(nextServiceId !== undefined ? { serviceId: nextServiceId } : {}),
        name: values.name.trim() || DEFAULT_LABOR_NAME,
        description: values.description || undefined,
        status: values.status,
        mechanicId: values.mechanicId || null,
        billedMinutes: values.billedMinutes ? Number(values.billedMinutes) : null,
        rateSnapshot: rateFor(values.rateSnapshot) || null,
        discountPercent: values.discountPercent || null,
        tags: parseTagsInput(values.tagsText),
      }
      if (labor) {
        return updateWorkOrderLaborRequest(workOrderId, labor.id, payload)
      }
      return createWorkOrderLaborRequest(workOrderId, payload)
    },
    onMutate: async (values) => {
      if (!labor) return undefined
      const key = queryKeys.workOrderLabors(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(key)
      const nextServiceId = nextServiceIdFor(values)
      const serviceId = nextServiceId !== undefined ? nextServiceId : labor.serviceId
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) =>
        current.map((item) =>
          item.id === labor.id
            ? {
                ...item,
                serviceId,
                service: services.find((service) => service.id === serviceId) ?? null,
                name: values.name.trim() || DEFAULT_LABOR_NAME,
                description: values.description || null,
                status: values.status,
                mechanicId: values.mechanicId || null,
                billedMinutes: values.billedMinutes ? Number(values.billedMinutes) : null,
                rateSnapshot: rateFor(values.rateSnapshot) || null,
                discountPercent: values.discountPercent || null,
                tags: parseTagsInput(values.tagsText),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
      setErrorMessage(applyServerErrors(form, error, mapLaborServerPath))
      void focusFirstError(document.getElementById(FORM_ID))
    },
    onSuccess: async (saved, values) => {
      await invalidateLaborQueries([labor?.serviceId, values.serviceId || null, saved?.serviceId])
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
    setErrorMessage(undefined)
    deleteMutation.mutate()
  }

  const submit = formSubmitHandler(form, async (values) => {
      setErrorMessage(undefined)
      await saveMutation.mutateAsync(values).catch(() => undefined)
  })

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
      isDirty={form.formState.isDirty}
      secondaryAction={labor ? { label: 'Eliminar', onClick: () => void handleDelete() } : undefined}
    >
      <Form {...form}>
        <form
          id={FORM_ID}
          noValidate
          className="space-y-4"
          onSubmit={submit}
        >
          <FormField
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nombre</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={L.laborName}
                    placeholder={DEFAULT_LABOR_NAME}
                    onFocus={(event) => {
                      // Alta nueva con el nombre por defecto: se selecciona para escribir encima.
                      if (!labor && event.target.value === DEFAULT_LABOR_NAME) event.target.select()
                    }}
                  />
                </FormControl>
                <div className="flex items-start gap-2 empty:hidden">
                  <FormMessage className="min-w-0 flex-1" />
                  <FormCharCount max={L.laborName} className="ml-auto" />
                </div>
              </FormItem>
            )}
          />

          <FormField
            name="billedMinutes"
            render={({ field, fieldState }) => (
              <FormItem>
                <DurationInput
                  label="Tiempo *"
                  value={field.value}
                  invalid={Boolean(fieldState.error) && hasTime}
                  onChange={(minutes) => field.onChange(minutes === null ? '' : String(minutes))}
                />
                {!hasTime ? <p className="text-xs text-warning">Indica horas o minutos</p> : null}
                {hasTime ? <FormMessage /> : null}
              </FormItem>
            )}
          />

          <div className="grid grid-cols-2 gap-3">
            <FormField
              name="rateSnapshot"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tarifa (€/h)</FormLabel>
                  <FormControl>
                    <Input
                      name={field.name}
                      ref={field.ref}
                      onBlur={field.onBlur}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={rateValue}
                      onChange={(event) => field.onChange(event.target.value)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="discountPercent"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descuento %</FormLabel>
                  <FormControl>
                    <Input {...field} type="number" inputMode="decimal" min={0} max={100} step="0.01" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {showServicePicker ? (
            <FormField
              name="serviceId"
              render={({ field, fieldState }) => (
                <FormItem>
                  <EntityPicker<WorkOrderService>
                    label="Servicio"
                    placeholder={GENERAL_LABEL}
                    value={field.value || null}
                    items={services}
                    getItemId={(service) => service.id}
                    getItemLabel={(service) => service.name.trim() || DEFAULT_SERVICE_LABEL}
                    onSelect={(id) => field.onChange(id ?? '')}
                    clearOptionLabel={GENERAL_LABEL}
                    invalid={Boolean(fieldState.error)}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : null}

          <CollapsibleSection title="Más opciones" description="Descripción, estado, técnico y tags">
            <div className="space-y-4">
              <TextFormField
                name="description"
                label="Descripción"
                multiline
                rows={2}
                max={L.laborDescription}
                inputClassName="resize-none"
              />

              <div className="grid grid-cols-2 gap-3">
                <FormField
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Estado</FormLabel>
                      <FormControl>
                        <Select {...field}>
                          {LABOR_STATUS_OPTIONS.map((option) => (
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
                  name="mechanicId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Técnico</FormLabel>
                      <FormControl>
                        <Select {...field}>
                          <option value="">Sin asignar</option>
                          {(assignableUsersQuery.data ?? []).map((user) => (
                            <option key={user.id} value={user.id}>
                              {user.displayName?.trim() || user.email}
                            </option>
                          ))}
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <TextFormField name="tagsText" label="Tags (separadas por coma)" />
            </div>
          </CollapsibleSection>
        </form>
      </Form>
    </FormModal>
  )
}
