import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

const Sheet = DialogPrimitive.Root
const SheetTrigger = DialogPrimitive.Trigger
const SheetClose = DialogPrimitive.Close
const SheetPortal = DialogPrimitive.Portal

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=closed]:animate-out',
      className,
    )}
    {...props}
  />
))
SheetOverlay.displayName = DialogPrimitive.Overlay.displayName

type SheetContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  side?: 'top' | 'right' | 'bottom' | 'left'
  /** Escape y la X llaman aquí en vez de cerrar solos (p. ej. `useDirtyGuard().requestClose`). */
  onRequestClose?: () => void
  /** Pulsar fuera cierra. Solo para superficies de navegación, nunca para formularios. */
  closeOnOutside?: boolean
  /**
   * Foco al abrir. `content` (por defecto): el propio panel, sin enfocar ningún campo (en el móvil
   * enfocar un `<select>` lo despliega y un `<input>` abre el teclado). `first`: el primer enfocable.
   */
  initialFocus?: 'content' | 'first'
}

const sideClasses: Record<NonNullable<SheetContentProps['side']>, string> = {
  top: 'inset-x-0 top-0 border-b pt-[calc(1rem+var(--safe-area-top))]',
  right:
    'inset-y-0 right-0 h-[100dvh] w-4/5 border-l pb-[calc(1rem+var(--safe-area-bottom))] pt-[calc(1rem+var(--safe-area-top))] sm:max-w-sm md:py-4',
  bottom: 'inset-x-0 bottom-0 border-t pb-[calc(1rem+var(--safe-area-bottom))]',
  left:
    'inset-y-0 left-0 h-[100dvh] w-4/5 border-r pb-[calc(1rem+var(--safe-area-bottom))] pt-[calc(1rem+var(--safe-area-top))] sm:max-w-sm md:py-4',
}

const SheetContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, SheetContentProps>(
  (
    {
      side = 'right',
      className,
      children,
      onRequestClose,
      closeOnOutside = false,
      initialFocus = 'content',
      onOpenAutoFocus,
      onPointerDownOutside,
      onInteractOutside,
      onEscapeKeyDown,
      ...props
    },
    ref,
  ) => {
    const contentRef = React.useRef<React.ElementRef<typeof DialogPrimitive.Content> | null>(null)
    const setRefs = React.useCallback(
      (node: React.ElementRef<typeof DialogPrimitive.Content> | null) => {
        contentRef.current = node
        if (typeof ref === 'function') ref(node)
        else if (ref) ref.current = node
      },
      [ref],
    )
    const closeClassName =
      'absolute right-2 top-[calc(0.5rem+var(--safe-area-top))] inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-control opacity-70 transition-colors hover:bg-accent hover:opacity-100 active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none lg:right-4 lg:top-4 lg:h-[30px] lg:w-[30px]'
    const closeContent = (
      <>
        <X className="h-4 w-4" />
        <span className="sr-only">Cerrar</span>
      </>
    )
    return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Content
        ref={setRefs}
        className={cn(
          'fixed z-50 bg-background p-4 shadow-card transition ease-in-out',
          'data-[state=open]:animate-in data-[state=closed]:animate-out',
          sideClasses[side],
          className,
        )}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event)
          if (initialFocus === 'content' && !event.defaultPrevented) {
            // Radix deja el contenido con tabIndex=-1: el foco queda dentro del diálogo sin tocar ningún campo.
            event.preventDefault()
            contentRef.current?.focus({ preventScroll: true })
          }
        }}
        onPointerDownOutside={(event) => {
          onPointerDownOutside?.(event)
          if (!closeOnOutside) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          onInteractOutside?.(event)
          if (!closeOnOutside) event.preventDefault()
        }}
        onEscapeKeyDown={(event) => {
          onEscapeKeyDown?.(event)
          if (onRequestClose && !event.defaultPrevented) {
            event.preventDefault()
            onRequestClose()
          }
        }}
        {...props}
      >
        {children}
        {onRequestClose ? (
          <button type="button" className={closeClassName} onClick={onRequestClose}>
            {closeContent}
          </button>
        ) : (
          <DialogPrimitive.Close className={closeClassName}>{closeContent}</DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </SheetPortal>
    )
  },
)
SheetContent.displayName = DialogPrimitive.Content.displayName

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col space-y-2 text-left', className)} {...props} />
)

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-lg font-semibold text-foreground', className)} {...props} />
))
SheetTitle.displayName = DialogPrimitive.Title.displayName

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-sm text-muted-foreground', className)} {...props} />
))
SheetDescription.displayName = DialogPrimitive.Description.displayName

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
}
