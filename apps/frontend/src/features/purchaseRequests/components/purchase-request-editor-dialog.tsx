import type { ReactNode } from 'react'
import { Package } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createPurchaseRequestRequest,
  updatePurchaseRequestRequest,
} from '@/features/purchaseRequests/api/purchase-requests-api'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { getWorkOrdersRequest } from '@/features/workOrders/api/work-orders-api'
import { MaterialLookupInput } from '@/features/workOrderServices/components/material-lookup-input'
import { ReorderableEditableTable } from '@/features/workOrderServices/components/reorderable-editable-table'
import { queryKeys } from '@/shared/api/query-keys'
import { formatVehicleDisplay } from '@/shared/lib/procurement-display'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { FormModal } from '@/shared/ui/form-modal'

type FormState = {
  workOrderId: string
  vehicleId: string
  notes: string
  status: PurchaseRequest['status']
  lines: Array<{
    id?: string
    description: string
    estimatedReference: string
    materialId: string
    quantity: string
    notes: string
  }>
}

function createEmptyForm(): FormState {
  return {
    workOrderId: '',
    vehicleId: '',
    notes: '',
    status: 'DRAFT',
    lines: [
      {
        description: '',
        estimatedReference: '',
        materialId: '',
        quantity: '1',
        notes: '',
      },
    ],
  }
}

function toFormState(request: PurchaseRequest): FormState {
  return {
    workOrderId: request.workOrderId ?? '',
    vehicleId: request.vehicleId ?? '',
    notes: request.notes ?? '',
    status: request.status,
    lines:
      request.lines.length > 0
        ? request.lines.map((line) => ({
            id: line.id,
            description: line.description,
            estimatedReference: line.estimatedReference ?? '',
            materialId: line.materialId ?? '',
            quantity: String(line.quantity),
            notes: line.notes ?? '',
          }))
        : createEmptyForm().lines,
  }
}

