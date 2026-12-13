import { useId, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Drawer,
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
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'
import {
  WORKFLOW_TAG_COLOR_FALLBACK,
  WORKFLOW_TAG_COLOR_MAP,
  WORKFLOW_TAG_COLORS,
} from '@/features/workflow/model/tag-colors'
import type { WorkflowTagColorKey } from '@/features/workflow/model/types'
import { getErrorMessage } from '@/shared/api/http-client'

function stopCardPropagation(event: { stopPropagation: () => void }) {
  event.stopPropagation()
}

function DeleteTagConfirmMenu({
  tag,
  disabled,
  large = false,
  onConfirm,
}: {
  tag: string
  disabled?: boolean
  /** X de 14 px para los chips `control`. */
  large?: boolean
  onConfirm: () => void | Promise<void>
}) {
  const { confirm } = useAppAlert()
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    if (isDeleting) return
    const shouldDelete = await confirm({
      tone: 'danger',
      title: 'Eliminar etiqueta',
      description: `¿Eliminar la etiqueta "${tag}"?`,
      confirmAction: { label: 'Eliminar', variant: 'destructive' },
    })
    if (!shouldDelete) return

    setError(null)
    setIsDeleting(true)
    try {
      await onConfirm()
    } catch (err) {
      setError(err ? getErrorMessage(err) : 'No se pudo eliminar la etiqueta')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled || isDeleting}
        className="relative inline-flex h-4 w-4 touch-manipulation items-center justify-center rounded-sm text-current/70 after:absolute after:-inset-[14px] hover:bg-foreground/5 lg:after:-inset-[7px] disabled:cursor-not-allowed disabled:opacity-50"
        onPointerDown={(event) => stopCardPropagation(event)}
        onTouchStart={(event) => stopCardPropagation(event)}
        onClick={(event) => {
          stopCardPropagation(event)
          void handleDelete()
        }}
        aria-label={`Eliminar etiqueta ${tag}`}
      >
        <X className={large ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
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
  size = 'chip',
}: {
  tag: string
  colorKey?: WorkflowTagColorKey
  editable: boolean
  disabled?: boolean
  onRemove?: () => void | Promise<void>
  /** `chip`: pequeño (kanban). `control`: mismo alto y letra que los botones `sm` (cabecera de la OT). */
  size?: 'chip' | 'control'
}) {
  const resolvedColor = colorKey ?? WORKFLOW_TAG_COLOR_FALLBACK
  const color = WORKFLOW_TAG_COLOR_MAP[resolvedColor]

  return (
    <span
      className={cn(
        size === 'control'
          ? 'inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-control border px-3 text-xs font-medium lg:h-[30px]'
          : 'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium md:h-auto md:py-1 md:text-xs',
        color.chipClassName,
      )}
    >
      <span>{tag}</span>
      {editable ? (
        <DeleteTagConfirmMenu tag={tag} disabled={disabled} large={size === 'control'} onConfirm={() => onRemove?.()} />
      ) : null}
    </span>
  )
}

export function AddTagMenu({
  disabled,
  onAdd,
  label = 'Nueva etiqueta',
  size = 'chip',
}: {
  disabled?: boolean
  onAdd: (payload: { tag: string; colorKey: WorkflowTagColorKey }) => void | Promise<void>
  label?: string
  /** `chip`: pequeño, junto a los tags (kanban). `control`: igual que los botones `sm` (cabecera de la OT). */
  size?: 'chip' | 'control'
}) {
  const isMobile = useIsMobile()
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [selectedColor, setSelectedColor] = useState<WorkflowTagColorKey>(WORKFLOW_TAG_COLOR_FALLBACK)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const guard = useDirtyGuard({
    open,
    onOpenChange: setOpen,
    isDirty: value.trim() !== '' || selectedColor !== WORKFLOW_TAG_COLOR_FALLBACK,
    onCancel: () => {
      setValue('')
      setSelectedColor(WORKFLOW_TAG_COLOR_FALLBACK)
      setError(null)
    },
  })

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
      setError(err ? getErrorMessage(err) : 'No se pudo añadir la etiqueta')
    } finally {
      setIsSaving(false)
    }
  }

  const trigger = (
    <button
      type="button"
      disabled={disabled}
      className={
        size === 'control'
          ? cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'gap-1.5 border-dashed border-primary/40 bg-primary/5 text-primary shadow-none hover:bg-primary/10 hover:text-primary active:bg-primary/15',
            )
          : 'relative inline-flex h-7 touch-manipulation items-center gap-1 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 text-[11px] font-medium text-primary after:absolute after:-inset-y-2 after:-inset-x-1 hover:bg-primary/10 active:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50 lg:h-[30px] lg:py-1 lg:text-xs lg:after:hidden'
      }
      onPointerDown={(event) => stopCardPropagation(event)}
      onTouchStart={(event) => stopCardPropagation(event)}
      onClick={(event) => stopCardPropagation(event)}
    >
      <Plus className={size === 'control' ? 'h-3.5 w-3.5' : 'h-3 w-3'} aria-hidden="true" />
      {label}
    </button>
  )

  const fields = (showPreview: boolean) => (
    <div className="space-y-4 md:space-y-3">
      <div className="space-y-1.5 md:space-y-1">
        <label htmlFor={inputId} className="text-sm font-semibold text-foreground md:text-xs">
          {showPreview ? 'Añadir etiqueta' : 'Nombre'}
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
                  'flex h-11 items-center justify-center rounded-md border bg-background transition lg:h-[30px]',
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
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Vista previa</p>
          <TagChip tag={value.trim() || 'Nueva etiqueta'} colorKey={selectedColor} editable={false} />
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
          showHandle={false}
          onRequestClose={guard.requestClose}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <DrawerHeader className="shrink-0">
            <DrawerTitle>Añadir etiqueta</DrawerTitle>
            <DrawerDescription>Escribe el nombre y selecciona un color.</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {fields(false)}
          </div>
          <DrawerFooter>
            <Button type="button" variant="outline" onClick={guard.requestClose}>
              Cancelar
            </Button>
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
