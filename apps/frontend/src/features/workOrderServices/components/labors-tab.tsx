import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Clock3, Layers3, Plus, Search, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  deleteWorkOrderLaborRequest,
  getWorkOrderLaborsRequest,
  getWorkOrderServicesRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import { WorkOrderLaborsTable } from '@/features/workOrderServices/components/work-order-labors-table'
import type { WorkOrderService, WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { formatMinutes } from '@/shared/lib/format'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

function laborMatchesSearch(labor: WorkOrderServiceLabor, query: string) {
  return [
    labor.name,
    labor.description ?? '',
    labor.service?.name ?? '',
    labor.status,
    labor.tags.join(' '),
    labor.mechanicId ?? '',
  ]
    .join(' ')
    .toLowerCase()
    .includes(query)
}

function serviceMatchesSearch(service: WorkOrderService, query: string) {
  return [service.name, service.description ?? '', service.tags.join(' ')]
    .join(' ')
    .toLowerCase()
    .includes(query)
}

function MetricPill({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/40 px-2 py-1 text-xs text-muted-foreground">
      <Clock3 className="h-3 w-3" />
      <span>{label}</span>
      <strong className="font-semibold text-foreground">{value}</strong>
    </span>
  )
}

function LaborGroupSection({
  title,
  subtitle,
  service,
  labors,
  deletingLaborId,
  onEditLabor,
  onDeleteLabor,
}: {
  title: string
  subtitle: string
  service?: WorkOrderService
  labors: WorkOrderServiceLabor[]
  deletingLaborId?: string | null
  onEditLabor: (labor: WorkOrderServiceLabor) => void
  onDeleteLabor: (labor: WorkOrderServiceLabor) => void
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b bg-slate-50/70 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {service ? (
              <Layers3 className="h-4 w-4 text-primary" />
            ) : (
              <Wrench className="h-4 w-4 text-emerald-700" />
            )}
            <h3 className="truncate text-sm font-semibold text-foreground">
              {title}
            </h3>
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-muted-foreground ring-1 ring-border">
              {labors.length}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {service ? (
          <div className="flex flex-wrap gap-1.5">
            <MetricPill label="Est." value={formatMinutes(service.estimatedMinutes)} />
            <MetricPill label="Trab." value={formatMinutes(service.workedMinutes)} />
            <MetricPill label="Fact." value={formatMinutes(service.billedMinutes)} />
          </div>
        ) : null}
      </div>

      {labors.length > 0 ? (
        <WorkOrderLaborsTable
          labors={labors}
          deletingLaborId={deletingLaborId}
          onSelect={onEditLabor}
          onDelete={onDeleteLabor}
          embedded
        />
      ) : (
        <div className="px-4 py-6 text-sm text-muted-foreground">
          Sin líneas de M.O. en este bloque.
        </div>
      )}
    </section>
  )
}

export function LaborsTab({
  workOrderId,
  onCreateLabor,
  onEditLabor,
}: {
  workOrderId: string
  onCreateLabor: () => void
  onEditLabor: (labor: WorkOrderServiceLabor) => void
}) {
  const { confirm } = useAppAlert()
  const [search, setSearch] = useState('')

  const laborsQuery = useQuery({
    queryKey: queryKeys.workOrderLabors(workOrderId),
    queryFn: () => getWorkOrderLaborsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId),
    queryFn: () => getWorkOrderServicesRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })

  const deleteLaborMutation = useMutation({
    mutationFn: (laborId: string) => deleteWorkOrderLaborRequest(workOrderId, laborId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
      ])
    },
  })

  const groupedLabors = useMemo(() => {
    const q = search.trim().toLowerCase()
    const labors = laborsQuery.data ?? []
    const services = servicesQuery.data ?? []
    const byServiceId = new Map<string, WorkOrderServiceLabor[]>()
    const extras: WorkOrderServiceLabor[] = []

    for (const labor of labors) {
      if (!labor.serviceId) {
        extras.push(labor)
        continue
      }
      const current = byServiceId.get(labor.serviceId) ?? []
      current.push(labor)
      byServiceId.set(labor.serviceId, current)
    }

    const serviceGroups = services
      .map((service) => {
        const serviceLabors = byServiceId.get(service.id) ?? []
        const serviceMatches = q ? serviceMatchesSearch(service, q) : false
        const visibleLabors = q && !serviceMatches
          ? serviceLabors.filter((labor) => laborMatchesSearch(labor, q))
          : serviceLabors

        return { service, labors: visibleLabors }
      })
      .filter((group) => !q || group.labors.length > 0 || serviceMatchesSearch(group.service, q))

    const knownServiceIds = new Set(services.map((service) => service.id))
    const orphanLabors = labors.filter(
      (labor) => labor.serviceId && !knownServiceIds.has(labor.serviceId),
    )
    const allExtras = [...extras, ...orphanLabors]
    const visibleExtras = q
      ? allExtras.filter((labor) => laborMatchesSearch(labor, q))
      : allExtras

    return { serviceGroups, extras: visibleExtras }
  }, [laborsQuery.data, search, servicesQuery.data])

  const visibleLaborCount =
    groupedLabors.serviceGroups.reduce((sum, group) => sum + group.labors.length, 0) +
    groupedLabors.extras.length
  const error = laborsQuery.error ?? servicesQuery.error ?? deleteLaborMutation.error

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar mano de obra de la OT..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Button onClick={onCreateLabor}>
            <Plus className="h-4 w-4" />
            Nueva M.O.
          </Button>
        </div>
      </div>

      {laborsQuery.isLoading || servicesQuery.isLoading ? <LoadingState label="Cargando mano de obra..." /> : null}
      {error ? <ErrorState message={error.message} /> : null}

      {laborsQuery.data && servicesQuery.data && visibleLaborCount === 0 ? (
        <EmptyState
          title={search ? 'Sin resultados' : 'Sin mano de obra todavía'}
          subtitle={search ? 'Prueba otra búsqueda.' : 'Añade M.O. dentro de un servicio o como extra de la OT.'}
        />
      ) : null}

      {visibleLaborCount > 0 ? (
        <div className="space-y-4">
          {groupedLabors.serviceGroups.map(({ service, labors }) => (
            <LaborGroupSection
              key={service.id}
              title={service.name}
              subtitle="M.O. vinculada a este servicio"
              service={service}
              labors={labors}
              deletingLaborId={deleteLaborMutation.variables}
              onEditLabor={onEditLabor}
              onDeleteLabor={async (labor) => {
                const approved = await confirm({
                  tone: 'danger',
                  title: 'Eliminar mano de obra',
                  description: `¿Eliminar "${labor.name}" de la OT?`,
                  confirmAction: { label: 'Eliminar', variant: 'destructive' },
                })
                if (!approved) return
                deleteLaborMutation.mutate(labor.id)
              }}
            />
          ))}

          {groupedLabors.extras.length > 0 ? (
            <LaborGroupSection
              title="Extras OT"
              subtitle="Líneas comerciales sin servicio operativo asociado"
              labors={groupedLabors.extras}
              deletingLaborId={deleteLaborMutation.variables}
              onEditLabor={onEditLabor}
              onDeleteLabor={async (labor) => {
                const approved = await confirm({
                  tone: 'danger',
                  title: 'Eliminar mano de obra',
                  description: `¿Eliminar "${labor.name}" de la OT?`,
                  confirmAction: { label: 'Eliminar', variant: 'destructive' },
                })
                if (!approved) return
                deleteLaborMutation.mutate(labor.id)
              }}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
