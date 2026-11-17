import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Boxes, CalendarDays, MonitorUp, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/model/auth-store'
import { canManageWorkshopBoard } from '@/features/auth/lib/permissions'
import { StagingAssignmentDialog, StagingSlotsDialog } from '@/features/workshopBoard/components/staging-dialogs'
import { WorkshopLaborCard } from '@/features/workshopBoard/components/workshop-labor-card'
import {
  useAddStagingPickupNote,
  useReleaseStagingSlot,
  useUpdateStagingAssignment,
  useUpdateWorkshopPlan,
  useWorkshopBacklog,
  useWorkshopBoard,
  useWorkshopLaborAction,
} from '@/features/workshopBoard/hooks/use-workshop-board'
import { laborMatchesSearch, mechanicName } from '@/features/workshopBoard/model/display'
import type {
  StagingKitStatus,
  WorkshopColumn,
  WorkshopLabor,
} from '@/features/workshopBoard/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { KanbanBoard } from '@/shared/ui/kanban/kanban-board'
import { KanbanCard } from '@/shared/ui/kanban/kanban-card'
import { KanbanColumn } from '@/shared/ui/kanban/kanban-column'
import type { KanbanCommitMeta, KanbanItemsByColumn } from '@/shared/ui/kanban/types'
import { PageContainer } from '@/shared/ui/page-container'
import { PageToolbar } from '@/shared/ui/page-toolbar'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const BACKLOG_ID = '__backlog__'

