import { useEffect, useMemo, useState } from 'react'
import type { FocusEventHandler, ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Car, CheckCircle2, ClipboardPen, User, UserPen } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import type { Customer } from '@/features/customers/model/types'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import type { Vehicle } from '@/features/vehicles/model/types'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { WorkOrderQuickCreateEntityDialog } from '@/features/workOrders/components/work-order-quick-create-entity-dialog'
import { useOptimisticWorkOrderPatch } from '@/features/workOrders/hooks/use-optimistic-work-order-patches'
import type { UpdateWorkOrderDto, WorkOrderDetail } from '@/features/workOrders/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { cn } from '@/lib/utils'

type Props = {
  order: WorkOrderDetail
  variant?: 'card' | 'inline'
}

type EditableCard = 'customer' | 'vehicle' | 'notes' | 'meta'

function formatFuelLabel(value?: number | null) {
  return value != null ? `${value}%` : 'N/A'
}

function formatSignedAt(value?: string | null) {
  if (!value) return null
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

function formatNotesPreview(value?: string | null) {
  const trimmed = value?.trim()
  if (!trimmed) return 'Sin notas'
  const singleLine = trimmed.replace(/\s+/g, ' ')
  return singleLine.length > 72 ? `${singleLine.slice(0, 69)}...` : singleLine
}

function normalizeText(value: string) {
  return value.trim()
}

function parseOptionalInteger(raw: string) {
  const value = raw.trim()
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed)) return null
  return parsed
}

function CardContainer({
  variant,
  icon,
  iconAccent,
  title,
  lines,
  expanded,
  interactive = true,
  onActivate,
  onMouseEnter,
  onMouseLeave,
  onBlurCapture,
  onFocusCapture,
  children,
  multilineLines = false,
}: {
  variant: 'card' | 'inline'
  icon: ReactNode
  iconAccent?: string
  title: string
  lines: string[]
  expanded: boolean
  interactive?: boolean
  onActivate?: () => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  onBlurCapture?: FocusEventHandler<HTMLDivElement>
  onFocusCapture?: FocusEventHandler<HTMLDivElement>
  children?: ReactNode
  multilineLines?: boolean
}) {
  const isInline = variant === 'inline'
  const wrapperClassName = cn(
    isInline
      ? 'flex w-full min-w-0 max-w-full items-start gap-3 overflow-hidden rounded-lg border bg-white px-3 text-left transition'
      : 'flex w-full items-start gap-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition',
    expanded
      ? (isInline ? 'min-h-[96px] py-2' : 'min-h-[148px]')
      : (isInline ? 'min-h-[52px] py-2' : 'min-h-[120px]'),
    interactive && 'hover:border-primary/40 hover:bg-blue-50/10',
    expanded && interactive && 'border-primary/40 bg-blue-50/10',
  )
  const iconClassName = cn(
    isInline
      ? 'grid h-8 w-8 shrink-0 place-items-center rounded-md'
      : 'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
    iconAccent ?? 'bg-blue-50 text-primary',
  )

  const summaryContent = (
    <>
      <span className={iconClassName}>{icon}</span>
      <div className="min-w-0 max-w-full flex-1 space-y-1 overflow-hidden">
        <p className={cn(isInline ? 'truncate text-sm font-medium text-foreground' : 'truncate font-semibold text-foreground')}>
          {title}
        </p>
        {lines.map((line, index) => (
          <p
            key={`${title}-${index}`}
            className={cn(
              'text-xs text-muted-foreground',
              multilineLines
                ? 'whitespace-normal break-words [overflow-wrap:anywhere] md:truncate'
                : 'truncate',
            )}
          >
            {line}
          </p>
        ))}
      </div>
    </>
  )

  if (!expanded) {
    if (!interactive) {
      return <div className={wrapperClassName}>{summaryContent}</div>
    }

    return (
      <button
        type="button"
        onClick={onActivate}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        className={wrapperClassName}
      >
        {summaryContent}
      </button>
    )
  }

  return (
    <div
      className={wrapperClassName}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onBlurCapture={onBlurCapture}
      onFocusCapture={onFocusCapture}
    >
      <span className={iconClassName}>{icon}</span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className={cn(isInline ? 'text-sm font-medium text-foreground' : 'font-semibold text-foreground')}>{title}</p>
        {children}
      </div>
    </div>
  )
}

