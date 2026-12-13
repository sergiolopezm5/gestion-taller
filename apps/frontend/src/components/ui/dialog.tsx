import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogPortal = DialogPrimitive.Portal
const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]',
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  /** Escape y la X llaman aquí en vez de cerrar solos (p. ej. `useDirtyGuard().requestClose`). */
  onRequestClose?: () => void
  /** Pulsar fuera cierra. Solo para superficies de navegación, nunca para formularios. */
  closeOnOutside?: boolean
}

const DialogContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  (
    {
      className,
      children,
      onRequestClose,
      closeOnOutside = false,
      onPointerDownOutside,
      onInteractOutside,
      onEscapeKeyDown,
      ...props
    },
    ref,
  ) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed left-1/2 top-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-0 border bg-background shadow-xl duration-200 sm:w-full',
        'rounded-surface data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
        'max-h-[calc(100dvh-2rem)] overflow-y-auto',
        className,
      )}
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
      {(() => {
        const closeClassName =
          'absolute right-2 top-2 inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-control text-muted-foreground opacity-80 transition-colors hover:bg-accent hover:text-accent-foreground hover:opacity-100 active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:right-4 lg:top-4 lg:h-[30px] lg:w-[30px]'
        const closeContent = (
          <>
            <X className="h-4 w-4" />
            <span className="sr-only">Cerrar</span>
          </>
        )
        return onRequestClose ? (
          <button type="button" className={closeClassName} onClick={onRequestClose}>
            {closeContent}
          </button>
        ) : (
          <DialogPrimitive.Close className={closeClassName}>{closeContent}</DialogPrimitive.Close>
        )
      })()}
    </DialogPrimitive.Content>
  </DialogPortal>
  ),
)
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('border-b p-4 text-left', className)} {...props} />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse gap-2 border-t px-4 pb-[calc(1rem+var(--safe-area-bottom))] pt-4 sm:flex-row sm:items-center sm:justify-end lg:py-4',
      className,
    )}
    {...props}
  />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-xl font-semibold leading-none tracking-tight', className)} {...props} />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('mt-1 text-sm text-muted-foreground', className)} {...props} />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