export function WorkshopBoardPage() {
  const { user } = useAuth()
  const { confirm, prompt } = useAppAlert()
  const isMobile = useIsMobile()
  const canManage = canManageWorkshopBoard(user?.role)
  const [date, setDate] = useState(todayDate())
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [mobileView, setMobileView] = useState<'mine' | 'team' | 'backlog'>('mine')
  const [items, setItems] = useState<KanbanItemsByColumn<WorkshopLabor>>({})
  const [actionError, setActionError] = useState<string | null>(null)
  const [stagingSlotsOpen, setStagingSlotsOpen] = useState(false)
  const [assigningLabor, setAssigningLabor] = useState<WorkshopLabor | null>(null)

  const boardQuery = useWorkshopBoard(date)
  const backlogQuery = useWorkshopBacklog()
  const planMutation = useUpdateWorkshopPlan()
  const laborAction = useWorkshopLaborAction()
  const stagingUpdate = useUpdateStagingAssignment()
  const stagingRelease = useReleaseStagingSlot()
  const pickupNote = useAddStagingPickupNote()

  const columns = useMemo<WorkshopColumn[]>(() => [
    { id: BACKLOG_ID, mechanic: null, label: 'Por planificar', isBacklog: true },
    ...(boardQuery.data?.queues.map((queue) => ({
      id: queue.mechanic.id,
      mechanic: queue.mechanic,
      label: mechanicName(queue.mechanic),
    })) ?? []),
  ], [boardQuery.data?.queues])

  useEffect(() => {
    if (!boardQuery.data || !backlogQuery.data) return
    const next: KanbanItemsByColumn<WorkshopLabor> = {
      [BACKLOG_ID]: [...backlogQuery.data.labors],
    }
    boardQuery.data.queues.forEach((queue) => {
      next[queue.mechanic.id] = [...queue.labors]
    })
    const timeout = window.setTimeout(() => setItems(next), 0)
    return () => window.clearTimeout(timeout)
  }, [boardQuery.data, backlogQuery.data])

  const visibleColumns = useMemo(() => {
    if (!isMobile) return columns
    if (mobileView === 'backlog') return columns.filter((column) => column.id === BACKLOG_ID)
    if (mobileView === 'mine') return columns.filter((column) => column.id === user?.userId)
    return columns.filter((column) => column.id !== BACKLOG_ID && column.id !== user?.userId)
  }, [columns, isMobile, mobileView, user?.userId])

  const visibleItems = useMemo(() => {
    const filtered: KanbanItemsByColumn<WorkshopLabor> = {}
    visibleColumns.forEach((column) => {
      filtered[column.id] = (items[column.id] ?? []).filter((labor) => laborMatchesSearch(labor, deferredSearch))
    })
    return filtered
  }, [deferredSearch, items, visibleColumns])

  const mechanics = boardQuery.data?.queues.map((queue) => queue.mechanic) ?? []
  const isLoading = (!boardQuery.data && boardQuery.isLoading) || (!backlogQuery.data && backlogQuery.isLoading)
  const boardError = boardQuery.error || backlogQuery.error
  const busy = planMutation.isPending || laborAction.isPending || stagingUpdate.isPending || stagingRelease.isPending || pickupNote.isPending

  async function persistPlan(next: KanbanItemsByColumn<WorkshopLabor>, changedLaborId: string, previous: KanbanItemsByColumn<WorkshopLabor>) {
    if (!boardQuery.data) return
    setActionError(null)
    try {
      await planMutation.mutateAsync({
        date,
        expectedRevision: boardQuery.data.revision,
        queues: boardQuery.data.queues
          .map((queue) => ({
            mechanicId: queue.mechanic.id,
            laborIds: (next[queue.mechanic.id] ?? [])
              .filter((labor) => shouldPersistLabor(labor, date, changedLaborId))
              .map((labor) => labor.id),
          }))
          .filter((queue) => queue.laborIds.length > 0),
      })
    } catch (error) {
      setItems(previous)
      setActionError(getErrorMessage(error))
      await Promise.all([boardQuery.refetch(), backlogQuery.refetch()])
    }
  }

  function handleCommit(meta: KanbanCommitMeta<WorkshopLabor>) {
    const moved = findLabor(meta.nextItems, meta.itemId)
    if (meta.toColumnId === BACKLOG_ID && moved?.isOverdue) {
      setItems(meta.previousItems)
      setActionError('Un trabajo atrasado debe reprogramarse en una cola del día; no puede devolverse directamente a pendientes.')
      return
    }
    void persistPlan(meta.nextItems, meta.itemId, meta.previousItems)
  }

  function moveLabor(labor: WorkshopLabor, targetMechanicId: string | null, position?: 'first' | 'up' | 'down' | 'last') {
    const previous = cloneItems(items)
    const sourceId = findColumnForLabor(items, labor.id)
    if (!sourceId) return
    const targetId = targetMechanicId ?? BACKLOG_ID
    if (targetId === BACKLOG_ID && labor.isOverdue) {
      setActionError('Los trabajos atrasados deben reprogramarse asignándolos a una cola del día.')
      return
    }
    const next = cloneItems(items)
    next[sourceId] = (next[sourceId] ?? []).filter((item) => item.id !== labor.id)
    const target = [...(next[targetId] ?? [])]
    if (sourceId === targetId && (position === 'up' || position === 'down')) {
      const oldIndex = (items[sourceId] ?? []).findIndex((item) => item.id === labor.id)
      const desired = position === 'up' ? oldIndex - 1 : oldIndex + 1
      target.splice(Math.max(0, Math.min(desired, target.length)), 0, labor)
    } else {
      target.splice(position === 'first' ? 0 : target.length, 0, labor)
    }
    next[targetId] = target
    setItems(next)
    void persistPlan(next, labor.id, previous)
  }

  async function runAction(labor: WorkshopLabor, action: 'start' | 'stop' | 'complete' | 'reopen') {
    if (action === 'complete') {
      const accepted = await confirm({
        tone: 'warning',
        title: 'Finalizar operación',
        description: 'Se detendrá el fichaje activo y el trabajo saldrá de la cola.',
        confirmAction: { label: 'Finalizar' },
      })
      if (!accepted) return
    }
    try {
      setActionError(null)
      await laborAction.mutateAsync({ laborId: labor.id, action })
    } catch (error) {
      setActionError(getErrorMessage(error))
    }
  }

  async function updateKit(labor: WorkshopLabor, status: StagingKitStatus) {
    try {
      await stagingUpdate.mutateAsync({ workOrderId: labor.workOrder.id, payload: { kitStatus: status } })
    } catch (error) {
      setActionError(getErrorMessage(error))
    }
  }

  async function markReviewed(labor: WorkshopLabor) {
    try {
      await stagingUpdate.mutateAsync({ workOrderId: labor.workOrder.id, payload: { needsReview: false } })
    } catch (error) {
      setActionError(getErrorMessage(error))
    }
  }

  async function releaseStaging(labor: WorkshopLabor) {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Liberar hueco',
      description: `El hueco ${labor.staging?.stagingSlot.code ?? ''} volverá a quedar disponible.`,
      confirmAction: { label: 'Liberar' },
    })
    if (!accepted) return
    try {
      await stagingRelease.mutateAsync(labor.workOrder.id)
    } catch (error) {
      setActionError(getErrorMessage(error))
    }
  }

  async function addPickup(labor: WorkshopLabor) {
    const note = await prompt({
      title: 'Anotar recogida',
      description: `Hueco ${labor.staging?.stagingSlot.code ?? ''}. Esta nota no modifica el stock ni el estado del kit.`,
      input: { label: 'Nota', placeholder: 'Ej. Recambios recogidos para montaje', required: true },
      confirmAction: { label: 'Guardar nota' },
    })
    if (!note) return
    try {
      await pickupNote.mutateAsync({ workOrderId: labor.workOrder.id, note })
    } catch (error) {
      setActionError(getErrorMessage(error))
    }
  }

  function renderCard(labor: WorkshopLabor, columnId: string, sortable = true, isNext = false) {
    const card = (
      <WorkshopLaborCard
        labor={labor}
        isNext={isNext}
        userId={user?.userId}
        userRole={user?.role}
        mechanics={mechanics}
        canManage={canManage}
        busy={busy}
        onAction={(action) => void runAction(labor, action)}
        onMove={canManage ? (mechanicId, position) => moveLabor(labor, mechanicId, position) : undefined}
        onAssignStaging={canManage ? () => setAssigningLabor(labor) : undefined}
        onKitStatus={(status) => void updateKit(labor, status)}
        onMarkReviewed={() => void markReviewed(labor)}
        onReleaseStaging={() => void releaseStaging(labor)}
        onPickupNote={() => void addPickup(labor)}
      />
    )
    return sortable ? <KanbanCard key={labor.id} id={labor.id} columnId={columnId} disabled={!canManage || isMobile || Boolean(deferredSearch)}>{card}</KanbanCard> : <div key={labor.id}>{card}</div>
  }

  return (
    <PageContainer variant="viewport">
      <PageToolbar
        viewOptions={<div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-muted-foreground" /><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="w-[150px]" /></div>}
        search={<div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar matrícula, vehículo, OT, operación o hueco" className="pl-9" /></div>}
        actions={<><Button variant="outline" onClick={() => setDate(todayDate())}>Hoy</Button>{canManage ? <Button variant="outline" onClick={() => setStagingSlotsOpen(true)}><Boxes /> Estanterías</Button> : null}<Button asChild><Link to={`/workshop/today/tv?date=${date}`} target="_blank"><MonitorUp /> Abrir TV</Link></Button></>}
      />

      {isMobile ? (
        <div className="border-b px-3 py-2">
          <Tabs value={mobileView} onValueChange={(value) => setMobileView(value as typeof mobileView)}>
            <TabsList className="w-full">
              <TabsTrigger value="mine" className="flex-1">Mi cola</TabsTrigger>
              <TabsTrigger value="team" className="flex-1">Equipo</TabsTrigger>
              <TabsTrigger value="backlog" className="flex-1">Sin planificar</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      ) : null}

      {actionError ? <div className="px-3 pt-3 lg:px-4"><ErrorState message={actionError} action={<Button size="sm" variant="outline" onClick={() => setActionError(null)}>Cerrar</Button>} /></div> : null}
      {boardError && !boardQuery.data ? <div className="p-4"><ErrorState message={getErrorMessage(boardError)} action={<Button onClick={() => void boardQuery.refetch()}>Reintentar</Button>} /></div> : null}
      {isLoading ? <div className="p-4"><LoadingState label="Cargando planificación del taller" /></div> : null}

      {!isLoading && !boardError ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {visibleColumns.length ? (
            <KanbanBoard
              columns={visibleColumns}
              itemsByColumn={visibleItems}
              getItemId={(labor) => labor.id}
              disabled={!canManage || isMobile || Boolean(deferredSearch) || planMutation.isPending}
              onItemsByColumnChange={(nextVisible) => {
                if (visibleColumns.length === columns.length && !deferredSearch) setItems(nextVisible)
              }}
              onCommit={handleCommit}
              renderOverlayCard={(labor) => <div className="w-[320px] rotate-1 opacity-95"><WorkshopLaborCard labor={labor} compact tv /></div>}
              renderColumn={({ column, items: columnItems }) => (
                <KanbanColumn
                  key={column.id}
                  id={column.id}
                  itemIds={columnItems.map((labor) => labor.id)}
                  className="w-[88vw] max-w-[360px] md:min-w-[300px] lg:min-w-[300px]"
                  header={<div className="flex items-center justify-between gap-2"><div className="min-w-0"><h2 className="truncate text-sm font-semibold">{column.label}</h2><p className="text-xs text-muted-foreground">{columnItems.length} {columnItems.length === 1 ? 'trabajo' : 'trabajos'}</p></div>{column.isBacklog ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Sin fecha</span> : null}</div>}
                >
                  {columnItems.length ? columnItems.map((labor) => renderCard(labor, column.id, true, !column.isBacklog && labor.id === findNextLaborId(columnItems))) : <EmptyState title={deferredSearch ? 'Sin coincidencias' : column.isBacklog ? 'Todo planificado' : 'Cola vacía'} subtitle={column.isBacklog ? 'Arrastra aquí trabajos del día para desplanificarlos.' : 'Arrastra aquí una operación o usa su menú de acciones.'} />}
                </KanbanColumn>
              )}
            />
          ) : <div className="p-4"><EmptyState title={mobileView === 'mine' ? 'No tienes una cola asignada' : 'No hay mecánicos disponibles'} subtitle="Consulta la vista Equipo para ver el resto del taller." /></div>}

          {boardQuery.data?.completedToday.length ? (
            <section className="shrink-0 border-t bg-muted/30 p-3 lg:px-4">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Finalizados hoy ({boardQuery.data.completedToday.length})</h2>
              <div className="flex gap-3 overflow-x-auto pb-1">
                {boardQuery.data.completedToday.slice(0, 8).map((labor) => <div key={labor.id} className="w-[290px] shrink-0">{renderCard(labor, labor.mechanicId ?? '', false)}</div>)}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      <StagingAssignmentDialog labor={assigningLabor} open={Boolean(assigningLabor)} onOpenChange={(open) => { if (!open) setAssigningLabor(null) }} />
      <StagingSlotsDialog open={stagingSlotsOpen} onOpenChange={setStagingSlotsOpen} />
    </PageContainer>
  )
}

function todayDate() {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60_000
  return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

function cloneItems(items: KanbanItemsByColumn<WorkshopLabor>) {
  return Object.fromEntries(Object.entries(items).map(([id, labors]) => [id, [...labors]]))
}

function findColumnForLabor(items: KanbanItemsByColumn<WorkshopLabor>, laborId: string) {
  return Object.entries(items).find(([, labors]) => labors.some((labor) => labor.id === laborId))?.[0]
}

function findLabor(items: KanbanItemsByColumn<WorkshopLabor>, laborId: string) {
  return Object.values(items).flat().find((labor) => labor.id === laborId)
}

function shouldPersistLabor(labor: WorkshopLabor, selectedDate: string, changedLaborId: string) {
  return labor.id === changedLaborId || !labor.plannedDate || labor.plannedDate.slice(0, 10) === selectedDate
}

function findNextLaborId(labors: WorkshopLabor[]) {
  return labors.find((labor) => !labor.isBlocked && labor.executionStatus !== 'IN_PROGRESS')?.id
}
