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
import { cn } from '@/lib/utils'

export function FormModal({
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('max-h-[92vh] overflow-hidden p-0', maxWidthClassName)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        <div className="max-h-[calc(92vh-160px)] overflow-y-auto px-6 py-5">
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
