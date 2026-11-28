import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { Button } from '@/components/ui/button'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { ClientSelect } from '@/features/clients/components/client-select'
import { PlanSelect } from '@/features/plans/components/plan-select'
import { usePlanChoice } from '@/features/plans/hooks/use-plan-choice'
import { useTenantList, useTenantMutations } from '@/features/tenants/hooks/use-tenants'
import type { ManagedTenant } from '@/features/tenants/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

const PAGE_SIZE = 100

/**
 * Talleres que la instancia adoptó al registrarse (`ADOPTED`): el equipo les pone nombre y cliente
 * y pasan a `ACTIVE`. En una dedicada el cliente es el de la instancia; en la SaaS se elige.
 */
export function AdoptedTenantsBlock({
  instanceId,
  instanceType,
  instanceClient,
}: {
  instanceId: string
  instanceType: 'SAAS' | 'DEDICATED'
  instanceClient: { id: string; name: string } | null
}) {
  const query = useTenantList(instanceId, { status: 'ADOPTED', page: 1, pageSize: PAGE_SIZE })
  const [assigning, setAssigning] = useState<ManagedTenant | null>(null)
  const items = query.data?.items ?? []
  if (items.length === 0) return null

  return (
    <div className="space-y-2 rounded-surface border border-warning/40 bg-warning/5 p-4" aria-labelledby="adopted-tenants">
      <h3 id="adopted-tenants" className="text-sm font-semibold">
        Por asignar ({query.data?.total ?? items.length})
      </h3>
      <p className="text-sm text-muted-foreground">
        La instancia trajo estos talleres al registrarse. Su nombre es un marcador hasta que les pongas nombre y cliente.
      </p>
      <ul className="space-y-2">
        {items.map((tenant) => (
          <li
            key={tenant.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-surface border bg-card p-3 shadow-card"
          >
            <div className="min-w-0">
              <Link
                to={`/instancias/${instanceId}/talleres/${tenant.id}`}
                className="break-words font-medium text-primary hover:underline"
              >
                {tenant.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                Adoptado el {formatDateTime(tenant.createdAt)}
                {typeof tenant.reportedActiveUsers === 'number' ? ` · ${tenant.reportedActiveUsers} usuarios activos` : ''}
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setAssigning(tenant)}>
              Asignar
            </Button>
          </li>
        ))}
      </ul>
      {assigning ? (
        <AssignTenantModal
          key={assigning.id}
          instanceId={instanceId}
          tenant={assigning}
          fixedClient={instanceType === 'DEDICATED' ? instanceClient : undefined}
          onClose={() => setAssigning(null)}
        />
      ) : null}
    </div>
  )
}

function AssignTenantModal({
  instanceId,
  tenant,
  fixedClient,
  onClose,
}: {
  instanceId: string
  tenant: ManagedTenant
  /** Dedicada: el cliente es el de la instancia y no se elige. `null` si la instancia no lo trae. */
  fixedClient?: { id: string; name: string } | null
  onClose: () => void
}) {
  const { assign } = useTenantMutations()
  const isOwner = useIsOwner()
  const plan = usePlanChoice(isOwner)
  const [name, setName] = useState('')
  const [clientId, setClientId] = useState(fixedClient?.id ?? '')
  const dedicated = fixedClient !== undefined

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await assign.mutateAsync({ instanceId, id: tenant.id, data: { name: name.trim(), clientId, ...(!dedicated && plan.planId ? { planId: plan.planId } : {}) } })
      onClose()
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Asignar taller"
      description={`Marcador actual: ${tenant.name}. Al asignarlo pasa a estar activo.`}
      formId="assign-tenant-form"
      submitLabel="Asignar"
      submittingLabel="Guardando…"
      isSubmitting={assign.isPending}
      submitDisabled={!name.trim() || name.trim().length > 120 || !clientId}
      errorMessage={assign.isError && !(assign.error instanceof ReauthCancelledError) ? getErrorMessage(assign.error) : undefined}
    >
      <form id="assign-tenant-form" onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        <FormField
          id="assign-tenant-name"
          label="Nombre del taller"
          required
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {dedicated ? (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Cliente</p>
            <p className="break-words text-sm">{fixedClient?.name ?? '—'}</p>
            <p className="text-xs text-muted-foreground">En una instalación dedicada el cliente es el de la instancia.</p>
          </div>
        ) : (
          <>
            <ClientSelect id="assign-tenant-client" value={clientId} onChange={setClientId} />
            <PlanSelect
              id="assign-tenant-plan"
              value={plan.value}
              onChange={plan.setValue}
              plans={plan.activePlans}
              defaultPlan={plan.defaultPlan}
              loading={plan.query.isPending}
              failed={plan.query.isError}
              isOwner={isOwner}
            />
          </>
        )}
      </form>
    </FormModal>
  )
}
