import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ClientFormModal } from '@/features/clients/components/client-form-modal'
import { useClientList, useClientMutations } from '@/features/clients/hooks/use-clients'
import { CLIENT_STATUS, type Client, type ClientStatus } from '@/features/clients/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { DataList, type DataColumn } from '@/shared/ui/data-list'
import { ListFilters } from '@/shared/ui/list-filters'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { PageContainer } from '@/shared/ui/page-container'
import { PageHeading } from '@/shared/ui/page-heading'
import { Pagination } from '@/shared/ui/pagination'
import { QueryBoundary } from '@/shared/ui/query-states'
import { StatusBadge } from '@/shared/ui/status-badge'
import { EmptyState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const PAGE_SIZE = 25
const STATUS_OPTIONS = (Object.keys(CLIENT_STATUS) as ClientStatus[]).map((value) => ({
  value,
  label: CLIENT_STATUS[value].label,
}))

const COLUMNS: DataColumn<Client>[] = [
  {
    header: 'Nombre',
    primary: true,
    cell: (client) => (
      <Link to={`/clientes/${client.id}`} className="text-primary hover:underline">
        {client.name}
      </Link>
    ),
  },
  { header: 'NIF/CIF', cell: (client) => client.taxId ?? '—' },
  { header: 'Contacto', cell: (client) => client.contactName ?? client.contactEmail ?? '—' },
  { header: 'Estado', cell: (client) => <StatusBadge meta={CLIENT_STATUS[client.status]} /> },
  { header: 'Alta', cell: (client) => formatDateTime(client.createdAt) },
]

export function ClientsPage() {
  const navigate = useNavigate()
  const { alert } = useAppAlert()
  const { create } = useClientMutations()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState(false)

  const query = useClientList({ search: search || undefined, status: status || undefined, page, pageSize: PAGE_SIZE })
  const data = query.data

  const openCreate = () => {
    create.reset()
    setCreating(true)
  }

  const onCreate = async (input: Parameters<typeof create.mutateAsync>[0]) => {
    try {
      const created = await create.mutateAsync(input)
      setCreating(false)
      if (created.duplicateTaxId) {
        await alert({
          tone: 'warning',
          title: 'Hay otro cliente con el mismo NIF/CIF',
          description: 'El cliente se ha guardado igualmente. Si es un error de alta, edítalo o dalo de baja.',
        })
      }
      navigate(`/clientes/${created.id}`)
    } catch {
      // El error se muestra dentro del modal.
    }
  }

  const createButton = (
    <Button type="button" onClick={openCreate}>
      <Plus />
      Nuevo cliente
    </Button>
  )

  return (
    <PageContainer>
      <ListPageHeader
        title="Clientes"
        controls={
          <ListFilters
            searchLabel="Buscar por nombre o NIF/CIF"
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
        }
        desktopAction={createButton}
      />
      <PageHeading title="Clientes" mobileActions={createButton} />

      <QueryBoundary query={query}>
        {data && data.items.length === 0 ? (
          <EmptyState title="No hay clientes" subtitle="Cambia la búsqueda o los filtros, o crea el primer cliente." />
        ) : null}
        {data && data.items.length > 0 ? (
          <>
            <DataList rows={data.items} columns={COLUMNS} getKey={(client) => client.id} />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              noun="clientes"
              busy={query.isFetching}
              onPageChange={setPage}
            />
          </>
        ) : null}
      </QueryBoundary>

      {creating ? (
        <ClientFormModal
          client={null}
          onClose={() => setCreating(false)}
          isSubmitting={create.isPending}
          errorMessage={create.isError ? getErrorMessage(create.error) : undefined}
          onSubmit={(input) => void onCreate(input)}
        />
      ) : null}
    </PageContainer>
  )
}
