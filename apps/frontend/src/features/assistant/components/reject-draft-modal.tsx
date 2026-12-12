import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Form, TextFormField } from '@/components/ui/form'
import { ASSISTANT_LIMITS } from '@/features/assistant/model/limits'
import { rejectDraftFormSchema, type RejectDraftFormValues } from '@/features/assistant/model/reject-draft-form-schema'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'reject-draft-form'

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
  const form = useForm<RejectDraftFormValues>({
    resolver: zodResolver(rejectDraftFormSchema),
    defaultValues: { reason: '' },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  useEffect(() => {
    // Cada apertura empieza con el motivo vacío.
    if (open) form.reset({ reason: '' })
  }, [open, form])

  const submit = formSubmitHandler(form, (values) => onSubmit(values.reason.trim() || undefined))

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Rechazar la orden"
      description="Quien la envió verá el motivo."
      formId={FORM_ID}
      submitLabel="Rechazar"
      isSubmitting={submitting}
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate onSubmit={submit}>
          <TextFormField
            name="reason"
            label="Motivo (opcional)"
            multiline
            rows={3}
            max={ASSISTANT_LIMITS.MAX_REASON_LENGTH}
            placeholder="Ejemplo: la cantidad no es correcta"
            className="space-y-1.5"
          />
        </form>
      </Form>
    </FormModal>
  )
}
