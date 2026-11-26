import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SecretBlock } from '@/shared/ui/secret-block'

export function OneTimeSecretDialog({
  open,
  title,
  description,
  values,
  onClose,
}: {
  open: boolean
  title: string
  description: string
  values: string[]
  onClose: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="p-4">
          <SecretBlock values={values} />
        </div>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Ya lo he guardado
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