export function WorkOrderSummaryCards({ order, variant = 'card' }: Props) {
  const queryClient = useQueryClient()
  const patchWorkOrder = useOptimisticWorkOrderPatch(order.id)
  const [activeCard, setActiveCard] = useState<EditableCard | null>(null)
  const [hoveredCard, setHoveredCard] = useState<EditableCard | null>(null)
  const [notesDraft, setNotesDraft] = useState(order.notes ?? '')
  const [kmDraft, setKmDraft] = useState(order.km != null ? String(order.km) : '')
  const [fuelDraft, setFuelDraft] = useState<number | null>(order.fuelLevel ?? null)
  const [quickCreate, setQuickCreate] = useState<
    | { mode: 'customer'; initialValue: string }
    | { mode: 'vehicle'; initialValue: string }
    | null
  >(null)

  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  })

  const customers = customersQuery.data ?? []
  const vehicles = vehiclesQuery.data ?? []
  const customerLocked = Boolean(order.customerId)
  const vehicleLocked = Boolean(order.vehicleId)

  const visibleVehicles = useMemo(
    () => (order.customerId ? vehicles.filter((vehicle) => vehicle.customerId === order.customerId) : vehicles),
    [order.customerId, vehicles],
  )

  useEffect(() => {
    if (activeCard !== 'notes') {
      setNotesDraft(order.notes ?? '')
    }
  }, [activeCard, order.notes])

  useEffect(() => {
    if (activeCard !== 'meta') {
      setKmDraft(order.km != null ? String(order.km) : '')
      setFuelDraft(order.fuelLevel ?? null)
    }
  }, [activeCard, order.fuelLevel, order.km])

  const isCustomerExpanded = !customerLocked && (activeCard === 'customer' || hoveredCard === 'customer')
  const isVehicleExpanded = !vehicleLocked && (activeCard === 'vehicle' || hoveredCard === 'vehicle')
  const isNotesExpanded = activeCard === 'notes' || hoveredCard === 'notes'
  const isMetaExpanded = activeCard === 'meta' || hoveredCard === 'meta'
  const consent = order.consent ?? null

  async function savePatch(payload: UpdateWorkOrderDto) {
    if (Object.keys(payload).length === 0) return true
    try {
      await patchWorkOrder.mutateAsync(payload)
      return true
    } catch {
      return false
    }
  }

  async function handleCustomerSelect(nextCustomerId: string | null) {
    const nextVehiclePayload: Pick<UpdateWorkOrderDto, 'vehicleId'> = {}
    const currentVehicle = vehicles.find((vehicle) => vehicle.id === order.vehicleId)

    if (order.vehicleId && (!nextCustomerId || currentVehicle?.customerId !== nextCustomerId)) {
      nextVehiclePayload.vehicleId = null
    }

    const shouldUpdateCustomer = nextCustomerId !== order.customerId
    if (!shouldUpdateCustomer && !('vehicleId' in nextVehiclePayload)) {
      setActiveCard(null)
      return
    }

    const saved = await savePatch({
      ...(shouldUpdateCustomer ? { customerId: nextCustomerId } : {}),
      ...nextVehiclePayload,
    })
    if (saved) setActiveCard(null)
  }

  async function handleVehicleSelect(nextVehicleId: string | null) {
    if (!nextVehicleId) return
    const vehicle = vehicles.find((item) => item.id === nextVehicleId)
    if (!vehicle) return

    const payload: UpdateWorkOrderDto = {}
    if (nextVehicleId !== order.vehicleId) {
      payload.vehicleId = nextVehicleId
    }
    if (vehicle.customerId !== order.customerId) {
      payload.customerId = vehicle.customerId
    }

    const saved = await savePatch(payload)
    if (saved) setActiveCard(null)
  }

  async function handleNotesSave() {
    const nextNotes = normalizeText(notesDraft)
    const currentNotes = normalizeText(order.notes ?? '')
    if (nextNotes !== currentNotes) {
      const saved = await savePatch({ notes: nextNotes || null })
      if (!saved) return
    }
    setActiveCard(null)
  }

  async function handleMetaSave() {
    const nextKm = parseOptionalInteger(kmDraft)

    if (kmDraft.trim() && nextKm == null) {
      return
    }

    const payload: UpdateWorkOrderDto = {}
    if (nextKm !== order.km) {
      payload.km = nextKm
    }
    if (fuelDraft !== order.fuelLevel) {
      payload.fuelLevel = fuelDraft
    }

    const saved = await savePatch(payload)
    if (saved) setActiveCard(null)
  }

  function appendCustomerToCache(customer: Customer) {
    queryClient.setQueryData<Customer[]>(queryKeys.customers(), (current = []) => {
      if (current.some((item) => item.id === customer.id)) return current
      return [customer, ...current]
    })
  }

  function appendVehicleToCache(vehicle: Vehicle) {
    queryClient.setQueryData<Vehicle[]>(queryKeys.vehicles(), (current = []) => {
      if (current.some((item) => item.id === vehicle.id)) return current
      return [vehicle, ...current]
    })
  }

  return (
    <>
      <div className={cn(variant === 'inline' ? 'grid gap-2 md:grid-cols-2' : 'grid gap-3 lg:grid-cols-2')}>
        <CardContainer
          variant={variant}
          icon={<User className="h-5 w-5" />}
          iconAccent="bg-blue-50 text-blue-600"
          title={order.customer?.name ?? 'Cliente sin asignar'}
          lines={[order.customer?.phone || 'Sin teléfono', order.customer?.email || 'Sin email']}
          interactive={!customerLocked}
          expanded={isCustomerExpanded}
          onActivate={!customerLocked ? () => setActiveCard('customer') : undefined}
          onMouseEnter={!customerLocked ? () => setHoveredCard('customer') : undefined}
          onMouseLeave={() => {
            if (activeCard !== 'customer') setHoveredCard((current) => (current === 'customer' ? null : current))
          }}
          onFocusCapture={!customerLocked ? () => setActiveCard('customer') : undefined}
        >
          {!customerLocked ? (
            <div
              onMouseDownCapture={() => setActiveCard('customer')}
              onFocusCapture={() => setActiveCard('customer')}
            >
              <EntityPicker<Customer>
                placeholder="Seleccionar cliente"
                value={order.customerId}
                items={customers}
                getItemId={(customer) => customer.id}
                getItemLabel={(customer) => customer.name}
                getItemSearchText={(customer) =>
                  [customer.name, customer.phone ?? '', customer.email ?? ''].join(' ')
                }
                renderItem={(customer) => (
                  <div className="min-w-0">
                    <div className="truncate font-medium">{customer.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {customer.phone || customer.email || 'Sin teléfono/email'}
                    </div>
                  </div>
                )}
                onSelect={handleCustomerSelect}
                searchPlaceholder="Buscar cliente..."
                emptyLabel="No hay clientes"
                disabled={patchWorkOrder.isPending || customersQuery.isLoading}
                createLabel={(search) => (search ? `Nuevo cliente "${search}"` : 'Nuevo cliente')}
                onCreateNew={(search) => setQuickCreate({ mode: 'customer', initialValue: search ?? '' })}
                autoFocusSearch
                inlineCreate
                onOpenChange={(open) => {
                  if (open) {
                    setActiveCard('customer')
                    return
                  }
                  setActiveCard((current) => (current === 'customer' ? null : current))
                }}
              />
            </div>
          ) : null}
        </CardContainer>

        <CardContainer
          variant={variant}
          icon={<Car className="h-5 w-5" />}
          iconAccent="bg-blue-50 text-blue-600"
          title={order.vehicle?.plate ?? 'Vehículo sin asignar'}
          lines={[
            [order.vehicle?.brand, order.vehicle?.model].filter(Boolean).join(' ') || 'Sin marca/modelo',
            order.vehicle?.vin ? `VIN: ${order.vehicle.vin}` : 'VIN no disponible',
          ]}
          interactive={!vehicleLocked}
          expanded={isVehicleExpanded}
          onActivate={!vehicleLocked ? () => setActiveCard('vehicle') : undefined}
          onMouseEnter={!vehicleLocked ? () => setHoveredCard('vehicle') : undefined}
          onMouseLeave={() => {
            if (activeCard !== 'vehicle') setHoveredCard((current) => (current === 'vehicle' ? null : current))
          }}
          onFocusCapture={!vehicleLocked ? () => setActiveCard('vehicle') : undefined}
        >
          {!vehicleLocked ? (
            <div
              onMouseDownCapture={() => setActiveCard('vehicle')}
              onFocusCapture={() => setActiveCard('vehicle')}
            >
              <EntityPicker<Vehicle>
                placeholder="Seleccionar vehículo"
                value={order.vehicleId}
                items={visibleVehicles}
                getItemId={(vehicle) => vehicle.id}
                getItemLabel={(vehicle) => vehicle.plate}
                getItemSearchText={(vehicle) =>
                  [vehicle.plate, vehicle.brand ?? '', vehicle.model ?? '', vehicle.vin ?? ''].join(' ')
                }
                renderItem={(vehicle) => (
                  <div className="min-w-0">
                    <div className="truncate font-medium">{vehicle.plate}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Sin marca/modelo'}
                    </div>
                  </div>
                )}
                onSelect={handleVehicleSelect}
                searchPlaceholder="Buscar vehículo..."
                emptyLabel={order.customerId ? 'No hay vehículos para este cliente' : 'No hay vehículos'}
                disabled={patchWorkOrder.isPending || vehiclesQuery.isLoading}
                createDisabled={!order.customerId}
                createLabel={(search) => (search ? `Nuevo vehículo "${search}"` : 'Nuevo vehículo')}
                onCreateNew={(search) => {
                  if (!order.customerId) return
                  setQuickCreate({ mode: 'vehicle', initialValue: search ?? '' })
                }}
                onOpenChange={(open) => {
                  if (open) {
                    setActiveCard('vehicle')
                    return
                  }
                  setActiveCard((current) => (current === 'vehicle' ? null : current))
                }}
                autoFocusSearch
                inlineCreate
              />
              {!order.customerId ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Selecciona primero un cliente para crear un vehículo nuevo.
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContainer>

        <CardContainer
          variant={variant}
          icon={<UserPen className="h-5 w-5" />}
          iconAccent="bg-blue-50 text-blue-600"
          title="Notas Cliente"
          lines={[formatNotesPreview(order.notes)]}
          multilineLines
          expanded={isNotesExpanded}
          onActivate={() => setActiveCard('notes')}
          onMouseEnter={() => setHoveredCard('notes')}
          onMouseLeave={() => {
            if (activeCard !== 'notes') setHoveredCard((current) => (current === 'notes' ? null : current))
          }}
          onFocusCapture={() => setActiveCard('notes')}
          onBlurCapture={(event) => {
            const nextTarget = event.relatedTarget
            if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return
            void handleNotesSave()
          }}
        >
          <textarea
            value={notesDraft}
            onChange={(event) => setNotesDraft(event.target.value)}
            onFocus={() => setActiveCard('notes')}
            placeholder="Añadir notas de recepción..."
            className="min-h-[88px] w-full resize-none rounded-md border bg-white px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
        </CardContainer>

        <CardContainer
          variant={variant}
          icon={<ClipboardPen className="h-5 w-5" />}
          iconAccent="bg-blue-50 text-blue-600"
          title="Datos OT"
          lines={[
            `Kilómetros: ${order.km != null ? order.km : '-'}`,
            `Nivel combustible: ${formatFuelLabel(order.fuelLevel)}`,
            ...(consent ? ['Consentimiento: firmado'] : []),
          ]}
          expanded={isMetaExpanded}
          onActivate={() => setActiveCard('meta')}
          onMouseEnter={() => setHoveredCard('meta')}
          onMouseLeave={() => {
            if (activeCard !== 'meta') setHoveredCard((current) => (current === 'meta' ? null : current))
          }}
          onFocusCapture={() => setActiveCard('meta')}
          onBlurCapture={(event) => {
            const nextTarget = event.relatedTarget
            if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return
            void handleMetaSave()
          }}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="text-xs uppercase tracking-wide text-muted-foreground">Kilómetros</label>
              <Input
                type="number"
                min={0}
                value={kmDraft}
                onChange={(event) => setKmDraft(event.target.value)}
                onFocus={() => setActiveCard('meta')}
                placeholder="-"
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wide text-muted-foreground">Nivel combustible</label>
              <FuelLevelSelector
                value={fuelDraft}
                onChange={setFuelDraft}
                disabled={patchWorkOrder.isPending}
                className="pt-1"
              />
            </div>
          </div>

          {consent ? (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-emerald-900">Consentimiento firmado</p>
                <p className="text-xs text-emerald-800/80">
                  {[
                    consent.signerName ? `Firmante: ${consent.signerName}` : null,
                    formatSignedAt(consent.signedAt),
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Firma registrada'}
                </p>
              </div>
            </div>
          ) : null}
        </CardContainer>
      </div>

      {quickCreate?.mode === 'customer' ? (
        <WorkOrderQuickCreateEntityDialog
          mode="customer"
          open
          initialValue={quickCreate.initialValue}
          onOpenChange={(open) => {
            if (!open) setQuickCreate(null)
          }}
          onCustomerCreated={(customer) => {
            appendCustomerToCache(customer)
            void savePatch({
              customerId: customer.id,
              ...(order.vehicleId ? { vehicleId: null } : {}),
            })
            setActiveCard(null)
          }}
        />
      ) : null}

      {quickCreate?.mode === 'vehicle' && order.customerId ? (
        <WorkOrderQuickCreateEntityDialog
          mode="vehicle"
          open
          initialValue={quickCreate.initialValue}
          customerId={order.customerId}
          customers={customers}
          onOpenChange={(open) => {
            if (!open) setQuickCreate(null)
          }}
          onVehicleCreated={(vehicle) => {
            appendVehicleToCache(vehicle)
            void savePatch({
              customerId: vehicle.customerId,
              vehicleId: vehicle.id,
            })
            setActiveCard(null)
          }}
        />
      ) : null}
    </>
  )
}
