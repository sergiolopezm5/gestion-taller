import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { PlanFormModal } from '@/features/plans/components/plan-form-modal'
import { usePlanList, usePlanMutations } from '@/features/plans/hooks/use-plans'
import { featureLabel, limitText, type Plan } from '@/features/plans/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { DataList, type DataColumn } from '@/shared/ui/data-list'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { PageContainer } from '@/shared/ui/page-container'
import { PageHeading } from '@/shared/ui/page-heading'
import { QueryBoundary } from '@/shared/ui/query-states'
import { EmptyState } from '@/shared/ui/states'
import { StatusBadge } from '@/shared/ui/status-badge'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export function PlansPage() {
  const isOwner = useIsOwner()
  const { alert, confirm } = useAppAlert()
  const query = usePlanList()
  const { create, update, deactivate, reactivate } = usePlanMutations()
  const [modal, setModal] = useState<'create' | Plan | null>(null)

  const busy = deactivate.isPending || reactivate.isPending || update.isPending
  const active = modal === 'create' ? create : update

  const open = (next: 'create' | Plan) => {
    create.reset()
    update.reset()
    setModal(next)
  }

  const fail = async (title: string, error: unknown) => {
    if (error instanceof ReauthCancelledError) return
    await alert({ tone: 'danger', title, description: getErrorMessage(error) })
  }

  const onToggleActive = async (plan: Plan) => {
    const deactivating = plan.active
    const accepted = await confirm({
      tone: 'warning',
      title: deactivating ? `Desactivar el plan ${plan.name}` : `Reactivar el plan ${plan.name}`,
      description: deactivating
        ? 'No admitirá licencias nuevas ni cambios a él. Las licencias que ya lo usan siguen funcionando.'
        : 'Volverá a admitir licencias nuevas.',
      confirmAction: { label: deactivating ? 'Desactivar' : 'Reactivar', variant: deactivating ? 'destructive' : 'default' },
    })
    if (!accepted) return
    try {
      await (deactivating ? deactivate : reactivate).mutateAsync(plan.id)
    } catch (error) {
      await fail(deactivating ? 'No se ha podido desactivar el plan' : 'No se ha podido reactivar el plan', error)
    }
  }

  const onToggleDefault = async (plan: Plan) => {
    try {
      await update.mutateAsync({ id: plan.id, data: { isDefault: !plan.isDefault } })
    } catch (error) {
      await fail('No se ha podido cambiar el plan predeterminado', error)
    }
  }

  const columns: DataColumn<Plan>[] = [
    { header: 'Código', primary: true, cell: (plan) => <span className="break-words">{plan.code}</span> },
    { header: 'Nombre', cell: (plan) => <span className="break-words">{plan.name}</span> },
    {
      header: 'Features',
      cell: (plan) => (plan.features.length > 0 ? plan.features.map(featureLabel).join(', ') : 'Ninguna'),
    },
    {
      header: 'Límites',
      cell: (plan) => `Usuarios: ${limitText(plan.maxUsers)} · Talleres: ${limitText(plan.maxTenants)}`,
    },
    {
      header: 'Estado',
      cell: (plan) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge meta={plan.active ? { label: 'Activo', tone: 'success' } : { label: 'Inactivo', tone: 'neutral' }} />
          {plan.isDefault ? <StatusBadge meta={{ label: 'Predeterminado', tone: 'info' }} /> : null}
        </span>
      ),
    },
    { header: 'Licencias', cell: (plan) => <span className="tabular-nums">{plan.licenseCount}</span> },
    ...(isOwner
      ? [
          {
            header: 'Acciones',
            cell: (plan: Plan) => (
              <div className="flex flex-wrap gap-2">
                {plan.active ? (
                  <>
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => open(plan)}>
                      Editar
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void onToggleDefault(plan)}>
                      {plan.isDefault ? 'Quitar predeterminado' : 'Marcar predeterminado'}
                    </Button>
                  </>
                ) : null}
                {!plan.isDefault ? (
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void onToggleActive(plan)}>
                    {plan.active ? 'Desactivar' : 'Reactivar'}
                  </Button>
                ) : null}
              </div>
            ),
          },
        ]
      : []),
  ]

  const createButton = isOwner ? (
    <Button type="button" onClick={() => open('create')}>
      <Plus />
      Nuevo plan
    </Button>
  ) : null

  const onCreate = async (input: Parameters<typeof create.mutateAsync>[0]) => {
    try {
      await create.mutateAsync(input)
      setModal(null)
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  const onEdit = async (plan: Plan, data: Parameters<typeof update.mutateAsync>[0]['data']) => {
    try {
      await update.mutateAsync({ id: plan.id, data })
      setModal(null)
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  const modalError = active.isError && !(active.error instanceof ReauthCancelledError) ? getErrorMessage(active.error) : undefined

  return (
    <PageContainer>
      <ListPageHeader title="Planes" desktopAction={createButton} />
      <PageHeading title="Planes" mobileActions={createButton} />
      <QueryBoundary query={query}>
        {query.data && query.data.length === 0 ? (
          <EmptyState
            title="No hay planes"
            subtitle={isOwner ? 'Crea el primer plan para poder asignar licencias.' : 'Todavía no se ha creado ningún plan.'}
          />
        ) : null}
        {query.data && query.data.length > 0 ? (
          <DataList rows={query.data} columns={columns} getKey={(plan) => plan.id} />
        ) : null}
      </QueryBoundary>

      {modal ? (
        <PlanFormModal
          key={modal === 'create' ? 'create' : modal.id}
          plan={modal === 'create' ? undefined : modal}
          onClose={() => setModal(null)}
          isSubmitting={active.isPending}
          errorMessage={modalError}
          onCreate={(input) => void onCreate(input)}
          onEdit={(data) => modal !== 'create' && void onEdit(modal, data)}
        />
      ) : null}
    </PageContainer>
  )
}
