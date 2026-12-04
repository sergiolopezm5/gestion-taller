import { useState, type FormEvent } from 'react'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { ClientSelect } from '@/features/clients/components/client-select'
import { isValidUpdateWindow, type Instance } from '@/features/instances/model/types'
import { PlanSelect } from '@/features/plans/components/plan-select'
import { usePlanChoice } from '@/features/plans/hooks/use-plan-choice'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

export type InstanceFormMode = 'dedicated' | 'saas' | 'edit'

export type InstanceFormValues = {
  name: string
  clientId: string
  timezone: string
  updateDeadlineDays: number
  updateWindow: string
  /** Solo en la dedicada y solo si hay que enviarlo. */
  planId?: string
}

const TITLE: Record<InstanceFormMode, string> = {
  dedicated: 'Nueva instancia dedicada',
  saas: 'Crear la instancia SaaS',
  edit: 'Editar instancia',
}

const SUBMIT: Record<InstanceFormMode, string> = {
  dedicated: 'Crear instancia',
  saas: 'Crear instancia SaaS',
  edit: 'Guardar instancia',
}

export function InstanceFormModal({
  mode,
  instance,
  onClose,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  mode: InstanceFormMode
  instance?: Instance
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (values: InstanceFormValues) => void
}) {
  const [name, setName] = useState(instance?.name ?? '')
  const [clientId, setClientId] = useState('')
  const [timezone, setTimezone] = useState(instance?.timezone ?? 'Europe/Madrid')
  const [days, setDays] = useState(String(instance?.updateDeadlineDays ?? 7))
  const isOwner = useIsOwner()
  const plan = usePlanChoice(isOwner)
  const [window, setWindow] = useState(instance?.updateWindow ?? '03:00-05:00')

  const daysNumber = Number(days)
  const daysOk = Number.isInteger(daysNumber) && daysNumber >= 1 && daysNumber <= 60
  const windowOk = isValidUpdateWindow(window.trim())

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({
      name: name.trim(),
      clientId,
      timezone: timezone.trim(),
      updateDeadlineDays: daysNumber,
      updateWindow: window.trim(),
      ...(mode === 'dedicated' && plan.planId ? { planId: plan.planId } : {}),
    })
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={TITLE[mode]}
      description={
        mode === 'saas'
          ? 'Solo puede existir una instancia SaaS. Te pediremos el código de verificación.'
          : mode === 'dedicated'
            ? 'Se mostrará una sola vez el token con el que la instancia se registrará.'
            : undefined
      }
      formId="instance-form"
      submitLabel={SUBMIT[mode]}
      submittingLabel="Guardando…"
      isSubmitting={isSubmitting}
      submitDisabled={!name.trim() || !timezone.trim() || !daysOk || !windowOk || (mode === 'dedicated' && !clientId)}
      errorMessage={errorMessage}
    >
      <form id="instance-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField id="instance-name" label="Nombre" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        {mode === 'dedicated' ? <ClientSelect id="instance-client" value={clientId} onChange={setClientId} /> : null}
        {mode === 'dedicated' ? (
          <PlanSelect
            id="instance-plan"
            value={plan.value}
            onChange={plan.setValue}
            plans={plan.activePlans}
            defaultPlan={plan.defaultPlan}
            loading={plan.query.isPending}
            failed={plan.query.isError}
            isOwner={isOwner}
          />
        ) : null}
        <FormField
          id="instance-timezone"
          label="Zona horaria"
          hint="Nombre IANA, por ejemplo Europe/Madrid."
          required
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
        />
        <FormField
          id="instance-deadline"
          label="Plazo de actualización (días)"
          hint="Entre 1 y 60."
          type="number"
          inputMode="numeric"
          min={1}
          max={60}
          required
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
        <FormField
          id="instance-window"
          label="Ventana de actualización"
          hint="Formato HH:MM-HH:MM, con inicio y fin distintos. Por ejemplo 03:00-05:00."
          required
          value={window}
          onChange={(e) => setWindow(e.target.value)}
        />
      </form>
    </FormModal>
  )
}
