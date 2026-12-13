import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { useKeyboardInset } from '@/shared/hooks/use-keyboard-inset'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'

/**
 * Error del servidor que no pertenece a ningún campo: va arriba del cuerpo con scroll, anunciado
 * (`role="alert"`), y el cuerpo sube hasta él cuando aparece o cambia. Si además hay errores de
 * campo, `focusFirstError` lleva después al primero.
 */
function ModalErrorBanner({ message }: { message?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (message) ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [message])
  if (!message) return null
  return (
    <p
      ref={ref}
      role="alert"
      className="mb-3 rounded-control border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      {message}
    </p>
  )
}

export function ResponsiveModal({
  open,
  onOpenChange,
  title,
  description,
  formId,
  children,
  isSubmitting,
  submitDisabled,
  submitLabel = 'Guardar',
  cancelLabel = 'Cancelar',
  errorMessage,
  onCancel,
  maxWidthClassName,
  isDirty,
  secondaryAction,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  formId: string
  children: ReactNode
  isSubmitting?: boolean
  submitDisabled?: boolean
  submitLabel?: string
  cancelLabel?: string
  errorMessage?: string
  onCancel?: () => void
  maxWidthClassName?: string
  /** Fuerza el estado «con cambios» (selectores o controles que no emiten `input`/`change`). */
  isDirty?: boolean
  /** Acción destructiva a la izquierda del pie (p. ej. «Eliminar»). */
  secondaryAction?: { label: string; onClick: () => void; disabled?: boolean }
}) {
  const isMobile = useIsMobile()
  const keyboardInset = useKeyboardInset(open && isMobile)
  const { requestClose, dirtyProps } = useDirtyGuard({ open, onOpenChange, isDirty, onCancel })
  const secondaryButton = secondaryAction ? (
    <Button
      type="button"
      variant="ghost"
      className="mr-auto text-destructive hover:text-destructive"
      disabled={Boolean(secondaryAction.disabled || isSubmitting)}
      onClick={secondaryAction.onClick}
    >
      {secondaryAction.label}
    </Button>
  ) : null

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        // El documento ya no hace scroll (D-316): sin el `position: fixed` que vaul pone en el body
        // en Safari ni su recolocación del teclado; el alto del teclado lo lleva `useKeyboardInset`.
        repositionInputs={false}
        noBodyStyles
      >
        <DrawerContent
          showHandle={false}
          onRequestClose={requestClose}
          style={{
            bottom: keyboardInset,
            maxHeight: `calc(100dvh - var(--safe-area-top) - ${keyboardInset}px)`,
          }}
        >
          <DrawerHeader className="relative shrink-0 pr-16">
            <DrawerTitle>{title}</DrawerTitle>
            {description ? <DrawerDescription>{description}</DrawerDescription> : null}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="absolute right-2 top-1 h-11 w-11"
              onClick={requestClose}
            >
              <X className="h-5 w-5" />
              <span className="sr-only">Cerrar</span>
            </Button>
          </DrawerHeader>

          <div
            {...dirtyProps}
            className="min-h-0 flex-1 overscroll-contain overflow-y-auto p-4 [-webkit-overflow-scrolling:touch]"
          >
            <ModalErrorBanner message={errorMessage} />
            {children}
          </div>

          <DrawerFooter>
            {secondaryButton}
            <Button type="button" variant="outline" onClick={requestClose}>
              {cancelLabel}
            </Button>
            <Button type="submit" form={formId} disabled={Boolean(isSubmitting || submitDisabled)}>
              {isSubmitting ? 'Guardando...' : submitLabel}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onRequestClose={requestClose}
        className={cn('max-h-[92vh] overflow-hidden p-0', maxWidthClassName)}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        <div {...dirtyProps} className="max-h-[calc(92vh-160px)] overflow-y-auto p-4">
          <ModalErrorBanner message={errorMessage} />
          {children}
        </div>

        <DialogFooter>
          {secondaryButton}
          <Button type="button" variant="outline" onClick={requestClose}>
            {cancelLabel}
          </Button>
          <Button type="submit" form={formId} disabled={Boolean(isSubmitting || submitDisabled)}>
            {isSubmitting ? 'Guardando...' : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
