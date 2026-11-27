import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { useInstanceMutations } from '@/features/instances/hooks/use-instances'
import type { Instance } from '@/features/instances/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { DetailList } from '@/shared/ui/detail-list'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'
import { OneTimeSecretDialog } from '@/shared/ui/one-time-secret-dialog'

type KeyAction = 'rotate' | 'revoke'

/**
 * Clave de la instancia: estado (nunca hashes) y acciones del OWNER con TOTP reciente y motivo.
 * Sin clave, "Revocar" solo emite un token de registro: el botón se llama así.
 */
export function InstanceKeySection({ instance, isOwner }: { instance: Instance; isOwner: boolean }) {
  const { rotateKey, revoke } = useInstanceMutations()
  const [action, setAction] = useState<KeyAction | null>(null)
  const [token, setToken] = useState<string | null>(null)

  const hasKey = Boolean(instance.hasKey)
  const operable = instance.status !== 'DELETED' && instance.status !== 'PENDING_REGISTRATION'
  const canRotate = isOwner && operable && hasKey && !instance.keyRotationPending
  const canRevoke = isOwner && operable
  const revokeLabel = hasKey ? 'Revocar clave' : 'Emitir token de registro'

  const run = async (kind: KeyAction, input: { reason: string; confirmName?: string }) => {
    if (kind === 'rotate') {
      await rotateKey.mutateAsync({ id: instance.id, reason: input.reason })
      return
    }
    const result = await revoke.mutateAsync({ id: instance.id, ...input })
    setToken(result.secret)
    // El secreto solo vive en el estado local: se vacía la caché de la mutación.
    revoke.reset()
  }

  return (
    <section aria-labelledby="instance-key" className="space-y-3">
      <h2 id="instance-key" className="text-base font-semibold">
        Clave de la instancia
      </h2>
      <DetailList
        items={[
          { label: 'Clave', value: hasKey ? 'Con clave' : 'Sin clave' },
          {
            label: 'Rotación de clave',
            value: instance.keyRotationPending
              ? `Pendiente desde el ${formatDateTime(instance.keyRotationRequestedAt)}`
              : 'No pendiente',
          },
          { label: 'Token de registro', value: tokenText(instance) },
        ]}
      />
      {canRotate || canRevoke ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {canRotate ? (
              <Button type="button" variant="outline" disabled={rotateKey.isPending} onClick={() => setAction('rotate')}>
                Marcar rotación de clave
              </Button>
            ) : null}
            {canRevoke ? (
              <Button
                type="button"
                variant={hasKey ? 'destructive' : 'outline'}
                disabled={revoke.isPending}
                onClick={() => setAction('revoke')}
              >
                {revokeLabel}
              </Button>
            ) : null}
          </div>
          {!hasKey ? (
            <p className="text-sm text-muted-foreground">
              La instancia no tiene clave: se emitirá un token de registro nuevo para que vuelva a registrarse.
            </p>
          ) : null}
        </div>
      ) : null}

      {action ? (
        <KeyActionForm
          key={action}
          action={action}
          title={action === 'rotate' ? 'Marcar rotación de clave' : revokeLabel}
          description={
            action === 'rotate'
              ? 'La instancia cambiará su clave en el próximo latido. Se registrará en la auditoría.'
              : hasKey
                ? 'La clave deja de valer al momento y la instancia no podrá contactar hasta registrarse con el token nuevo, que se mostrará una sola vez.'
                : 'Se mostrará una sola vez el token de registro nuevo. El anterior, si lo había, deja de valer.'
          }
          submitLabel={action === 'rotate' ? 'Marcar rotación' : revokeLabel}
          danger={action === 'revoke' && hasKey}
          requireName={action === 'revoke' && instance.type === 'SAAS' ? instance.name : undefined}
          run={(input) => run(action, input)}
          onClose={() => setAction(null)}
        />
      ) : null}

      <OneTimeSecretDialog
        open={token !== null}
        title="Token de registro"
        description="Entrégalo a quien vaya a registrar la instancia. No volverá a mostrarse y caduca a las 72 horas."
        values={token ? [token] : []}
        onClose={() => setToken(null)}
      />
    </section>
  )
}

function KeyActionForm({
  action,
  title,
  description,
  submitLabel,
  danger,
  requireName,
  run,
  onClose,
}: {
  action: KeyAction
  title: string
  description: string
  submitLabel: string
  danger: boolean
  /** Nombre que hay que escribir para confirmar (instancia SaaS). */
  requireName?: string
  run: (input: { reason: string; confirmName?: string }) => Promise<void>
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  const reasonOk = reason.trim().length >= 3 && reason.trim().length <= 500
  const nameOk = requireName === undefined || confirmName === requireName
  const formId = `key-${action}-form`

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      await run({ reason: reason.trim(), ...(requireName !== undefined ? { confirmName } : {}) })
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
      description={description}
      formId={formId}
      submitLabel={submitLabel}
      submittingLabel="Enviando…"
      isSubmitting={pending}
      confirmVariant={danger ? 'destructive' : 'default'}
      submitDisabled={!reasonOk || !nameOk}
      errorMessage={error}
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        <FormField
          id={`${formId}-reason`}
          label="Motivo"
          required
          maxLength={500}
          hint="Entre 3 y 500 caracteres."
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {requireName !== undefined ? (
          <FormField
            id={`${formId}-confirm-name`}
            label="Escribe el nombre para confirmar"
            hint={`Debe coincidir exactamente con «${requireName}».`}
            autoComplete="off"
            value={confirmName}
            onChange={(event) => setConfirmName(event.target.value)}
          />
        ) : null}
      </form>
    </FormModal>
  )
}

function tokenText(instance: { hasRegistrationToken: boolean; registrationTokenExpiresAt: string | null }) {
  if (!instance.hasRegistrationToken) return 'Sin token vigente'
  const expires = instance.registrationTokenExpiresAt
  if (expires && new Date(expires).getTime() < Date.now()) return `Caducado el ${formatDateTime(expires)}`
  return `Vigente hasta el ${formatDateTime(expires)}`
}
