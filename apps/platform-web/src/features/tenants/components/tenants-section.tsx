import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AdoptedTenantsBlock } from '@/features/tenants/components/adopted-tenants-block'
import { TenantFormModal } from '@/features/tenants/components/tenant-form-modal'
import { useTenantList, useTenantMutations } from '@/features/tenants/hooks/use-tenants'
import { NO_OWNER_TEXT, TENANT_STATUS, type ManagedTenant, type ManagedTenantStatus } from '@/features/tenants/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { DataList, type DataColumn } from '@/shared/ui/data-list'
import { ListFilters } from '@/shared/ui/list-filters'
import { OneTimeSecretDialog } from '@/shared/ui/one-time-secret-dialog'
import { Pagination } from '@/shared/ui/pagination'
import { QueryBoundary } from '@/shared/ui/query-states'
import { EmptyState } from '@/shared/ui/states'
import { StatusBadge } from '@/shared/ui/status-badge'

const PAGE_SIZE = 25
const STATUS_OPTIONS = (Object.keys(TENANT_STATUS) as ManagedTenantStatus[]).map((value) => ({
  value,
  label: TENANT_STATUS[value].label,
}))

function columns(instanceId: string): DataColumn<ManagedTenant>[] {
  return [
    {
      header: 'Taller',
      primary: true,
      cell: (tenant) => (
        <Link to={`/instancias/${instanceId}/talleres/${tenant.id}`} className="break-words text-primary hover:underline">
          {tenant.name}
        </Link>
      ),
    },
    { header: 'Cliente', cell: (tenant) => tenant.client?.name ?? '—' },
    { header: 'SUPERADMIN', cell: (tenant) => tenant.ownerEmail ?? NO_OWNER_TEXT },
    { header: 'Estado', cell: (tenant) => <StatusBadge meta={TENANT_STATUS[tenant.status]} /> },
    { header: 'Alta', cell: (tenant) => formatDateTime(tenant.createdAt) },
  ]
}

/** Talleres de una instancia: "Por asignar", listado y, solo en la SaaS, alta. */
export function TenantsSection({
  instanceId,
  instanceType,
  instanceClient,
  canCreate,
}: {
  instanceId: string
  instanceType: 'SAAS' | 'DEDICATED'
  instanceClient: { id: string; name: string } | null
  canCreate: boolean
}) {
  const { create } = useTenantMutations()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState<string | null>(null)

  const query = useTenantList(instanceId, { search: search || undefined, status: status || undefined, page, pageSize: PAGE_SIZE })
  const data = query.data

  const onCreate = async (input: Parameters<typeof create.mutateAsync>[0]['data']) => {
    try {
      const result = await create.mutateAsync({ instanceId, data: input })
      setCreating(false)
      if (result.secret) setCode(result.secret)
      // El secreto solo vive en el estado local: se vacía la caché de la mutación.
      create.reset()
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  return (
    <section aria-labelledby="instance-tenants" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="instance-tenants" className="text-base font-semibold">
          Talleres
        </h2>
        {canCreate ? (
          <Button
            type="button"
            onClick={() => {
              create.reset()
              setCreating(true)
            }}
          >
            <Plus />
            Nuevo taller
          </Button>
        ) : null}
      </div>
      <AdoptedTenantsBlock instanceId={instanceId} instanceType={instanceType} instanceClient={instanceClient} />
      <ListFilters
        searchLabel="Buscar taller por nombre o correo"
        search={search}
        onSearchChange={(value) => {
          setSearch(value)
          setPage(1)
        }}
        status={status}
        onStatusChange={(value) => {
          setStatus(value)
          setPage(1)
        }}
        statusOptions={STATUS_OPTIONS}
      />
      <QueryBoundary query={query}>
        {data && data.items.length === 0 ? (
          <EmptyState
            title="No hay talleres"
            subtitle={canCreate ? 'Cambia la búsqueda o los filtros, o crea el primer taller.' : 'Cambia la búsqueda o los filtros.'}
          />
        ) : null}
        {data && data.items.length > 0 ? (
          <>
            <DataList rows={data.items} columns={columns(instanceId)} getKey={(tenant) => tenant.id} />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              noun="talleres"
              busy={query.isFetching}
              onPageChange={setPage}
            />
          </>
        ) : null}
      </QueryBoundary>

      {creating ? (
        <TenantFormModal
          onClose={() => setCreating(false)}
          isSubmitting={create.isPending}
          errorMessage={create.isError ? getErrorMessage(create.error) : undefined}
          onSubmit={(input) => void onCreate(input)}
        />
      ) : null}
      <OneTimeSecretDialog
        open={code !== null}
        title="Código de activación"
        description="Entrégalo a la persona SUPERADMIN del taller. No volverá a mostrarse y caduca a los 7 días; si caduca, podrás generar otro."
        values={code ? [code] : []}
        onClose={() => setCode(null)}
      />
    </section>
  )
}
