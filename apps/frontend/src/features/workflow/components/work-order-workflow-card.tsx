import { useId, useState, type ReactNode } from 'react'
import {
  Car,
  CircleCheckBig,
  Phone,
  Plus,
  RectangleEllipsis,
  ScanBarcode,
  Timer,
  User,
  Wrench,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { getDefaultVisibleFieldKeys, workflowCardFieldMap } from '@/features/workflow/model/card-fields-catalog'
import {
  WORKFLOW_TAG_COLOR_FALLBACK,
  WORKFLOW_TAG_COLOR_MAP,
  WORKFLOW_TAG_COLORS,
} from '@/features/workflow/model/tag-colors'
import type { WorkflowCard, WorkflowCardPrefs, WorkflowTagColorKey } from '@/features/workflow/model/types'
import { getWorkOrderCustomerName, getWorkOrderCustomerPhone, getWorkOrderVehiclePlate } from '@/features/workOrders/lib/work-order-display'

type WorkOrderWorkflowCardProps = {
  card: WorkflowCard
  prefs?: WorkflowCardPrefs | null
  className?: string
  isOverlay?: boolean
  canEditTags?: boolean
  onAddTag?: (card: WorkflowCard, payload: { tag: string; colorKey: WorkflowTagColorKey }) => void | Promise<void>
  onRemoveTag?: (card: WorkflowCard, tag: string) => void | Promise<void>
}

function stopCardPropagation(event: { stopPropagation: () => void }) {
  event.stopPropagation()
}

function formatWorkflowCardDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null

  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
  }).format(date)
}

function priorityLabel(priority: WorkflowCard['priority']) {
  switch (priority) {
    case 'LOW':
      return 'Baja'
    case 'NORMAL':
      return 'Normal'
    case 'HIGH':
      return 'Alta'
    case 'URGENT':
      return 'Urgente'
    default:
      return priority
  }
}

function priorityClasses(priority: WorkflowCard['priority']) {
  switch (priority) {
    case 'LOW':
      return 'border-slate-200 bg-slate-100 text-slate-700'
    case 'NORMAL':
      return 'border-blue-200 bg-blue-50 text-blue-700'
    case 'HIGH':
      return 'border-amber-200 bg-amber-50 text-amber-700'
    case 'URGENT':
      return 'border-rose-200 bg-rose-50 text-rose-700'
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700'
  }
}

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm text-foreground">
      <span className="mt-0.5 text-muted-foreground">{icon}</span>
      <span className="min-w-0 leading-5">{children}</span>
    </div>
  )
}

function DeleteTagConfirmMenu({
  tag,
  disabled,
  onConfirm,
}: {
  tag: string
  disabled?: boolean
  onConfirm: () => void | Promise<void>
}) {
  const { confirm } = useAppAlert()
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    if (isDeleting) return
    const shouldDelete = await confirm({
      tone: 'danger',
      title: 'Eliminar tag',
      description: `¿Eliminar tag "${tag}"?`,
      confirmAction: { label: 'Eliminar', variant: 'destructive' },
    })
    if (!shouldDelete) return

    setError(null)
    setIsDeleting(true)
    try {
      await onConfirm()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el tag')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled || isDeleting}
        className="relative inline-flex h-4 w-4 touch-manipulation items-center justify-center rounded-sm text-current/70 after:absolute after:-inset-3 hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-50"
        onPointerDown={(event) => stopCardPropagation(event)}
        onTouchStart={(event) => stopCardPropagation(event)}
        onClick={(event) => {
          stopCardPropagation(event)
          void handleDelete()
        }}
        aria-label={`Eliminar tag ${tag}`}
      >
        <X className="h-3 w-3" />
      </button>
      {error ? <span className="text-[10px] text-destructive">{error}</span> : null}
    </>
  )
}

