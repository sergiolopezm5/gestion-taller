import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { LicenseChangeModal } from '@/features/licenses/components/license-change-modal'
import { useLicense, useLicenseMutation } from '@/features/licenses/hooks/use-license'
import {
  SOURCE_LABEL,
  TENANT_USES_INSTANCE_LICENSE,
  type LicenseTarget,
  type LicenseView,
} from '@/features/licenses/model/types'
import { usePlanList } from '@/features/plans/hooks/use-plans'
import { featureLabel } from '@/features/plans/model/types'
import { QueryBoundary } from '@/shared/ui/query-states'
import { StatusBadge } from '@/shared/ui/status-badge'

type Mode = 'inherit' | 'on' | 'off'
type Dialog = { type: 'create' } | { type: 'plan' } | { type: 'override'; feature: string; mode: Mode }

const MODE_BUTTON: Record<Mode, string> = { inherit: 'Heredar', on: 'Activar', off: 'Desactivar' }

const NO_LICENSE_TEXT: Record<LicenseTarget['kind'], string> = {
  tenant: 'No cambia lo que ya tiene el taller mientras no exista licencia.',
  instance: 'La instancia arrancará en solo lectura cuando el agente esté activo.',
}

/** Licencia de una instancia dedicada o de un taller de la SaaS: plan, features efectivas y acciones del OWNER. */
export function LicenseSection({ target }: { target: LicenseTarget }) {
  const query = useLicense(target)
  return (
    <section aria-labelledby="license-heading" className="space-y-3">
      <h2 id="license-heading" className="text-base font-semibold">
        Licencia
      </h2>
      <QueryBoundary query={query}>{query.data ? <LicenseBody target={target} view={query.data} /> : null}</QueryBoundary>
    </section>
  )
}

function LicenseBody({ target, view }: { target: LicenseTarget; view: LicenseView }) {
  const isOwner = useIsOwner()
  const plansQuery = usePlanList()
  const mutation = useLicenseMutation()
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const { license } = view
  const activePlans = (plansQuery.data ?? []).filter((plan) => plan.active)
  const canEdit = isOwner && view.eligible

  if (!view.eligible && !license) {
    return (
      <div className="space-y-1 rounded-surface border bg-card p-4 text-sm shadow-card">
        <p>{view.ineligibleReason ?? 'Este elemento no admite licencia.'}</p>
        {target.kind === 'tenant' && view.ineligibleReason === TENANT_USES_INSTANCE_LICENSE ? (
          <Link to={`/instancias/${target.instanceId}`} className="text-primary hover:underline">
            Ver la licencia de la instancia
          </Link>
        ) : null}
      </div>
    )
  }

  const save = (planId: string, overrides: Record<string, boolean>) => (reason: string) =>
    mutation.mutateAsync({ target, data: { planId, featureOverrides: overrides, reason } })

  const current = license?.featureOverrides ?? {}

  const renderDialog = () => {
    if (!dialog) return null
    if (dialog.type === 'create') {
      const defaultPlan = activePlans.find((plan) => plan.isDefault)
      return (
        <LicenseChangeModal
          title="Crear licencia"
          submitLabel="Crear licencia"
          plans={activePlans}
          initialPlanId={defaultPlan?.id}
          run={({ planId, reason }) => save(planId ?? '', {})(reason)}
          onClose={() => setDialog(null)}
        />
      )
    }
    if (!license) return null
    if (dialog.type === 'plan') {
      return (
        <LicenseChangeModal
          title="Cambiar de plan"
          description="Se conservan las sobrescrituras de features. Se pedirá el código de verificación y quedará registrado en la auditoría."
          submitLabel="Cambiar plan"
          plans={activePlans.filter((plan) => plan.id !== license.plan.id)}
          run={({ planId, reason }) => save(planId ?? '', current)(reason)}
          onClose={() => setDialog(null)}
        />
      )
    }
    const { feature, mode } = dialog
    const next = { ...current }
    delete next[feature]
    if (mode !== 'inherit') next[feature] = mode === 'on'
    return (
      <LicenseChangeModal
        title={`${MODE_BUTTON[mode]} ${featureLabel(feature)}`}
        submitLabel={MODE_BUTTON[mode]}
        run={({ reason }) => save(license.plan.id, next)(reason)}
        onClose={() => setDialog(null)}
      />
    )
  }

  return (
    <div className="space-y-3">
      {!view.eligible && view.ineligibleReason ? (
        <p className="rounded-surface border bg-card p-3 text-sm text-muted-foreground">{view.ineligibleReason}</p>
      ) : null}

      {!license ? (
        <div className="space-y-2 rounded-surface border border-warning/40 bg-warning/5 p-4" role="status">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <StatusBadge meta={{ label: 'Sin licencia', tone: 'warning' }} />
          </div>
          <p className="text-sm text-muted-foreground">{NO_LICENSE_TEXT[target.kind]}</p>
          {canEdit ? (
            <Button type="button" onClick={() => { mutation.reset(); setDialog({ type: 'create' }) }}>
              Crear licencia
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3 rounded-surface border bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 break-words text-sm">
              <span className="text-muted-foreground">Plan: </span>
              <span className="font-medium">{license.plan.name}</span> ({license.plan.code})
              {license.plan.active ? null : <StatusBadge className="ml-2" meta={{ label: 'Plan inactivo', tone: 'neutral' }} />}
            </div>
            {canEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={() => { mutation.reset(); setDialog({ type: 'plan' }) }}>
                Cambiar de plan
              </Button>
            ) : null}
          </div>
          <ul aria-label="Features de la licencia" className="divide-y">
            {Object.entries(license.features).map(([feature, state]) => {
              const currentMode: Mode = Object.hasOwn(current, feature) ? (current[feature] ? 'on' : 'off') : 'inherit'
              const options = (['inherit', 'on', 'off'] as Mode[]).filter((mode) => mode !== currentMode)
              return (
                <li key={feature} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="break-words text-sm font-medium">{featureLabel(feature)}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <StatusBadge meta={state.value ? { label: 'Activa', tone: 'success' } : { label: 'Desactivada', tone: 'neutral' }} />
                      <span>{SOURCE_LABEL[state.source]}</span>
                    </div>
                  </div>
                  {canEdit ? (
                    <div className="flex flex-wrap gap-2" role="group" aria-label={`Sobrescribir ${featureLabel(feature)}`}>
                      {options.map((mode) => (
                        <Button
                          key={mode}
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`${MODE_BUTTON[mode]} ${featureLabel(feature)}`}
                          onClick={() => { mutation.reset(); setDialog({ type: 'override', feature, mode }) }}
                        >
                          {MODE_BUTTON[mode]}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {renderDialog()}
    </div>
  )
}
