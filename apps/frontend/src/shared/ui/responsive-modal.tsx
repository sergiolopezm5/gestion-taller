import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { FORM_CLIENT_ERROR_EVENT, type FormClientErrorDetail } from '@/shared/forms/describe-errors'
import { FormErrorBoundary } from '@/shared/ui/form-error-boundary'
import { registerOpenForm } from '@/shared/forms/open-forms'
import { DraftRestoredNotice, type DraftModalState } from '@/shared/ui/draft-restored-notice'
import { ModalNavigationGuard } from '@/shared/ui/modal-navigation-guard'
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
  guardNavigation,
  draft,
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
  /**
   * Con cambios, el gesto atrás o salir de la pantalla piden confirmación (T-0079). Para formularios
   * largos (nueva OT, recibir vehículo); no bloquea la ida al login.
   */
  guardNavigation?: boolean
  /**
   * Borrador autoguardado del formulario (T-0080, `useFormDraft`). Pinta el aviso «Recuperado el
   * borrador», borra el borrador al descartar con confirmación y hace que salir de la pantalla lo
   * guarde en vez de descartarlo (D-441).
   */
  draft?: DraftModalState
}) {
  // Drawer o Dialog se decide al abrir y no cambia mientras siga abierto: girar el móvil o cruzar
  // los 767 px volvería a montar los hijos y vaciaría el formulario (T-0079).
  const liveIsMobile = useIsMobile()
  const [isMobile, setIsMobile] = useState(liveIsMobile)
  if (!open && isMobile !== liveIsMobile) setIsMobile(liveIsMobile)
  const keyboardInset = useKeyboardInset(open && isMobile)
  const draftRef = useRef(draft)
  useEffect(() => {
    draftRef.current = draft
  })
  const hasDraft = Boolean(draft)
  const cancelAndDiscard = useCallback(() => {
    draftRef.current?.clear()
    onCancel?.()
  }, [onCancel])
  const { requestClose, dirtyProps, isDirty: dirty } = useDirtyGuard({
    open,
    onOpenChange,
    isDirty,
    onCancel: cancelAndDiscard,
  })

  // «Actualizar» y los avisos push consultan los formularios con cambios (D-444).
  const registered = open && dirty
  useEffect(() => {
    if (!registered) return
    return registerOpenForm(hasDraft ? { flush: () => draftRef.current?.flush() } : {})
  }, [registered, hasDraft])

  // Errores de validación sin campo que enfocar: los avisa `formSubmitHandler` con un evento DOM.
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const [clientError, setClientError] = useState<string>()
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    setClientError(undefined)
  }
  useEffect(() => {
    if (!body) return
    const handler = (event: Event) => setClientError((event as CustomEvent<FormClientErrorDetail>).detail?.message)
    body.addEventListener(FORM_CLIENT_ERROR_EVENT, handler)
    return () => body.removeEventListener(FORM_CLIENT_ERROR_EVENT, handler)
  }, [body])
  const bannerMessage = errorMessage ?? clientError
  const guardDraft = useMemo(() => (hasDraft ? { flush: () => draftRef.current?.flush() } : undefined), [hasDraft])
  const navigationGuard = open && guardNavigation && dirty ? <ModalNavigationGuard draft={guardDraft} /> : null
  const draftNotice = draft ? <DraftRestoredNotice draft={draft} /> : null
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
      <>
        {navigationGuard}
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
              ref={setBody}
              {...dirtyProps}
              className="min-h-0 flex-1 overscroll-contain overflow-y-auto p-4 [-webkit-overflow-scrolling:touch]"
            >
              {draftNotice}
              <ModalErrorBanner message={bannerMessage} />
              <FormErrorBoundary>{children}</FormErrorBoundary>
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
      </>
    )
  }

  return (
    <>
      {navigationGuard}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          onRequestClose={requestClose}
          className={cn('max-h-[92vh] overflow-hidden p-0', maxWidthClassName)}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>

          <div ref={setBody} {...dirtyProps} className="max-h-[calc(92vh-160px)] overflow-y-auto p-4">
            {draftNotice}
            <ModalErrorBanner message={bannerMessage} />
            <FormErrorBoundary>{children}</FormErrorBoundary>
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
    </>
  )
}
