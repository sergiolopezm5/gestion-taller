import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { InstanceAlertsSection } from '@/features/instances/components/instance-alerts-section'
import { InstanceFormModal, type InstanceFormValues } from '@/features/instances/components/instance-form-modal'
import { InstanceKeySection } from '@/features/instances/components/instance-key-section'
import { LicenseSection } from '@/features/licenses/components/license-section'
import { InstanceStatusSection } from '@/features/instances/components/instance-status-section'
import { useInstance, useInstanceMutations } from '@/features/instances/hooks/use-instances'
import { INSTANCE_STATUS, INSTANCE_TYPE_LABEL } from '@/features/instances/model/types'
import { TenantsSection } from '@/features/tenants/components/tenants-section'
import { TENANT_STATUS, type ManagedTenantStatus } from '@/features/tenants/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { DetailList } from '@/shared/ui/detail-list'
import { LifecycleActions } from '@/shared/ui/lifecycle-actions'
import { OneTimeSecretDialog } from '@/shared/ui/one-time-secret-dialog'
import { PageContainer } from '@/shared/ui/page-container'
import { QueryBoundary } from '@/shared/ui/query-states'
import { StatusBadge } from '@/shared/ui/status-badge'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export function InstanceDetailPage() {
  const { id = '' } = useParams()
  const isOwner = useIsOwner()
  const { alert, confirm } = useAppAlert()
  const query = useInstance(id)
  const { update, regenerateToken, transition } = useInstanceMutations()
  const [editing, setEditing] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const instance = query.data

  const onUpdate = async (values: InstanceFormValues) => {
    try {
      await update.mutateAsync({
        id,
        data: {
          name: values.name,
          timezone: values.timezone,
          updateDeadlineDays: values.updateDeadlineDays,
          updateWindow: values.updateWindow,
        },
      })
      setEditing(false)
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  const onRegenerate = async () => {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Generar un token de registro nuevo',
      description: 'El token anterior dejará de funcionar. El nuevo se mostrará una sola vez.',
      confirmAction: { label: 'Generar token', variant: 'default' },
    })
    if (!accepted) return
    try {
      const result = await regenerateToken.mutateAsync(id)
      setToken(result.secret)
      // El secreto solo vive en el estado local: se vacía la caché de la mutación.
      regenerateToken.reset()
    } catch (error) {
      if (error instanceof ReauthCancelledError) return
      await alert({ tone: 'danger', title: 'No se ha podido generar el token', description: getErrorMessage(error) })
    }
  }

  return (
    <PageContainer className="space-y-4">
      <Link to="/instancias" className="text-sm text-primary hover:underline">
        ← Instancias
      </Link>
      <QueryBoundary query={query}>
        {instance ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-xl font-semibold tracking-tight">{instance.name}</h1>
              <StatusBadge meta={INSTANCE_STATUS[instance.status]} />
            </div>

            <div className="flex flex-wrap gap-2">
              {instance.status !== 'DELETED' ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    update.reset()
                    setEditing(true)
                  }}
                >
                  Editar
                </Button>
              ) : null}
              {instance.type === 'DEDICATED' && instance.status === 'PENDING_REGISTRATION' ? (
                <Button type="button" variant="outline" disabled={regenerateToken.isPending} onClick={() => void onRegenerate()}>
                  Regenerar token de registro
                </Button>
              ) : null}
              <LifecycleActions
                status={instance.status}
                noun="instancia"
                name={instance.name}
                isOwner={isOwner}
                requireName={instance.type === 'SAAS'}
                deleteWarning={
                  instance.type === 'SAAS'
                    ? 'Es la instancia SaaS: se dará de baja con todos sus talleres. No se puede deshacer.'
                    : 'Se dará de baja con todos sus talleres y se invalidarán sus secretos. No se puede deshacer.'
                }
                busy={transition.isPending}
                run={(action, input) => transition.mutateAsync({ id, action, ...input })}
              />
            </div>

            <DetailList
              items={[
                { label: 'Tipo', value: INSTANCE_TYPE_LABEL[instance.type] },
                { label: 'Cliente', value: instance.client ? (
                  <Link to={`/clientes/${instance.client.id}`} className="text-primary hover:underline">
                    {instance.client.name}
                  </Link>
                ) : null },
                { label: 'Zona horaria', value: instance.timezone },
                { label: 'Plazo de actualización', value: `${instance.updateDeadlineDays} días` },
                { label: 'Ventana de actualización', value: instance.updateWindow },
                { label: 'Alta', value: formatDateTime(instance.createdAt) },
                ...(instance.statusReason
                  ? [{ label: 'Motivo del último cambio de estado', value: instance.statusReason }]
                  : []),
              ]}
            />

            <InstanceStatusSection instance={instance} />
            <InstanceAlertsSection instanceId={instance.id} openCount={instance.openAlerts ?? 0} />
            <InstanceKeySection instance={instance} isOwner={isOwner} />
            {instance.type === 'DEDICATED' ? <LicenseSection target={{ kind: 'instance', instanceId: instance.id }} /> : null}
            <TenantCounts counts={instance.tenantCounts} />
            <TenantsSection
              instanceId={instance.id}
              instanceType={instance.type}
              instanceClient={instance.client ?? null}
              canCreate={instance.type === 'SAAS' && (instance.status === 'ACTIVE' || instance.status === 'PENDING_REGISTRATION')}
            />

            {editing ? (
              <InstanceFormModal
                mode="edit"
                instance={instance}
                onClose={() => setEditing(false)}
                isSubmitting={update.isPending}
                errorMessage={update.isError ? getErrorMessage(update.error) : undefined}
                onSubmit={(values) => void onUpdate(values)}
              />
            ) : null}
          </>
        ) : null}
      </QueryBoundary>
      <OneTimeSecretDialog
        open={token !== null}
        title="Token de registro"
        description="Entrégalo al técnico que instalará la instancia. No volverá a mostrarse y caduca a las 72 horas."
        values={token ? [token] : []}
        onClose={() => setToken(null)}
      />
    </PageContainer>
  )
}

/** Recuento de talleres de la instancia por estado (solo los estados con alguno). */
function TenantCounts({ counts }: { counts?: Partial<Record<string, number>> }) {
  const statuses = (Object.keys(TENANT_STATUS) as ManagedTenantStatus[]).filter((status) => (counts?.[status] ?? 0) > 0)
  if (statuses.length === 0) return null
  return (
    <ul aria-label="Talleres por estado" className="flex flex-wrap gap-3">
      {statuses.map((status) => (
        <li key={status} className="flex items-center gap-1.5 text-sm">
          <StatusBadge meta={TENANT_STATUS[status]} />
          <span className="font-semibold tabular-nums">{counts?.[status]}</span>
        </li>
      ))}
    </ul>
  )
}
