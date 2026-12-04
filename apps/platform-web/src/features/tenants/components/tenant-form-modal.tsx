import { useState, type FormEvent } from 'react'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { ClientSelect } from '@/features/clients/components/client-select'
import type { TenantInput } from '@/features/tenants/model/types'
import { PlanSelect } from '@/features/plans/components/plan-select'
import { usePlanChoice } from '@/features/plans/hooks/use-plan-choice'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

/** Alta de un taller en la instancia SaaS, o cambio de nombre si se pasa `rename`. */
export function TenantFormModal({
  rename,
  onClose,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  rename?: { name: string }
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (input: TenantInput) => void
}) {
  const isOwner = useIsOwner()
  const plan = usePlanChoice(isOwner)
  const [name, setName] = useState(rename?.name ?? '')
  const [clientId, setClientId] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({ name: name.trim(), clientId, ownerEmail: ownerEmail.trim(), ...(plan.planId ? { planId: plan.planId } : {}) })
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={rename ? 'Cambiar nombre del taller' : 'Nuevo taller'}
      description={rename ? 'El correo del SUPERADMIN no se puede cambiar.' : 'Se mostrará una sola vez el código de activación para el SUPERADMIN.'}
      formId="tenant-form"
      submitLabel={rename ? 'Guardar nombre' : 'Crear taller'}
      submittingLabel="Guardando…"
      isSubmitting={isSubmitting}
      submitDisabled={!name.trim() || (!rename && (!clientId || !ownerEmail.trim()))}
      errorMessage={errorMessage}
    >
      <form id="tenant-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField id="tenant-name" label="Nombre del taller" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        {rename ? null : (
          <>
            <ClientSelect id="tenant-client" value={clientId} onChange={setClientId} />
            <PlanSelect
              id="tenant-plan"
              value={plan.value}
              onChange={plan.setValue}
              plans={plan.activePlans}
              defaultPlan={plan.defaultPlan}
              loading={plan.query.isPending}
              failed={plan.query.isError}
              isOwner={isOwner}
            />
            <FormField
              id="tenant-owner-email"
              label="Correo del SUPERADMIN"
              type="email"
              required
              maxLength={254}
              hint="Quien activará el taller con el código."
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
            />
          </>
        )}
      </form>
    </FormModal>
  )
}
