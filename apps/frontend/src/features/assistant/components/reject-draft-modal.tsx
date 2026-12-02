import { useState, type FormEvent } from 'react'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormModal } from '@/shared/ui/form-modal'

const MAX_REASON = 300

/** Rechazar un borrador con un motivo opcional (≤ 300) que verá quien lo envió. */
export function RejectDraftModal({
  open,
  submitting,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  submitting: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (reason: string | undefined) => void
}) {
  const [reason, setReason] = useState('')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit(reason.trim() || undefined)
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => {
        if (!next) setReason('')
        onOpenChange(next)
      }}
      title="Rechazar la orden"
      description="Quien la envió verá el motivo."
      formId="reject-draft-form"
      submitLabel="Rechazar"
      isSubmitting={submitting}
    >
      <form id="reject-draft-form" className="space-y-1.5" onSubmit={handleSubmit}>
        <Label htmlFor="reject-reason">Motivo (opcional)</Label>
        <Textarea
          id="reject-reason"
          value={reason}
          maxLength={MAX_REASON}
          rows={3}
          placeholder="Ejemplo: la cantidad no es correcta"
          onChange={(event) => setReason(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          {reason.length}/{MAX_REASON}
        </p>
      </form>
    </FormModal>
  )
}