export function PurchaseRequestEditorDialog({
  open,
  canWrite,
  request,
  initialWorkOrderId,
  initialVehicleId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  request: PurchaseRequest | null
  initialWorkOrderId?: string | null
  initialVehicleId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(createEmptyForm())
  const workOrdersQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequest(),
    enabled: open,
  })
  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
    enabled: open,
  })

  const workOrders = workOrdersQuery.data ?? []
  const vehicles = vehiclesQuery.data ?? []
  const selectedWorkOrder = useMemo(
    () => workOrders.find((item) => item.id === form.workOrderId) ?? null,
    [workOrders, form.workOrderId],
  )
  const visibleVehicles = useMemo(() => {
    if (!selectedWorkOrder?.customerId) return vehicles
    const filtered = vehicles.filter((vehicle) => vehicle.customerId === selectedWorkOrder.customerId)
    return filtered.length > 0 ? filtered : vehicles
  }, [vehicles, selectedWorkOrder?.customerId])

  useEffect(() => {
    if (!open) return
    if (request) {
      setForm(toFormState(request))
      return
    }
    const next = createEmptyForm()
    if (initialWorkOrderId) next.workOrderId = initialWorkOrderId
    if (initialVehicleId) next.vehicleId = initialVehicleId
    setForm(next)
  }, [open, request, initialVehicleId, initialWorkOrderId])

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        workOrderId: form.workOrderId || undefined,
        vehicleId: form.vehicleId || undefined,
        notes: form.notes || undefined,
        status: form.status,
        lines: form.lines.map((line) => ({
          ...(line.id ? { id: line.id } : {}),
          description: line.description,
          estimatedReference: line.estimatedReference || undefined,
          materialId: line.materialId || undefined,
          quantity: line.quantity,
          notes: line.notes || undefined,
        })),
      }
      if (request) {
        return updatePurchaseRequestRequest(request.id, payload)
      }
      return createPurchaseRequestRequest(payload)
    },
    onSuccess: async (savedRequest) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseRequests })
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders })
      const workOrderIds = Array.from(
        new Set(
          [
            savedRequest.workOrderId ?? undefined,
            request?.workOrderId ?? undefined,
            form.workOrderId || undefined,
            initialWorkOrderId ?? undefined,
          ].filter((value): value is string => Boolean(value)),
        ),
      )
      await Promise.all(
        workOrderIds.map((workOrderId) =>
          queryClient.invalidateQueries({
            queryKey: queryKeys.workOrderProcurementSummary(workOrderId),
          }),
        ),
      )
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={request ? 'Editar solicitud de compra' : 'Nueva solicitud de compra'}
      description="Crea solicitudes de material para convertirlas luego en pedidos."
      formId="purchase-request-form"
      submitLabel={request ? 'Guardar cambios' : 'Crear solicitud'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || form.lines.length === 0 || form.lines.some((line) => !line.description.trim())}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-5xl"
    >
      <form
        id="purchase-request-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Estado">
            <Select
              value={form.status}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, status: event.target.value as PurchaseRequest['status'] }))
              }
            >
              <option value="DRAFT">DRAFT</option>
              <option value="REQUESTED">REQUESTED</option>
              <option value="PARTIALLY_ORDERED">PARTIALLY_ORDERED</option>
              <option value="ORDERED">ORDERED</option>
              <option value="PARTIALLY_RECEIVED">PARTIALLY_RECEIVED</option>
              <option value="RECEIVED">RECEIVED</option>
              <option value="CANCELLED">CANCELLED</option>
            </Select>
          </Field>
          <Field label="Orden de trabajo">
            <EntityPicker
              placeholder="Seleccionar OT"
              value={form.workOrderId || null}
              items={workOrders}
              getItemId={(item) => item.id}
              getItemLabel={(item) => {
                const vehicle = item.vehicle?.plate ? ` · ${item.vehicle.plate}` : ''
                return `${item.internalNumber}${vehicle}`
              }}
              getItemSearchText={(item) =>
                [
                  item.internalNumber,
                  item.vehicle?.plate ?? '',
                  item.vehicle?.brand ?? '',
                  item.vehicle?.model ?? '',
                  item.customer?.name ?? '',
                ].join(' ')
              }
              renderItem={(item) => (
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.internalNumber}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.customer?.name ?? 'Sin cliente'} · {item.vehicle?.plate ?? 'Sin vehículo'}
                  </p>
                </div>
              )}
              clearOptionLabel="Sin OT"
              onSelect={(nextWorkOrderId) =>
                setForm((prev) => {
                  const nextWorkOrder = workOrders.find((item) => item.id === nextWorkOrderId)
                  return {
                    ...prev,
                    workOrderId: nextWorkOrderId ?? '',
                    vehicleId: nextWorkOrder?.vehicleId ?? prev.vehicleId,
                  }
                })
              }
            />
          </Field>
          <Field label="Vehículo">
            <EntityPicker
              placeholder="Seleccionar vehículo"
              value={form.vehicleId || null}
              items={visibleVehicles}
              getItemId={(item) => item.id}
              getItemLabel={(item) => formatVehicleDisplay(item)}
              getItemSearchText={(item) =>
                [item.plate, item.brand ?? '', item.model ?? '', item.vin ?? ''].join(' ')
              }
              renderItem={(item) => (
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.plate}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatVehicleDisplay({ plate: '', brand: item.brand, model: item.model, vin: item.vin })}
                  </p>
                </div>
              )}
              clearOptionLabel="Sin vehículo"
              onSelect={(nextVehicleId) => setForm((prev) => ({ ...prev, vehicleId: nextVehicleId ?? '' }))}
            />
          </Field>
          <Field label="Notas" className="md:col-span-4">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </Field>
        </div>

        <div className="space-y-2">
          <ReorderableEditableTable
            icon={<Package className="h-4 w-4" />}
            columns={[
              { key: 'ref', header: 'Referencia', width: '20%', minWidthPx: 160 },
              {
                key: 'name',
                header: 'Material',
                width: '34%',
                minWidthPx: 240,
                multiline: true,
                cellClassName: 'min-w-0',
              },
              { key: 'qty', header: 'Cantidad', width: '12%', minWidthPx: 88 },
              {
                key: 'notes',
                header: 'Notas',
                width: '34%',
                minWidthPx: 240,
                multiline: true,
                cellClassName: 'min-w-0',
              },
            ]}
            rows={form.lines.map((line, index) => ({
              id: line.id ?? `line-${index}`,
              onDelete: () =>
                setForm((prev) => ({
                  ...prev,
                  lines:
                    prev.lines.length === 1
                      ? prev.lines
                      : prev.lines.filter((_, currentIndex) => currentIndex !== index),
                })),
              cells: [
                <MaterialLookupInput
                  key={`ref-${line.id ?? index}`}
                  value={line.estimatedReference}
                  searchBy="sku"
                  dropdownWidth={360}
                  onInputChange={(value) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index
                          ? { ...current, estimatedReference: value }
                          : current,
                      ),
                    }))
                  }
                  onFreeTextChange={(value) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index
                          ? { ...current, estimatedReference: value }
                          : current,
                      ),
                    }))
                  }
                  onPick={(item) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index
                          ? {
                              ...current,
                              materialId: item.materialId,
                              estimatedReference: item.sku,
                              description: current.description || item.name,
                            }
                          : current,
                      ),
                    }))
                  }
                />,
                <MaterialLookupInput
                  key={`name-${line.id ?? index}`}
                  value={line.description}
                  searchBy="name"
                  multiline
                  dropdownWidth={420}
                  onInputChange={(value) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index ? { ...current, description: value } : current,
                      ),
                    }))
                  }
                  onFreeTextChange={(value) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index ? { ...current, description: value } : current,
                      ),
                    }))
                  }
                  onPick={(item) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index
                          ? {
                              ...current,
                              materialId: item.materialId,
                              estimatedReference: item.sku,
                              description: item.name,
                            }
                          : current,
                      ),
                    }))
                  }
                />,
                <Input
                  key={`qty-${line.id ?? index}`}
                  value={line.quantity}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index
                          ? { ...current, quantity: event.target.value }
                          : current,
                      ),
                    }))
                  }
                />,
                <Input
                  key={`notes-${line.id ?? index}`}
                  value={line.notes}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      lines: prev.lines.map((current, currentIndex) =>
                        currentIndex === index ? { ...current, notes: event.target.value } : current,
                      ),
                    }))
                  }
                />,
              ],
            }))}
            onReorder={(orderedIds) =>
              setForm((prev) => ({
                ...prev,
                lines: orderedIds
                  .map((id) => {
                    const index = prev.lines.findIndex(
                      (line, lineIndex) => (line.id ?? `line-${lineIndex}`) === id,
                    )
                    return index >= 0 ? prev.lines[index] : null
                  })
                  .filter((line): line is FormState['lines'][number] => Boolean(line)),
              }))
            }
            addLabel="Añadir Material"
            onAdd={() =>
              setForm((prev) => ({
                ...prev,
                lines: [
                  ...prev.lines,
                  {
                    description: '',
                    estimatedReference: '',
                    materialId: '',
                    quantity: '1',
                    notes: '',
                  },
                ],
              }))
            }
          />
        </div>
      </form>
    </FormModal>
  )
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
