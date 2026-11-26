import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { ClientFormModal } from '@/features/clients/components/client-form-modal'
import { useClient, useClientMutations } from '@/features/clients/hooks/use-clients'
import { CLIENT_STATUS } from '@/features/clients/model/types'
import { INSTANCE_STATUS, INSTANCE_TYPE_LABEL } from '@/features/instances/model/types'
import { TENANT_STATUS } from '@/features/tenants/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { DetailList } from '@/shared/ui/detail-list'
import { LifecycleActions } from '@/shared/ui/lifecycle-actions'
import { PageContainer } from '@/shared/ui/page-container'
import { QueryBoundary } from '@/shared/ui/query-states'
import { StatusBadge } from '@/shared/ui/status-badge'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export function ClientDetailPage() {
  const { id = '' } = useParams()
  const isOwner = useIsOwner()
  const { alert } = useAppAlert()
  const query = useClient(id)
  const { update, remove } = useClientMutations()
  const [editing, setEditing] = useState(false)
  const client = query.data

  const onUpdate = async (input: Parameters<typeof update.mutateAsync>[0]['data']) => {
    try {
      const saved = await update.mutateAsync({ id, data: input })
      setEditing(false)
      if (saved.duplicateTaxId) {
        await alert({
          tone: 'warning',
          title: 'Hay otro cliente con el mismo NIF/CIF',
          description: 'Los cambios se han guardado igualmente.',
        })
      }
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  return (
    <PageContainer className="space-y-4">
      <Link to="/clientes" className="text-sm text-primary hover:underline">
        ← Clientes
      </Link>
      <QueryBoundary query={query}>
        {client ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{client.name}</h1>
              <StatusBadge meta={CLIENT_STATUS[client.status]} />
            </div>

            <div className="flex flex-wrap gap-2">
              {client.status === 'ACTIVE' ? (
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
              <LifecycleActions
                status={client.status}
                noun="cliente"
                name={client.name}
                isOwner={isOwner}
                suspendable={false}
                deleteWarning="Solo se puede dar de baja si no tiene instancias ni talleres activos. La baja no se puede deshacer."
                busy={remove.isPending}
                run={(_action, input) => remove.mutateAsync({ id, reason: input.reason })}
              />
            </div>

            <DetailList
              items={[
                { label: 'NIF/CIF', value: client.taxId },
                { label: 'Persona de contacto', value: client.contactName },
                { label: 'Correo de contacto', value: client.contactEmail },
                { label: 'Teléfono de contacto', value: client.contactPhone },
                { label: 'Notas', value: client.notes },
                { label: 'Alta', value: formatDateTime(client.createdAt) },
                ...(client.status === 'DELETED'
                  ? [
                      { label: 'Baja', value: formatDateTime(client.deletedAt) },
                      { label: 'Motivo de la baja', value: client.statusReason },
                    ]
                  : []),
              ]}
            />

            <section aria-labelledby="client-instances" className="space-y-2">
              <h2 id="client-instances" className="text-base font-semibold">
                Instancias
              </h2>
              {(client.instances ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Este cliente no tiene instancias.</p>
              ) : (
                <ul className="space-y-2">
                  {(client.instances ?? []).map((instance) => (
                    <li key={instance.id} className="flex flex-wrap items-center gap-2 rounded-surface border bg-card p-3">
                      <Link to={`/instancias/${instance.id}`} className="text-primary hover:underline">
                        {instance.name}
                      </Link>
                      <span className="text-sm text-muted-foreground">{INSTANCE_TYPE_LABEL[instance.type]}</span>
                      <StatusBadge meta={INSTANCE_STATUS[instance.status]} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="client-tenants" className="space-y-2">
              <h2 id="client-tenants" className="text-base font-semibold">
                Talleres
              </h2>
              {(client.tenants ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Este cliente no tiene talleres.</p>
              ) : (
                <ul className="space-y-2">
                  {(client.tenants ?? []).map((tenant) => (
                    <li key={tenant.id} className="flex flex-wrap items-center gap-2 rounded-surface border bg-card p-3">
                      <Link
                        to={`/instancias/${tenant.instanceId}/talleres/${tenant.id}`}
                        className="text-primary hover:underline"
                      >
                        {tenant.name}
                      </Link>
                      {tenant.instance ? (
                        <span className="text-sm text-muted-foreground">en {tenant.instance.name}</span>
                      ) : null}
                      <StatusBadge meta={TENANT_STATUS[tenant.status]} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {editing ? (
              <ClientFormModal
                client={client}
                onClose={() => setEditing(false)}
                isSubmitting={update.isPending}
                errorMessage={update.isError ? getErrorMessage(update.error) : undefined}
                onSubmit={(input) => void onUpdate(input)}
              />
            ) : null}
          </>
        ) : null}
      </QueryBoundary>
    </PageContainer>
  )
}
