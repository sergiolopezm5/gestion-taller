import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { useKeyboardInset } from '@/shared/hooks/use-keyboard-inset'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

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
}) {
  const isMobile = useIsMobile()
  const keyboardInset = useKeyboardInset(open && isMobile)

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
          style={{
            bottom: keyboardInset,
            maxHeight: `calc(100dvh - var(--safe-area-top) - ${keyboardInset}px)`,
          }}
        >
          <DrawerHeader className="shrink-0">
            <DrawerTitle>{title}</DrawerTitle>
            {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          </DrawerHeader>

          <div className="min-h-0 flex-1 overscroll-contain overflow-y-auto p-4 [-webkit-overflow-scrolling:touch]">
            {children}
            {errorMessage ? <p className="mt-3 text-sm text-destructive">{errorMessage}</p> : null}
          </div>

          <DrawerFooter>
            <DrawerClose asChild>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onCancel?.()
                  onOpenChange(false)
                }}
              >
                {cancelLabel}
              </Button>
            </DrawerClose>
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
      <DialogContent className={cn('max-h-[92vh] overflow-hidden p-0', maxWidthClassName)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        <div className="max-h-[calc(92vh-160px)] overflow-y-auto p-4">
          {children}
          {errorMessage ? <p className="mt-3 text-sm text-destructive">{errorMessage}</p> : null}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onCancel?.()
                onOpenChange(false)
              }}
            >
              {cancelLabel}
            </Button>
          </DialogClose>
          <Button type="submit" form={formId} disabled={Boolean(isSubmitting || submitDisabled)}>
            {isSubmitting ? 'Guardando...' : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
