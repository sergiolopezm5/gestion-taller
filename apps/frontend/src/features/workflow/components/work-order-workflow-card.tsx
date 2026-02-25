import { useMemo, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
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
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { getDefaultVisibleFieldKeys, workflowCardFieldMap } from '@/features/workflow/model/card-fields-catalog'
import {
  WORKFLOW_TAG_COLOR_FALLBACK,
  WORKFLOW_TAG_COLOR_MAP,
  WORKFLOW_TAG_COLORS,
} from '@/features/workflow/model/tag-colors'
import type { WorkflowCard, WorkflowCardPrefs, WorkflowTagColorKey } from '@/features/workflow/model/types'

type WorkOrderWorkflowCardProps = {
  card: WorkflowCard
  prefs?: WorkflowCardPrefs | null
  className?: string
  isOverlay?: boolean
  canEditTags?: boolean
  onAddTag?: (card: WorkflowCard, payload: { tag: string; colorKey: WorkflowTagColorKey }) => void | Promise<void>
  onRemoveTag?: (card: WorkflowCard, tag: string) => void | Promise<void>
}

function stopCardPropagation(event: MouseEvent | PointerEvent) {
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
    <div className="flex items-start gap-2 text-sm text-slate-700">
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
  const [open, setOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    if (isDeleting) return
    setError(null)
    setIsDeleting(true)
    try {
      await onConfirm()
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el tag')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-current/70 hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-50"
          onPointerDown={(event) => stopCardPropagation(event)}
          onClick={(event) => stopCardPropagation(event)}
          aria-label={`Eliminar tag ${tag}`}
        >
          <X className="h-3 w-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="w-56">
        <div
          className="space-y-2 p-1"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <p className="text-xs font-medium text-slate-700">¿Eliminar tag "{tag}"?</p>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => void handleDelete()} disabled={isDeleting}>
              {isDeleting ? '...' : 'Eliminar'}
            </Button>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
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
        'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium',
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

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
          onPointerDown={(event) => stopCardPropagation(event)}
          onClick={(event) => stopCardPropagation(event)}
        >
          <Plus className="h-3 w-3" />
          {label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="w-72">
        <div
          className="space-y-3 p-2"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700">Añadir tag</p>
            <Input
              autoFocus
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

          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-700">Color</p>
            <div className="grid grid-cols-5 gap-2">
              {WORKFLOW_TAG_COLORS.map((color) => {
                const selected = selectedColor === color.key
                return (
                  <button
                    key={color.key}
                    type="button"
                    className={cn(
                      'flex h-9 items-center justify-center rounded-md border bg-white transition',
                      selected ? 'border-primary ring-2 ring-primary/20' : 'border-slate-200 hover:border-slate-300',
                    )}
                    onPointerDown={(event) => stopCardPropagation(event)}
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

          <div className="rounded-md border bg-slate-50 p-2">
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
            <TagChip tag={value.trim() || 'Nuevo tag'} colorKey={selectedColor} editable={false} />
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}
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
  const visibleFields = useMemo(
    () =>
      new Set(
        (prefs?.visibleFields?.length ? prefs.visibleFields : getDefaultVisibleFieldKeys(mode)).filter((key) =>
          workflowCardFieldMap.has(key),
        ),
      ),
    [mode, prefs?.visibleFields],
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

  const title = card.notes?.trim() || card.vehicle?.plate || card.customer?.name || `OT ${card.id.slice(0, 8)}`
  const brandModel = [card.vehicle?.brand, card.vehicle?.model].filter(Boolean).join(' ')
  const createdAtLabel = showCreatedAt ? formatWorkflowCardDate(card.createdAt) : null

  const canEditTagsHere = canEditTags && !isOverlay && Boolean(onAddTag && onRemoveTag)
  const hasActionFooter = showConsentAction

  return (
    <article
      className={cn(
        'rounded-xl border bg-background p-3 shadow-sm transition-shadow',
        'hover:shadow-md',
        mode === 'CONDENSED' ? 'space-y-2.5' : 'space-y-3',
        isOverlay && 'w-[320px] shadow-lg',
        className,
      )}
    >
      <header>
        <h3 className={cn('font-semibold text-slate-900', mode === 'CONDENSED' ? 'text-sm leading-5' : 'text-base leading-6')}>
          {title}
        </h3>
      </header>

      {(showPriority || showTags) ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {showPriority ? (
            <Badge className={cn('rounded-md border px-2 py-1 text-xs font-semibold shadow-none', priorityClasses(card.priority))} variant="outline">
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

      <div className={cn('flex flex-col', mode === 'CONDENSED' ? 'gap-1.5' : 'gap-2')}>
        {showBrandModel && brandModel ? (
          <Row icon={<Car className="h-4 w-4" />}>
            <span>{brandModel}</span>
          </Row>
        ) : null}

        {showPlate && card.vehicle?.plate ? (
          <Row icon={<RectangleEllipsis className="h-4 w-4" />}>
            <span>{card.vehicle.plate}</span>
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

        {showCustomer && card.customer?.name ? (
          <Row icon={<User className="h-4 w-4" />}>
            <span>{card.customer.name}</span>
          </Row>
        ) : null}

        {showCustomerPhone && card.customer?.phone ? (
          <Row icon={<Phone className="h-4 w-4" />}>
            <span>{card.customer.phone}</span>
          </Row>
        ) : null}

        {showCreatedAt && createdAtLabel ? (
          <Row icon={<Timer className="h-4 w-4" />}>
            <span className="capitalize">{createdAtLabel}</span>
          </Row>
        ) : null}
      </div>

      {hasActionFooter ? (
        <footer className="border-t pt-2.5">
          <div className="flex items-center justify-end gap-2 text-muted-foreground">
            <CircleCheckBig className={cn('h-5 w-5', card.consentGiven ? 'text-emerald-600' : 'text-slate-400')} />
          </div>
        </footer>
      ) : null}
    </article>
  )
}