export function TagChip({
  tag,
  colorKey,
  editable,
  disabled,
  onRemove,
}: {
  tag: string
  colorKey?: WorkflowTagColorKey
  editable: boolean
  disabled?: boolean
  onRemove?: () => void | Promise<void>
}) {
  const resolvedColor = colorKey ?? WORKFLOW_TAG_COLOR_FALLBACK
  const color = WORKFLOW_TAG_COLOR_MAP[resolvedColor]

  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium md:h-auto md:py-1 md:text-xs',
        color.chipClassName,
      )}
    >
      <span>{tag}</span>
      {editable ? (
        <DeleteTagConfirmMenu tag={tag} disabled={disabled} onConfirm={() => onRemove?.()} />
      ) : null}
    </span>
  )
}

export function AddTagMenu({
  disabled,
  onAdd,
  label = 'Nuevo Tag',
}: {
  disabled?: boolean
  onAdd: (payload: { tag: string; colorKey: WorkflowTagColorKey }) => void | Promise<void>
  label?: string
}) {
  const isMobile = useIsMobile()
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [selectedColor, setSelectedColor] = useState<WorkflowTagColorKey>(WORKFLOW_TAG_COLOR_FALLBACK)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const next = value.trim()
    if (!next || isSaving) return

    setError(null)
    setIsSaving(true)
    try {
      await onAdd({ tag: next, colorKey: selectedColor })
      setValue('')
      setSelectedColor(WORKFLOW_TAG_COLOR_FALLBACK)
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo añadir el tag')
    } finally {
      setIsSaving(false)
    }
  }

  const trigger = (
    <button
      type="button"
      disabled={disabled}
      className="relative inline-flex h-7 touch-manipulation items-center gap-1 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 text-[11px] font-medium text-primary after:absolute after:-inset-y-2 after:-inset-x-1 hover:bg-primary/10 active:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50 md:h-auto md:py-1 md:text-xs md:after:hidden"
      onPointerDown={(event) => stopCardPropagation(event)}
      onTouchStart={(event) => stopCardPropagation(event)}
      onClick={(event) => stopCardPropagation(event)}
    >
      <Plus className="h-3 w-3" />
      {label}
    </button>
  )

  const fields = (showPreview: boolean) => (
    <div className="space-y-4 md:space-y-3">
      <div className="space-y-1.5 md:space-y-1">
        <label htmlFor={inputId} className="text-sm font-semibold text-foreground md:text-xs">
          {showPreview ? 'Añadir tag' : 'Nombre'}
        </label>
        <Input
          id={inputId}
          autoFocus={!isMobile}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Escribe un tag"
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void submit()
            }
            if (event.key === 'Escape') {
              setOpen(false)
            }
          }}
        />
      </div>

      <div className="space-y-2 md:space-y-1">
        <p className="text-sm font-medium text-foreground md:text-xs">Color</p>
        <div className="grid grid-cols-5 gap-2">
          {WORKFLOW_TAG_COLORS.map((color) => {
            const selected = selectedColor === color.key
            return (
              <button
                key={color.key}
                type="button"
                className={cn(
                  'flex h-11 items-center justify-center rounded-md border bg-white transition md:h-9',
                  selected ? 'border-primary ring-2 ring-primary/20' : 'border-border hover:border-border/80',
                )}
                onPointerDown={(event) => stopCardPropagation(event)}
                onTouchStart={(event) => stopCardPropagation(event)}
                onClick={(event) => {
                  stopCardPropagation(event)
                  setSelectedColor(color.key)
                }}
                title={color.label}
                aria-label={`Color ${color.label}`}
              >
                <span className={cn('h-4 w-4 rounded-full border border-white/50 shadow-sm', color.swatchClassName)} />
              </button>
            )
          })}
        </div>
      </div>

      {showPreview ? (
        <div className="rounded-md border bg-muted/50 p-2">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
          <TagChip tag={value.trim() || 'Nuevo tag'} colorKey={selectedColor} editable={false} />
        </div>
      ) : null}

      {error ? <p className="text-sm text-destructive md:text-xs">{error}</p> : null}
    </div>
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <DrawerHeader className="shrink-0">
            <DrawerTitle>Añadir tag</DrawerTitle>
            <DrawerDescription>Escribe el nombre y selecciona un color.</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {fields(false)}
          </div>
          <DrawerFooter>
            <DrawerClose asChild>
              <Button type="button" variant="outline">
                Cancelar
              </Button>
            </DrawerClose>
            <Button type="button" onClick={() => void submit()} disabled={!value.trim() || isSaving}>
              {isSaving ? 'Guardando...' : 'Guardar'}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="w-72">
        <div
          className="space-y-3 p-2"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          {fields(true)}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" onClick={() => void submit()} disabled={!value.trim() || isSaving}>
              {isSaving ? '...' : 'Guardar'}
            </Button>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function WorkOrderWorkflowCard({
  card,
  prefs,
  className,
  isOverlay = false,
  canEditTags = false,
  onAddTag,
  onRemoveTag,
}: WorkOrderWorkflowCardProps) {
  const mode = prefs?.mode ?? 'STANDARD'
  const visibleFields = new Set(
    (prefs?.visibleFields?.length ? prefs.visibleFields : getDefaultVisibleFieldKeys(mode)).filter((key) =>
      workflowCardFieldMap.has(key),
    ),
  )

  const showPriority = visibleFields.has('priority')
  const showTags = visibleFields.has('tags')
  const showBrandModel = visibleFields.has('vehicle.brandModel')
  const showPlate = visibleFields.has('vehicle.plate')
  const showVin = visibleFields.has('vehicle.vin')
  const showKm = visibleFields.has('km')
  const showCustomer = visibleFields.has('customer.name')
  const showCustomerPhone = visibleFields.has('customer.phone')
  const showCreatedAt = visibleFields.has('createdAt')
  const showConsentAction = visibleFields.has('consentGiven')

  const vehiclePlate = getWorkOrderVehiclePlate(card)
  const customerName = getWorkOrderCustomerName(card)
  const customerPhone = getWorkOrderCustomerPhone(card)
  const title = card.notes?.trim() || vehiclePlate || customerName || `OT ${card.internalNumber}`
  const brandModel = [card.vehicle?.brand, card.vehicle?.model].filter(Boolean).join(' ')
  const createdAtLabel = showCreatedAt ? formatWorkflowCardDate(card.createdAt) : null
  const mobileVehicle = [
    showBrandModel ? brandModel : null,
    showPlate ? vehiclePlate : null,
  ].filter(Boolean).join(' - ')
  const mobileCustomer = [
    showCustomer ? customerName : null,
    showCustomerPhone ? customerPhone : null,
  ].filter(Boolean).join(' - ')

  const canEditTagsHere = canEditTags && !isOverlay && Boolean(onAddTag && onRemoveTag)
  const hasActionFooter = showConsentAction
  const consentIcon = (
    <CircleCheckBig
      className={cn('h-5 w-5 shrink-0', card.consentGiven ? 'text-emerald-600' : 'text-muted-foreground/50')}
      aria-label={card.consentGiven ? 'Consentimiento concedido' : 'Consentimiento pendiente'}
    />
  )
  const mobileRows = [
    mobileVehicle
      ? { key: 'vehicle', icon: <Car className="h-4 w-4" />, content: mobileVehicle }
      : null,
    showVin && card.vehicle?.vin
      ? { key: 'vin', icon: <ScanBarcode className="h-4 w-4" />, content: card.vehicle.vin }
      : null,
    showKm && card.km != null
      ? { key: 'km', icon: <Wrench className="h-4 w-4" />, content: `${card.km.toLocaleString()} km` }
      : null,
    mobileCustomer
      ? { key: 'customer', icon: <User className="h-4 w-4" />, content: mobileCustomer }
      : null,
    showCreatedAt && createdAtLabel
      ? { key: 'createdAt', icon: <Timer className="h-4 w-4" />, content: createdAtLabel }
      : null,
  ].filter((row): row is NonNullable<typeof row> => Boolean(row))

  return (
    <article
      className={cn(
        'rounded-xl border bg-background p-2.5 shadow-sm transition-shadow md:p-3',
        'hover:shadow-md',
        mode === 'CONDENSED' ? 'space-y-2 md:space-y-2.5' : 'space-y-2.5 md:space-y-3',
        isOverlay && 'w-[320px] shadow-lg',
        className,
      )}
    >
      <header>
        <h3 className={cn(
          'text-sm font-semibold leading-5 text-foreground',
          mode !== 'CONDENSED' && 'md:text-base md:leading-6',
        )}>
          {title}
        </h3>
      </header>

      {(showPriority || showTags) ? (
        <div className="flex flex-wrap items-center gap-1 md:gap-1.5">
          {showPriority ? (
            <Badge className={cn('h-7 rounded-md border px-2 py-0 text-[11px] font-semibold shadow-none md:h-auto md:py-1 md:text-xs', priorityClasses(card.priority))} variant="outline">
              {priorityLabel(card.priority)}
            </Badge>
          ) : null}

          {showTags
            ? card.tags.map((tag) => (
                <TagChip
                  key={tag}
                  tag={tag}
                  colorKey={card.tagColors?.[tag]}
                  editable={canEditTagsHere}
                  onRemove={canEditTagsHere ? () => onRemoveTag?.(card, tag) : undefined}
                />
              ))
            : null}

          {showTags && canEditTagsHere && onAddTag ? (
            <AddTagMenu onAdd={(payload) => onAddTag(card, payload)} />
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5 md:hidden">
        {mobileRows.map((row, index) => {
          const isLastRow = index === mobileRows.length - 1
          return (
            <div key={row.key} className="flex min-w-0 items-start gap-2 text-sm text-foreground">
              <span className="mt-0.5 shrink-0 text-muted-foreground">{row.icon}</span>
              <span className={cn('min-w-0 flex-1 leading-5', row.key === 'vin' && 'break-all', row.key === 'createdAt' && 'capitalize')}>
                {row.content}
              </span>
              {isLastRow && showConsentAction ? consentIcon : null}
            </div>
          )
        })}
        {mobileRows.length === 0 && showConsentAction ? (
          <div className="flex justify-end">{consentIcon}</div>
        ) : null}
      </div>

      <div className={cn('hidden flex-col md:flex', mode === 'CONDENSED' ? 'gap-1.5' : 'gap-2')}>
        {showBrandModel && brandModel ? (
          <Row icon={<Car className="h-4 w-4" />}>
            <span>{brandModel}</span>
          </Row>
        ) : null}

        {showPlate && vehiclePlate ? (
          <Row icon={<RectangleEllipsis className="h-4 w-4" />}>
            <span>{vehiclePlate}</span>
          </Row>
        ) : null}

        {showVin && card.vehicle?.vin ? (
          <Row icon={<ScanBarcode className="h-4 w-4" />}>
            <span className="break-all">{card.vehicle.vin}</span>
          </Row>
        ) : null}

        {showKm && card.km != null ? (
          <Row icon={<Wrench className="h-4 w-4" />}>
            <span>{card.km.toLocaleString()} km</span>
          </Row>
        ) : null}

        {showCustomer && customerName ? (
          <Row icon={<User className="h-4 w-4" />}>
            <span>{customerName}</span>
          </Row>
        ) : null}

        {showCustomerPhone && customerPhone ? (
          <Row icon={<Phone className="h-4 w-4" />}>
            <span>{customerPhone}</span>
          </Row>
        ) : null}

        {showCreatedAt && createdAtLabel ? (
          <Row icon={<Timer className="h-4 w-4" />}>
            <span className="capitalize">{createdAtLabel}</span>
          </Row>
        ) : null}
      </div>

      {hasActionFooter ? (
        <footer className="hidden border-t pt-2.5 md:block">
          <div className="flex items-center justify-end gap-2 text-muted-foreground">
            <CircleCheckBig className={cn('h-5 w-5', card.consentGiven ? 'text-emerald-600' : 'text-muted-foreground/50')} />
          </div>
        </footer>
      ) : null}
    </article>
  )
}
