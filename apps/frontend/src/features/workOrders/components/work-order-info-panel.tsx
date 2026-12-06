import { useEffect, useState } from 'react'
import { Car, ClipboardPen, FileText, User } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { WorkOrderAssignmentDialogs } from '@/features/workOrders/components/work-order-assignment-dialogs'
import { WorkOrderCustomerPicker } from '@/features/workOrders/components/work-order-entity-pickers'
import { useWorkOrderAssignment } from '@/features/workOrders/hooks/use-work-order-assignment'
import { parseOptionalInteger } from '@/features/workOrders/lib/parse-optional-integer'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { formatDate } from '@/shared/lib/format'

export function PanelField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value || '-'}</span>
    </div>
  )
}

function formatConsentSignedAt(value?: string | null) {
  if (!value) return null
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export function WorkOrderConsentPanelBlock({ order }: { order: WorkOrderDetail }) {
  const consent = order.consent

  if (!consent) {
    return (
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
        <span className="text-xs font-semibold uppercase tracking-wide text-amber-800">Consentimiento</span>
        <p className="text-sm font-medium text-amber-900">Pendiente de firma</p>
        <p className="text-xs text-amber-800/80">
          La captura de firma está disponible en la cabecera de la OT mientras siga pendiente.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Consentimiento</span>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
          Firmado
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <PanelField label="Firmante" value={consent.signerName ?? 'No indicado'} />
        <PanelField label="Fecha firma" value={formatConsentSignedAt(consent.signedAt) ?? '-'} />
      </div>
      <PanelField label="Método" value={consent.captureMethod === 'HARDWARE' ? 'Dispositivo externo' : 'Pantalla / ratón'} />

      <div className="space-y-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Firma</span>
        <div className="rounded-lg border bg-background p-3">
          <img
            src={consent.signatureImageDataUrl}
            alt="Firma del cliente"
            className="max-h-40 w-full object-contain"
          />
        </div>
      </div>

      {consent.consentTextSnapshot ? (
        <div className="space-y-1">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Texto aceptado</span>
          <p className="rounded-lg border bg-background/80 p-3 text-xs leading-relaxed text-muted-foreground">
            {consent.consentTextSnapshot}
          </p>
        </div>
      ) : null}
    </div>
  )
}

function SectionCard({
  icon,
  title,
  action,
  children,
}: {
  icon: React.ReactNode
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="space-y-3 rounded-xl border bg-background p-4">
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</span>
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

/**
 * Editable general-info panel for a work order: customer/vehicle assignment,
 * km, fuel level and notes autosave on blur; consent block is read-only.
 */
export function WorkOrderInfoPanel({ order }: { order: WorkOrderDetail }) {
  const isReadOnly = useWorkOrderReadOnly()
  const assignment = useWorkOrderAssignment(order)
  const {
    customers,
    visibleVehicles,
    customersLoading,
    vehiclesLoading,
    customerLocked,
    vehicleLocked,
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

  const [kmDraft, setKmDraft] = useState(order.km != null ? String(order.km) : '')
  const [notesDraft, setNotesDraft] = useState(order.notes ?? '')
  const [fuelDraft, setFuelDraft] = useState<number | null>(order.fuelLevel ?? null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKmDraft(order.km != null ? String(order.km) : '')
  }, [order.km])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNotesDraft(order.notes ?? '')
  }, [order.notes])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFuelDraft(order.fuelLevel ?? null)
  }, [order.fuelLevel])

  async function handleKmBlur() {
    const nextKm = parseOptionalInteger(kmDraft)
    if (kmDraft.trim() && nextKm == null) return
    if (nextKm === order.km) return
    await savePatch({ km: nextKm })
  }

  async function handleFuelChange(nextFuel: number | null) {
    setFuelDraft(nextFuel)
    if (nextFuel === order.fuelLevel) return
    await savePatch({ fuelLevel: nextFuel })
  }

  async function handleNotesBlur() {
    const nextNotes = notesDraft.trim()
    const currentNotes = (order.notes ?? '').trim()
    if (nextNotes === currentNotes) return
    await savePatch({ notes: nextNotes || null })
  }

  const savingIndicator = isSaving ? (
    <span className="text-xs font-medium text-muted-foreground">Guardando…</span>
  ) : null

  return (
    <div className="space-y-4">
      <SectionCard
        icon={<FileText className="h-3.5 w-3.5 text-muted-foreground" />}
        title="Orden"
        action={savingIndicator}
      >
        <div className="grid grid-cols-2 gap-3">
          <PanelField label="OT" value={order.internalNumber} />
          <PanelField label="Creada" value={formatDate(order.createdAt)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <PanelField label="Estado" value={order.status} />
          {order.priority ? <PanelField label="Prioridad" value={order.priority} /> : null}
        </div>
        <PanelField
          label="Consentimiento"
          value={
            order.consent
              ? `Firmado${formatConsentSignedAt(order.consent.signedAt) ? ` · ${formatConsentSignedAt(order.consent.signedAt)}` : ''}`
              : 'Pendiente'
          }
        />
      </SectionCard>

      <SectionCard
        icon={<User className="h-3.5 w-3.5 text-muted-foreground" />}
        title="Cliente"
      >
        {customerLocked || isReadOnly ? (
          <div className="space-y-2">
            <div className="rounded-lg border bg-muted/10 px-3 py-2 text-sm font-medium text-foreground">
              {order.customer?.name ??
                order.customerContactName ??
                order.customerContactPhone ??
                'Sin asignar'}
            </div>
            {order.customer ? (
              <div className="grid grid-cols-2 gap-3">
                <PanelField label="Teléfono" value={order.customer.phone ?? '-'} />
                <PanelField label="Email" value={order.customer.email ?? '-'} />
              </div>
            ) : null}
          </div>
        ) : (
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
          />
        )}
      </SectionCard>

      <SectionCard
        icon={<Car className="h-3.5 w-3.5 text-muted-foreground" />}
        title="Vehículo"
      >
        {vehicleLocked || isReadOnly ? (
          <div className="space-y-2">
            <div className="rounded-lg border bg-muted/10 px-3 py-2 text-sm font-medium text-foreground">
              {order.vehicle
                ? `${order.vehicle.plate}${
                    order.vehicle.brand || order.vehicle.model
                      ? ` · ${[order.vehicle.brand, order.vehicle.model].filter(Boolean).join(' ')}`
                      : ''
                  }`
                : order.vehiclePlateText || order.vehicleBrandText || order.vehicleModelText
                  ? [
                      order.vehiclePlateText,
                      [order.vehicleBrandText, order.vehicleModelText].filter(Boolean).join(' '),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Sin asignar'}
            </div>
            {order.vehicle?.vin ? <PanelField label="VIN" value={order.vehicle.vin} /> : null}
          </div>
        ) : (
          <div>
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
            />
            {!order.customerId ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Selecciona primero un cliente para crear un vehículo nuevo.
              </p>
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard
        icon={<ClipboardPen className="h-3.5 w-3.5 text-muted-foreground" />}
        title="Datos"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="info-panel-km"
              className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              Kilómetros
            </label>
            <Input
              id="info-panel-km"
              type="number"
              min={0}
              value={kmDraft}
              disabled={isReadOnly}
              onChange={(event) => setKmDraft(event.target.value)}
              onBlur={() => { void handleKmBlur() }}
              placeholder="-"
            />
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Nivel combustible
            </span>
            <FuelLevelSelector
              value={fuelDraft}
              onChange={(value) => { void handleFuelChange(value) }}
              disabled={isSaving || isReadOnly}
              className="pt-1"
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard
        icon={<ClipboardPen className="h-3.5 w-3.5 text-muted-foreground" />}
        title="Notas"
      >
        <textarea
          value={notesDraft}
          disabled={isReadOnly}
          onChange={(event) => setNotesDraft(event.target.value)}
          onBlur={() => { void handleNotesBlur() }}
          placeholder="Añadir notas de recepción..."
          className="min-h-[88px] w-full resize-none rounded-md border bg-background px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        />
      </SectionCard>

      <WorkOrderConsentPanelBlock order={order} />

      {!isReadOnly ? <WorkOrderAssignmentDialogs order={order} assignment={assignment} /> : null}
    </div>
  )
}
