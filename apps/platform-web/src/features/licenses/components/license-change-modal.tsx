import { useState, type FormEvent } from 'react'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import type { Plan } from '@/features/plans/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

/** Motivo obligatorio (y, si procede, elección de plan) para cualquier cambio de licencia. */
export function LicenseChangeModal({
  title,
  description,
  submitLabel,
  plans,
  initialPlanId,
  run,
  onClose,
}: {
  title: string
  description?: string
  submitLabel: string
  /** Si se pasa, se muestra el selector de plan; si no, solo el motivo. */
  plans?: Plan[]
  initialPlanId?: string
  run: (input: { planId: string | null; reason: string }) => Promise<unknown>
  onClose: () => void
}) {
  const [planId, setPlanId] = useState(initialPlanId ?? '')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  const reasonOk = reason.trim().length >= 3 && reason.trim().length <= 500
  const planOk = !plans || planId !== ''

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      await run({ planId: plans ? planId : null, reason: reason.trim() })
      onClose()
    } catch (err) {
      if (!(err instanceof ReauthCancelledError)) setError(getErrorMessage(err))
      setPending(false)
    }
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      description={description ?? 'Se pedirá el código de verificación y quedará registrado en la auditoría.'}
      formId="license-form"
      submitLabel={submitLabel}
      submittingLabel="Guardando…"
      isSubmitting={pending}
      submitDisabled={!reasonOk || !planOk}
      errorMessage={error}
    >
      <form id="license-form" onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        {plans ? (
          <div className="space-y-1.5">
            <Label htmlFor="license-plan">Plan</Label>
            <Select id="license-plan" required value={planId} onChange={(event) => setPlanId(event.target.value)}>
              <option value="">{plans.length === 0 ? 'No hay planes activos' : 'Elige un plan'}</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name} ({plan.code})
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <FormField
          id="license-reason"
          label="Motivo"
          required
          maxLength={500}
          hint="Entre 3 y 500 caracteres."
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </form>
    </FormModal>
  )
}
