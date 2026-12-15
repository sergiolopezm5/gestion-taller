import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Car, ClipboardPen, FileSignature, FileText, StickyNote, User } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  Form,
  FormCharCount,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { FluidsSection } from '@/features/vehicleFluids/components/fluids-section'
import { VehiclePicker } from '@/features/vehicles/components/vehicle-picker'
import { FuelLevelSelector } from '@/features/workOrders/components/fuel-level-selector'
import { WorkOrderCustomerPicker } from '@/features/workOrders/components/work-order-entity-pickers'
import { useWorkOrderAssignmentContext } from '@/features/workOrders/hooks/work-order-assignment-context'
import { parseOptionalInteger } from '@/features/workOrders/lib/parse-optional-integer'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { getWorkOrderPresence } from '@/features/workOrders/lib/work-order-display'
import { formatMissingInfo, getWorkOrderMissingInfo } from '@/features/workOrders/lib/work-order-missing-info'
import { WORK_ORDER_LIMITS } from '@/features/workOrders/model/limits'
import {
  workOrderInfoSchema,
  type WorkOrderInfoValues,
} from '@/features/workOrders/model/work-order-inline-schemas'
import { WORK_ORDER_PRIORITY_LABELS, WORK_ORDER_STATUS_LABELS } from '@/features/workOrders/model/status'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formatDate } from '@/shared/lib/format'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'

const PANEL_ID = 'work-order-info-panel'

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

