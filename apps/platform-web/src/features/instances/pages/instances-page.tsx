import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import { useIsOwner } from '@/features/auth/hooks/use-is-owner'
import { InstanceFormModal, type InstanceFormMode, type InstanceFormValues } from '@/features/instances/components/instance-form-modal'
import { useInstanceList, useInstanceMutations } from '@/features/instances/hooks/use-instances'
import {
  INSTANCE_STATUS,
  INSTANCE_TYPE_LABEL,
  isWithoutContact,
  type Instance,
  type InstanceStatus,
  type InstanceType,
} from '@/features/instances/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { DataList, type DataColumn } from '@/shared/ui/data-list'
import { ListFilters } from '@/shared/ui/list-filters'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { OneTimeSecretDialog } from '@/shared/ui/one-time-secret-dialog'
import { PageContainer } from '@/shared/ui/page-container'
import { PageHeading } from '@/shared/ui/page-heading'
import { Pagination } from '@/shared/ui/pagination'
import { QueryBoundary } from '@/shared/ui/query-states'
import { EmptyState } from '@/shared/ui/states'
import { StatusBadge } from '@/shared/ui/status-badge'

const PAGE_SIZE = 25
const STATUS_OPTIONS = (Object.keys(INSTANCE_STATUS) as InstanceStatus[]).map((value) => ({
  value,
  label: INSTANCE_STATUS[value].label,
}))

const COLUMNS: DataColumn<Instance>[] = [
  {
    header: 'Nombre',
    primary: true,
    cell: (instance) => (
      <Link to={`/instancias/${instance.id}`} className="break-words text-primary hover:underline">
        {instance.name}
      </Link>
    ),
  },
  { header: 'Tipo', cell: (instance) => INSTANCE_TYPE_LABEL[instance.type] },
  { header: 'Cliente', cell: (instance) => instance.client?.name ?? '—' },
  {
    header: 'Estado',
    cell: (instance) => (
      <div className="flex flex-wrap gap-1">
        <StatusBadge meta={INSTANCE_STATUS[instance.status]} />
        {isWithoutContact(instance) ? <StatusBadge meta={{ label: 'Sin contacto', tone: 'warning' }} /> : null}
        {instance.openAlerts ? (
          <StatusBadge meta={{ label: `${instance.openAlerts} ${instance.openAlerts === 1 ? 'alerta' : 'alertas'}`, tone: 'warning' }} />
        ) : null}
      </div>
    ),
  },
  { header: 'Alta', cell: (instance) => formatDateTime(instance.createdAt) },
]

export function InstancesPage() {
  const navigate = useNavigate()
  const isOwner = useIsOwner()
  const { createDedicated, createSaas } = useInstanceMutations()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [page, setPage] = useState(1)
  const [mode, setMode] = useState<InstanceFormMode | null>(null)
  const [created, setCreated] = useState<{ id: string; secret: string } | null>(null)

  const query = useInstanceList({
    search: search || undefined,
    status: status || undefined,
    type: type || undefined,
    page,
    pageSize: PAGE_SIZE,
  })
  // Solo puede haber una SaaS no dada de baja: se comprueba aparte de los filtros del listado.
  const saasQuery = useInstanceList({ type: 'SAAS', page: 1, pageSize: 20 })
  const saasKnown = Boolean(saasQuery.data)
  const hasSaas = (saasQuery.data?.items ?? []).some((instance) => instance.status !== 'DELETED')
  const canCreateSaas = isOwner && saasKnown && !hasSaas

  const active = mode === 'saas' ? createSaas : createDedicated
  const data = query.data

  const open = (next: InstanceFormMode) => {
    createDedicated.reset()
    createSaas.reset()
    setMode(next)
  }

  const onSubmit = async (values: InstanceFormValues) => {
    const common = {
      name: values.name,
      timezone: values.timezone,
      updateDeadlineDays: values.updateDeadlineDays,
      updateWindow: values.updateWindow,
    }
    try {
      if (mode === 'saas') {
        const result = await createSaas.mutateAsync(common)
        setMode(null)
        navigate(`/instancias/${result.instance.id}`)
      } else {
        const result = await createDedicated.mutateAsync({ ...common, clientId: values.clientId, planId: values.planId })
        setMode(null)
        // El secreto solo vive en el estado local: se vacía la caché de la mutación.
        createDedicated.reset()
        if (result.secret) setCreated({ id: result.instance.id, secret: result.secret })
        else navigate(`/instancias/${result.instance.id}`)
      }
    } catch {
      // El error (si no es una cancelación) se muestra dentro del modal.
    }
  }

  const closeSecret = () => {
    const id = created?.id
    setCreated(null)
    if (id) navigate(`/instancias/${id}`)
  }

  const buttons = (
    <>
      <Button type="button" onClick={() => open('dedicated')}>
        <Plus />
        Nueva dedicada
      </Button>
      {canCreateSaas ? (
        <Button type="button" variant="outline" onClick={() => open('saas')}>
          Crear instancia SaaS
        </Button>
      ) : null}
    </>
  )

  return (
    <PageContainer>
      <ListPageHeader
        title="Instancias"
        controls={
          <ListFilters
            searchLabel="Buscar por nombre"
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
            extra={
              <Select
                aria-label="Tipo"
                value={type}
                onChange={(event) => {
                  setType(event.target.value)
                  setPage(1)
                }}
                className="w-full sm:w-40"
              >
                <option value="">Todos los tipos</option>
                {(Object.keys(INSTANCE_TYPE_LABEL) as InstanceType[]).map((value) => (
                  <option key={value} value={value}>
                    {INSTANCE_TYPE_LABEL[value]}
                  </option>
                ))}
              </Select>
            }
          />
        }
        desktopAction={<div className="flex gap-2">{buttons}</div>}
      />
      <PageHeading title="Instancias" mobileActions={buttons} />

      <QueryBoundary query={query}>
        {data && data.items.length === 0 ? (
          <EmptyState title="No hay instancias" subtitle="Cambia la búsqueda o los filtros, o crea una instancia dedicada." />
        ) : null}
        {data && data.items.length > 0 ? (
          <>
            <DataList rows={data.items} columns={COLUMNS} getKey={(instance) => instance.id} />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              noun="instancias"
              busy={query.isFetching}
              onPageChange={setPage}
            />
          </>
        ) : null}
      </QueryBoundary>

      {mode ? (
        <InstanceFormModal
          mode={mode}
          onClose={() => setMode(null)}
          isSubmitting={active.isPending}
          errorMessage={active.isError ? errorOf(active.error) : undefined}
          onSubmit={(values) => void onSubmit(values)}
        />
      ) : null}
      <OneTimeSecretDialog
        open={created !== null}
        title="Token de registro"
        description="Entrégalo al técnico que instalará la instancia. No volverá a mostrarse y caduca a las 72 horas; si caduca, podrás generar otro."
        values={created ? [created.secret] : []}
        onClose={closeSecret}
      />
    </PageContainer>
  )
}

function errorOf(error: unknown) {
  // La cancelación del TOTP no es un error que mostrar.
  return error instanceof ReauthCancelledError ? undefined : getErrorMessage(error)
}
