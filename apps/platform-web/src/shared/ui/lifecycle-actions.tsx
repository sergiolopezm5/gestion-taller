import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { getErrorMessage } from '@/shared/api/http-client'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

export type LifecycleAction = 'suspend' | 'reactivate' | 'delete'
export type LifecycleInput = { reason: string; confirmName?: string }

const COPY: Record<LifecycleAction, { button: string; title: string; danger: boolean }> = {
  suspend: { button: 'Suspender', title: 'Suspender', danger: true },
  reactivate: { button: 'Reactivar', title: 'Reactivar', danger: false },
  delete: { button: 'Dar de baja', title: 'Dar de baja', danger: true },
}

/**
 * Suspender, reactivar y dar de baja con motivo obligatorio. Solo se pinta para
 * OWNER (la API lo exige igualmente). Con `confirmName` pide escribir el nombre.
 */
export function LifecycleActions({
  status,
  noun,
  name,
  isOwner,
  suspendable = true,
  requireName = false,
  deleteWarning,
  busy,
  run,
}: {
  status: string
  noun: string
  name: string
  isOwner: boolean
  suspendable?: boolean
  requireName?: boolean
  deleteWarning?: string
  busy?: boolean
  run: (action: LifecycleAction, input: LifecycleInput) => Promise<unknown>
}) {
  const [action, setAction] = useState<LifecycleAction | null>(null)
  if (!isOwner || status === 'DELETED') return null

  const available: LifecycleAction[] = []
  if (suspendable && status === 'SUSPENDED') available.push('reactivate')
  if (suspendable && status === 'ACTIVE') available.push('suspend')
  available.push('delete')

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {available.map((item) => (
          <Button
            key={item}
            type="button"
            variant={COPY[item].danger ? 'destructive' : 'outline'}
            disabled={busy}
            onClick={() => setAction(item)}
          >
            {COPY[item].button}
          </Button>
        ))}
      </div>
      {action ? (
        <LifecycleForm
          key={action}
          action={action}
          noun={noun}
          name={name}
          requireName={requireName && action !== 'reactivate'}
          warning={action === 'delete' ? deleteWarning : undefined}
          run={run}
          onClose={() => setAction(null)}
        />
      ) : null}
    </>
  )
}

function LifecycleForm({
  action,
  noun,
  name,
  requireName,
  warning,
  run,
  onClose,
}: {
  action: LifecycleAction
  noun: string
  name: string
  requireName: boolean
  warning?: string
  run: (action: LifecycleAction, input: LifecycleInput) => Promise<unknown>
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const copy = COPY[action]

  const reasonOk = reason.trim().length >= 3 && reason.trim().length <= 500
  const nameOk = !requireName || confirmName === name

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      await run(action, { reason: reason.trim(), ...(requireName ? { confirmName } : {}) })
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
      title={`${copy.title} ${noun}`}
      description={warning ?? `Se registrará en la auditoría. Elemento: ${name}.`}
      formId="lifecycle-form"
      submitLabel={copy.button}
      submittingLabel="Enviando…"
      isSubmitting={pending}
      confirmVariant={copy.danger ? 'destructive' : 'default'}
      submitDisabled={!reasonOk || !nameOk}
      errorMessage={error}
    >
      <form id="lifecycle-form" onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        <FormField
          id="lifecycle-reason"
          label="Motivo"
          required
          maxLength={500}
          hint="Entre 3 y 500 caracteres."
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {requireName ? (
          <FormField
            id="lifecycle-confirm-name"
            label="Escribe el nombre para confirmar"
            hint={`Debe coincidir exactamente con «${name}».`}
            autoComplete="off"
            value={confirmName}
            onChange={(event) => setConfirmName(event.target.value)}
          />
        ) : null}
      </form>
    </FormModal>
  )
}