/** Contenido de la sección «Consentimiento» del panel: aviso o firma registrada. */
export function WorkOrderConsentPanelBlock({ order }: { order: WorkOrderDetail }) {
  const consent = order.consent

  if (!consent) {
    return (
      <div className="space-y-1 rounded-lg border border-warning/30 bg-warning/10 p-3">
        <p className="text-sm font-medium text-foreground">Pendiente de firma</p>
        <p className="text-xs text-muted-foreground">
          La firma se recoge desde la tarjeta «Consentimiento pendiente», bajo la cabecera de la OT.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <span className="inline-flex rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
        Firmado
      </span>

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

/**
 * Editable general-info panel for a work order: customer/vehicle assignment,
 * km, fuel level and notes autosave on blur; consent block is read-only.
 * Todas las secciones arrancan abiertas, se pueden plegar y su cabecera avisa de lo que falta
 * (D-317, D-334).
 */
export function WorkOrderInfoPanel({ order }: { order: WorkOrderDetail }) {
  const isReadOnly = useWorkOrderReadOnly()
  const { alert } = useAppAlert()
  const { assignment } = useWorkOrderAssignmentContext()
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
    savePatchOrThrow,
    requestCustomerSelection,
    requestVehicleSelection,
    saveTemporaryCustomer,
    saveTemporaryVehicle,
  } = assignment

  // Cada campo se guarda al salir de él (km, notas) o al elegirlo (combustible): un solo formulario sin botón.
  const form = useForm<WorkOrderInfoValues>({
    resolver: zodResolver(workOrderInfoSchema),
    defaultValues: {
      km: order.km != null ? String(order.km) : '',
      fuelLevel: order.fuelLevel ?? null,
      notes: order.notes ?? '',
    },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  // Si un dato cambia desde fuera (otro usuario, recarga), su campo lo sigue sin tocar los demás.
  useEffect(() => {
    form.resetField('km', { defaultValue: order.km != null ? String(order.km) : '' })
  }, [form, order.km])

  useEffect(() => {
    form.resetField('notes', { defaultValue: order.notes ?? '' })
  }, [form, order.notes])

  useEffect(() => {
    form.resetField('fuelLevel', { defaultValue: order.fuelLevel ?? null })
  }, [form, order.fuelLevel])

  /** Guarda un dato; si el servidor lo rechaza, el error sale en su campo (o en un aviso si no tiene). */
  async function savePatchField(payload: Parameters<typeof savePatchOrThrow>[0]) {
    try {
      await savePatchOrThrow(payload)
    } catch (error) {
      const banner = applyServerErrors(form, error)
      if (banner) await alert({ tone: 'danger', title: 'No se pudo guardar el cambio', description: banner })
      void focusFirstError(document.getElementById(PANEL_ID))
    }
  }

  async function handleKmBlur() {
    // Un km no válido se queda marcado en su campo y no se guarda.
    if (!(await form.trigger('km'))) return
    const nextKm = parseOptionalInteger(form.getValues('km'))
    if (nextKm === (order.km ?? null)) return
    await savePatchField({ km: nextKm })
  }

  async function handleFuelChange(nextFuel: number | null) {
    form.setValue('fuelLevel', nextFuel, { shouldDirty: true })
    if (nextFuel === order.fuelLevel) return
    await savePatchField({ fuelLevel: nextFuel })
  }

  async function handleNotesBlur() {
    if (!(await form.trigger('notes'))) return
    const nextNotes = form.getValues('notes').trim()
    const currentNotes = (order.notes ?? '').trim()
    if (nextNotes === currentNotes) return
    await savePatchField({ notes: nextNotes || null })
  }

  const savingIndicator = isSaving ? (
    <span className="px-2 text-xs font-medium text-muted-foreground">Guardando…</span>
  ) : null
  const missing = getWorkOrderMissingInfo(order)
  const vehiclePlate = order.vehicle?.plate ?? order.vehiclePlateText
  const fuelLevel = useWatch({ control: form.control, name: 'fuelLevel' })

  return (
    <Form {...form}>
      <div id={PANEL_ID} className="space-y-3">
        <CollapsibleSection icon={<FileText />} title="Orden" action={savingIndicator} defaultOpen>
          <div className="grid grid-cols-2 gap-3">
            <PanelField label="OT" value={order.internalNumber} />
            <PanelField label="Creada" value={formatDate(order.createdAt)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <PanelField label="Estado" value={WORK_ORDER_STATUS_LABELS[order.status]} />
            {order.priority ? <PanelField label="Prioridad" value={WORK_ORDER_PRIORITY_LABELS[order.priority]} /> : null}
          </div>
          <PanelField label="Vehículo" value={getWorkOrderPresence(order)} />
          <PanelField
            label="Consentimiento"
            value={
              order.consent
                ? `Firmado${formatConsentSignedAt(order.consent.signedAt) ? ` · ${formatConsentSignedAt(order.consent.signedAt)}` : ''}`
                : 'Pendiente'
            }
          />
        </CollapsibleSection>

        <CollapsibleSection
          defaultOpen
          icon={<User />}
          title="Cliente"
          warning={formatMissingInfo(missing.customer)}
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
        </CollapsibleSection>

        {/* Vehículo y fluidos: una sola tarjeta, con una línea entre las dos cabeceras plegables. */}
        <div className="divide-y rounded-surface border bg-card" data-testid="vehicle-fluids-card-group">
          <CollapsibleSection
            bare
            defaultOpen
            icon={<Car />}
            title="Vehículo"
            warning={formatMissingInfo(missing.vehicle)}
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
          </CollapsibleSection>
          <FluidsSection bare plate={vehiclePlate} />
        </div>

        <CollapsibleSection
          defaultOpen
          icon={<ClipboardPen />}
          title="Datos"
          warning={formatMissingInfo(missing.data)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              name="km"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Kilómetros
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="number"
                      min={0}
                      disabled={isReadOnly}
                      onBlur={() => {
                        field.onBlur()
                        void handleKmBlur()
                      }}
                      placeholder="-"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Nivel combustible
              </span>
              <FuelLevelSelector
                value={fuelLevel}
                onChange={(value) => { void handleFuelChange(value) }}
                disabled={isSaving || isReadOnly}
                className="pt-1"
              />
            </div>
          </div>
        </CollapsibleSection>

        <CollapsibleSection icon={<StickyNote />} title="Notas" defaultOpen>
          <FormField
            name="notes"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Textarea
                    {...field}
                    aria-label="Notas de la orden"
                    disabled={isReadOnly}
                    maxLength={WORK_ORDER_LIMITS.notes}
                    onBlur={() => {
                      field.onBlur()
                      void handleNotesBlur()
                    }}
                    placeholder="Añadir notas de recepción..."
                    className="min-h-[88px] resize-none"
                  />
                </FormControl>
                <div className="flex items-start gap-2 empty:hidden">
                  <FormMessage className="min-w-0 flex-1" />
                  <FormCharCount max={WORK_ORDER_LIMITS.notes} className="ml-auto" />
                </div>
              </FormItem>
            )}
          />
        </CollapsibleSection>

        <CollapsibleSection
          defaultOpen
          icon={<FileSignature />}
          title="Consentimiento"
          warning={formatMissingInfo(missing.consent)}
        >
          <WorkOrderConsentPanelBlock order={order} />
        </CollapsibleSection>
      </div>
    </Form>
  )
}
