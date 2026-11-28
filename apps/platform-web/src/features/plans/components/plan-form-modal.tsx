import { useState, type FormEvent } from 'react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { FeatureCheckboxes } from '@/features/plans/components/feature-checkboxes'
import { LIMIT_MAX, PLAN_CODE_PATTERN, type Plan, type PlanCreateInput, type PlanEditInput } from '@/features/plans/model/types'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

function parseLimit(text: string): number | null | 'invalid' {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (!/^\d+$/.test(trimmed)) return 'invalid'
  const value = Number(trimmed)
  return value >= 1 && value <= LIMIT_MAX ? value : 'invalid'
}

const LIMIT_HINT = 'Vacío = sin límite. Entre 1 y 1.000.000. Se aplican desde la siguiente versión.'

/** Crea un plan o, si se pasa `plan`, lo edita (el código no se puede cambiar). */
export function PlanFormModal({
  plan,
  onClose,
  isSubmitting,
  errorMessage,
  onCreate,
  onEdit,
}: {
  plan?: Plan
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onCreate: (input: PlanCreateInput) => void
  onEdit: (input: PlanEditInput) => void
}) {
  const [code, setCode] = useState('')
  const [name, setName] = useState(plan?.name ?? '')
  const [features, setFeatures] = useState<string[]>(plan?.features ?? [])
  const [maxUsers, setMaxUsers] = useState(plan?.maxUsers != null ? String(plan.maxUsers) : '')
  const [maxTenants, setMaxTenants] = useState(plan?.maxTenants != null ? String(plan.maxTenants) : '')
  const [isDefault, setIsDefault] = useState(plan?.isDefault ?? false)

  const users = parseLimit(maxUsers)
  const tenants = parseLimit(maxTenants)
  const codeValue = code.trim().toUpperCase()
  const valid =
    name.trim().length >= 1 &&
    name.trim().length <= 80 &&
    users !== 'invalid' &&
    tenants !== 'invalid' &&
    (plan || PLAN_CODE_PATTERN.test(codeValue))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (users === 'invalid' || tenants === 'invalid') return
    if (plan) {
      onEdit({ name: name.trim(), features, maxUsers: users, maxTenants: tenants, isDefault })
    } else {
      onCreate({
        code: codeValue,
        name: name.trim(),
        features,
        ...(users !== null ? { maxUsers: users } : {}),
        ...(tenants !== null ? { maxTenants: tenants } : {}),
        isDefault,
      })
    }
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={plan ? 'Editar plan' : 'Nuevo plan'}
      description="Se pedirá el código de verificación y quedará registrado en la auditoría."
      formId="plan-form"
      submitLabel={plan ? 'Guardar plan' : 'Crear plan'}
      submittingLabel="Guardando…"
      isSubmitting={isSubmitting}
      submitDisabled={!valid}
      errorMessage={errorMessage}
    >
      <form id="plan-form" onSubmit={handleSubmit} className="space-y-4">
        {plan ? (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Código</p>
            <p className="break-words text-sm">{plan.code}</p>
            <p className="text-xs text-muted-foreground">El código no se puede cambiar.</p>
          </div>
        ) : (
          <FormField
            id="plan-code"
            label="Código"
            required
            maxLength={32}
            autoComplete="off"
            hint="De 2 a 32 caracteres: letras, números y guion bajo. Se guarda en mayúsculas."
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        )}
        <FormField id="plan-name" label="Nombre" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <FeatureCheckboxes idPrefix="plan-feature" value={features} onChange={setFeatures} />
        <FormField
          id="plan-max-users"
          label="Máximo de usuarios"
          hint={LIMIT_HINT}
          inputMode="numeric"
          value={maxUsers}
          onChange={(event) => setMaxUsers(event.target.value)}
        />
        <FormField
          id="plan-max-tenants"
          label="Máximo de talleres"
          hint={LIMIT_HINT}
          inputMode="numeric"
          value={maxTenants}
          onChange={(event) => setMaxTenants(event.target.value)}
        />
        {users === 'invalid' || tenants === 'invalid' ? (
          <p className="text-xs text-destructive">Los límites deben ser números enteros entre 1 y 1.000.000, o quedar vacíos.</p>
        ) : null}
        <div className="flex min-h-11 items-center gap-3 lg:min-h-0">
          <Switch id="plan-default" checked={isDefault} onCheckedChange={setIsDefault} />
          <Label htmlFor="plan-default" className="text-sm font-normal">
            Plan predeterminado de las altas nuevas
          </Label>
        </div>
      </form>
    </FormModal>
  )
}
