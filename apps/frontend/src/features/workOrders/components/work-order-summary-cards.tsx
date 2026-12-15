import { useEffect, useState } from 'react'
import type { FocusEventHandler, ReactNode } from 'react'
import { Car, CheckCircle2, ClipboardPen, User, UserPen } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FluidsQuickButton } from '@/features/vehicleFluids/components/fluids-quick-access'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { WorkOrderCustomerPicker } from '@/features/workOrders/components/work-order-entity-pickers'
import { useWorkOrderAssignmentContext } from '@/features/workOrders/hooks/work-order-assignment-context'
import { formatMissingInfo, getWorkOrderMissingInfo } from '@/features/workOrders/lib/work-order-missing-info'
import { parseOptionalInteger } from '@/features/workOrders/lib/parse-optional-integer'
import type { UpdateWorkOrderDto, WorkOrderDetail } from '@/features/workOrders/model/types'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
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

function CardContainer({
  variant,
  icon,
  warning,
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
  action,
}: {
  variant: 'card' | 'inline'
  icon: ReactNode
  /** Aviso de datos que faltan («Falta teléfono»): pinta el icono en amarillo (D-317). */
  warning?: string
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
  /** Botón arriba a la derecha, fuera del botón de la tarjeta (no se anidan botones). */
  action?: ReactNode
}) {
  const isInline = variant === 'inline'
  const wrapperClassName = cn(
    isInline
      ? 'flex w-full min-w-0 max-w-full items-start gap-3 overflow-hidden rounded-lg border bg-card px-3 text-left transition'
      : 'flex w-full items-start gap-3 rounded-2xl border bg-card p-4 text-left shadow-sm transition',
    expanded
      ? (isInline ? 'min-h-[96px] py-2' : 'min-h-[148px]')
      : (isInline ? 'min-h-[52px] py-2' : 'min-h-[120px]'),
    interactive && 'hover:border-primary/40 hover:bg-primary/5',
    expanded && interactive && 'border-primary/40 bg-primary/5',
    action != null && (isInline ? 'pr-11' : 'pr-14'),
  )
  const iconClassName = cn(
    isInline
      ? 'grid h-8 w-8 shrink-0 place-items-center rounded-md'
      : 'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
    warning ? 'bg-warning/10 text-warning' : 'bg-primary/10 text-primary',
  )
  const iconNode = (
    <span className={iconClassName} title={warning || undefined}>
      {icon}
      {warning ? <span className="sr-only">{warning}</span> : null}
    </span>
  )

  const summaryContent = (
    <>
      {iconNode}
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

  const withAction = (card: ReactNode) =>
    action != null ? (
      <div className="relative min-w-0">
        {card}
        <div className={cn('absolute', isInline ? 'right-1 top-1' : 'right-2 top-2')}>{action}</div>
      </div>
    ) : (
      card
    )

  if (!expanded) {
    if (!interactive) {
      return withAction(<div className={wrapperClassName}>{summaryContent}</div>)
    }

    return withAction(
      <button
        type="button"
        onClick={onActivate}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        className={wrapperClassName}
      >
        {summaryContent}
      </button>,
    )
  }

  return withAction(
    <div
      className={wrapperClassName}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onBlurCapture={onBlurCapture}
      onFocusCapture={onFocusCapture}
    >
      {iconNode}
      <div className="min-w-0 flex-1 space-y-2">
        <p className={cn(isInline ? 'text-sm font-medium text-foreground' : 'font-semibold text-foreground')}>{title}</p>
        {children}
      </div>
    </div>,
  )
}

export function WorkOrderSummaryCards({ order, variant = 'card' }: Props) {
  const [activeCard, setActiveCard] = useState<EditableCard | null>(null)
  const [hoveredCard, setHoveredCard] = useState<EditableCard | null>(null)
  const [notesDraft, setNotesDraft] = useState(order.notes ?? '')
  const [kmDraft, setKmDraft] = useState(order.km != null ? String(order.km) : '')
  const [fuelDraft, setFuelDraft] = useState<number | null>(order.fuelLevel ?? null)

  const readOnly = useWorkOrderReadOnly()
  const { assignment, subscribeSaved } = useWorkOrderAssignmentContext()
  useEffect(() => subscribeSaved(() => setActiveCard(null)), [subscribeSaved])
  const {
    customers,
    visibleVehicles,
    customersLoading,
    vehiclesLoading,
    customerLocked: customerLockedBase,
    vehicleLocked: vehicleLockedBase,
    temporaryCustomerName,
    setTemporaryCustomerName,
    temporaryCustomerPhone,
    setTemporaryCustomerPhone,
    temporaryVehiclePlate,
    setTemporaryVehiclePlate,
    temporaryVehicleBrand,
    setTemporaryVehicleBrand,
    temporaryVehicleModel,
    setTemporaryVehicleModel,
    setQuickCreate,
    isSaving,
    savePatch,
    requestCustomerSelection,
    requestVehicleSelection,
    saveTemporaryCustomer,
    saveTemporaryVehicle,
  } = assignment

  useEffect(() => {
    if (activeCard !== 'notes') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotesDraft(order.notes ?? '')
    }
  }, [activeCard, order.notes])

  useEffect(() => {
    if (activeCard !== 'meta') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setKmDraft(order.km != null ? String(order.km) : '')
      setFuelDraft(order.fuelLevel ?? null)
    }
  }, [activeCard, order.fuelLevel, order.km])

  // OT facturada: cliente y vehículo se muestran fijos, sin selectores.
  const customerLocked = customerLockedBase || readOnly
  const vehicleLocked = vehicleLockedBase || readOnly
  const isCustomerExpanded = !customerLocked && (activeCard === 'customer' || hoveredCard === 'customer')
  const isVehicleExpanded = !vehicleLocked && (activeCard === 'vehicle' || hoveredCard === 'vehicle')
  const isNotesExpanded = !readOnly && (activeCard === 'notes' || hoveredCard === 'notes')
  const isMetaExpanded = !readOnly && (activeCard === 'meta' || hoveredCard === 'meta')
  const consent = order.consent ?? null
  const missing = getWorkOrderMissingInfo(order)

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

  return (
    <>
      <div className={cn(variant === 'inline' ? 'grid gap-2 md:grid-cols-2' : 'grid gap-3 lg:grid-cols-2')}>
        <CardContainer
          variant={variant}
          icon={<User className="h-5 w-5" />}
          warning={formatMissingInfo(missing.customer)}
          title={order.customer?.name ?? order.customerContactName ?? order.customerContactPhone ?? 'Cliente sin asignar'}
          lines={order.customer
            ? [order.customer.phone || 'Sin teléfono', order.customer.email || 'Sin email']
            : [order.customerContactPhone || 'Sin teléfono', order.customerContactName || order.customerContactPhone ? 'Cliente temporal' : 'Sin email']}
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
              <WorkOrderCustomerPicker
                customers={customers}
                customerId={order.customerId}
                temporaryName={temporaryCustomerName}
                temporaryPhone={temporaryCustomerPhone}
                disabled={isSaving || customersLoading}
                onSelectCustomer={requestCustomerSelection}
                onTemporaryNameChange={setTemporaryCustomerName}
                onTemporaryPhoneChange={setTemporaryCustomerPhone}
                onTemporaryCommit={(name, phone) => { void saveTemporaryCustomer(name, phone) }}
                onCreateNew={(search) => setQuickCreate({ mode: 'customer', initialValue: search })}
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
          warning={formatMissingInfo(missing.vehicle)}
          title={order.vehicle?.plate ?? order.vehiclePlateText ?? 'Vehículo sin asignar'}
          action={<FluidsQuickButton />}
          lines={[
            order.vehicle
              ? [order.vehicle.brand, order.vehicle.model].filter(Boolean).join(' ') || 'Sin marca/modelo'
              : [order.vehicleBrandText, order.vehicleModelText].filter(Boolean).join(' ') ||
                (order.vehiclePlateText ? 'Vehículo temporal' : 'Sin marca/modelo'),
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
              <VehiclePicker
                vehicles={visibleVehicles}
                vehicleId={order.vehicleId}
                temporaryPlate={temporaryVehiclePlate}
                temporaryBrand={temporaryVehicleBrand}
                temporaryModel={temporaryVehicleModel}
                disabled={isSaving || vehiclesLoading}
                createDisabled={!order.customerId}
                onSelectVehicle={requestVehicleSelection}
                onTemporaryPlateChange={setTemporaryVehiclePlate}
                onTemporaryBrandChange={setTemporaryVehicleBrand}
                onTemporaryModelChange={setTemporaryVehicleModel}
                onTemporaryCommit={(value) => { void saveTemporaryVehicle(value) }}
                onCreateNew={(search) => {
                  if (!order.customerId) return
                  setQuickCreate({ mode: 'vehicle', initialValue: search })
                }}
                onOpenChange={(open) => {
                  if (open) {
                    setActiveCard('vehicle')
                    return
                  }
                  setActiveCard((current) => (current === 'vehicle' ? null : current))
                }}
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
          title="Notas Cliente"
          lines={[readOnly ? order.notes?.trim() || 'Sin notas' : formatNotesPreview(order.notes)]}
          multilineLines
          interactive={!readOnly}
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
          <Textarea
            value={notesDraft}
            onChange={(event) => setNotesDraft(event.target.value)}
            onFocus={() => setActiveCard('notes')}
            placeholder="Añadir notas de recepción..."
            className="min-h-[88px] resize-none"
          />
        </CardContainer>

        <CardContainer
          variant={variant}
          icon={<ClipboardPen className="h-5 w-5" />}
          warning={formatMissingInfo([...missing.data, ...missing.consent])}
          title="Datos OT"
          lines={[
            `Kilómetros: ${order.km != null ? order.km : '-'}`,
            `Nivel combustible: ${formatFuelLabel(order.fuelLevel)}`,
            consent ? 'Consentimiento: firmado' : 'Consentimiento: pendiente',
          ]}
          interactive={!readOnly}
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
                disabled={isSaving}
                className="pt-1"
              />
            </div>
          </div>

          {consent ? (
            <div className="flex items-start gap-2 rounded-lg border border-success/25 bg-success/5 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Consentimiento firmado</p>
                <p className="text-xs text-muted-foreground">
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
    </>
  )
}
