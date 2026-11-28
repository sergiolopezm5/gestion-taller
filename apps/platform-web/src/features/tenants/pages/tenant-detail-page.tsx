import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { LicenseSection } from '@/features/licenses/components/license-section'
import { enumLabel } from '@/features/instances/model/types'
import { TenantFormModal } from '@/features/tenants/components/tenant-form-modal'
import { useTenant, useTenantMutations } from '@/features/tenants/hooks/use-tenants'
import { FEATURE_LABEL, NO_OWNER_TEXT, TENANT_STATUS } from '@/features/tenants/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime, formatRelative } from '@/shared/lib/format'
import { DetailList } from '@/shared/ui/detail-list'
import { LifecycleActions } from '@/shared/ui/lifecycle-actions'
import { OneTimeSecretDialog } from '@/shared/ui/one-time-secret-dialog'
import { PageContainer } from '@/shared/ui/page-container'
import { QueryBoundary } from '@/shared/ui/query-states'
import { StatusBadge } from '@/shared/ui/status-badge'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export function TenantDetailPage() {
  const { id: instanceId = '', tid = '' } = useParams()
  const isOwner = useIsOwner()
  const { alert, confirm } = useAppAlert()
  const query = useTenant(instanceId, tid)
  const { rename, regenerateCode, transition } = useTenantMutations()
  const [editing, setEditing] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const tenant = query.data

  const onRename = async (name: string) => {
    try {
      await rename.mutateAsync({ instanceId, id: tid, name })
      setEditing(false)
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  const onRegenerate = async () => {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Generar un código de activación nuevo',
      description: 'El código anterior dejará de funcionar. El nuevo se mostrará una sola vez.',
      confirmAction: { label: 'Generar código', variant: 'default' },
    })
    if (!accepted) return
    try {
      const result = await regenerateCode.mutateAsync({ instanceId, id: tid })
      setCode(result.secret)
      // El secreto solo vive en el estado local: se vacía la caché de la mutación.
      regenerateCode.reset()
    } catch (error) {
      if (error instanceof ReauthCancelledError) return
      await alert({ tone: 'danger', title: 'No se ha podido generar el código', description: getErrorMessage(error) })
    }
  }

  return (
    <PageContainer className="space-y-4">
      <Link to={`/instancias/${instanceId}`} className="text-sm text-primary hover:underline">
        ← Instancia
      </Link>
      <QueryBoundary query={query}>
        {tenant ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-xl font-semibold tracking-tight">{tenant.name}</h1>
              <StatusBadge meta={TENANT_STATUS[tenant.status]} />
            </div>
            {tenant.status === 'ADOPTED' ? (
              <p className="text-sm text-muted-foreground">
                Taller adoptado al registrarse la instancia. El nombre es un marcador hasta que se asigne desde la ficha de la
                instancia, en «Por asignar».
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {tenant.status !== 'DELETED' ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    rename.reset()
                    setEditing(true)
                  }}
                >
                  Editar nombre
                </Button>
              ) : null}
              {isOwner && tenant.status === 'PENDING' && !tenant.ownerActivated ? (
                <Button type="button" variant="outline" disabled={regenerateCode.isPending} onClick={() => void onRegenerate()}>
                  Regenerar código de activación
                </Button>
              ) : null}
              <LifecycleActions
                status={tenant.status}
                noun="taller"
                name={tenant.name}
                isOwner={isOwner}
                busy={transition.isPending}
                run={(action, input) => transition.mutateAsync({ instanceId, id: tid, action, reason: input.reason })}
              />
            </div>

            <DetailList
              items={[
                {
                  label: 'Cliente',
                  value: tenant.client ? (
                    <Link to={`/clientes/${tenant.client.id}`} className="text-primary hover:underline">
                      {tenant.client.name}
                    </Link>
                  ) : null,
                },
                { label: 'Correo del SUPERADMIN', value: tenant.ownerEmail ?? NO_OWNER_TEXT },
                { label: 'SUPERADMIN activado', value: tenant.ownerActivated ? 'Sí' : 'No' },
                ...(tenant.status === 'ADOPTED' ? [] : [{ label: 'Código de activación', value: codeText(tenant) }]),
                {
                  label: 'Usuarios activos',
                  value:
                    typeof tenant.reportedActiveUsers === 'number'
                      ? `${tenant.reportedActiveUsers}${tenant.reportedAt ? ` (informado ${formatRelative(tenant.reportedAt)})` : ''}`
                      : 'Sin datos de la instancia',
                },
                {
                  label: 'Features en uso',
                  value:
                    Array.isArray(tenant.reportedFeatures) && tenant.reportedFeatures.length > 0
                    ? tenant.reportedFeatures.map((feature) => enumLabel(FEATURE_LABEL, feature)).join(', ')
                    : 'Ninguna informada',
                },
                { label: 'Referencia', value: tenant.platformRef },
                { label: 'Alta', value: formatDateTime(tenant.createdAt) },
                ...(tenant.statusReason ? [{ label: 'Motivo del último cambio de estado', value: tenant.statusReason }] : []),
              ]}
            />

            <LicenseSection target={{ kind: 'tenant', instanceId, tenantId: tid }} />

            {editing ? (
              <TenantFormModal
                rename={{ name: tenant.name }}
                onClose={() => setEditing(false)}
                isSubmitting={rename.isPending}
                errorMessage={rename.isError ? getErrorMessage(rename.error) : undefined}
                onSubmit={(input) => void onRename(input.name)}
              />
            ) : null}
          </>
        ) : null}
      </QueryBoundary>
      <OneTimeSecretDialog
        open={code !== null}
        title="Código de activación"
        description="Entrégalo a la persona SUPERADMIN del taller. No volverá a mostrarse y caduca a los 7 días."
        values={code ? [code] : []}
        onClose={() => setCode(null)}
      />
    </PageContainer>
  )
}

function codeText(tenant: { hasActivationCode: boolean; activationCodeExpiresAt: string | null; ownerActivated: boolean }) {
  if (tenant.ownerActivated) return 'Ya utilizado'
  if (!tenant.hasActivationCode) return 'Sin código vigente'
  const expires = tenant.activationCodeExpiresAt
  if (expires && new Date(expires).getTime() < Date.now()) return `Caducado el ${formatDateTime(expires)}`
  return `Vigente hasta el ${formatDateTime(expires)}`
}
