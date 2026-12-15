import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/model/auth-store'
import { canChangeWorkOrderStatus, isAdminLike, isOperativeRole } from '@/features/auth/lib/permissions'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { CreateWorkOrderForm } from '@/features/workOrders/components/create-work-order-form'
import { useCreateWorkOrderForm } from '@/features/workOrders/hooks/use-create-work-order-form'
import { invalidateWorkOrderLifecycle } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { CardCustomizeDialog } from '@/features/workflow/components/card-customize-dialog'
import { WorkflowBoardView } from '@/features/workflow/components/workflow-board-view'
import { WorkflowColumnsDialog } from '@/features/workflow/components/workflow-columns-dialog'
import { WorkflowFiltersButton } from '@/features/workflow/components/workflow-filters'
import { WorkflowListView } from '@/features/workflow/components/workflow-list-view'
import { TodayView } from '@/features/workflow/components/today/today-view'
import { flattenBoard } from '@/features/workflow/model/card-display'
import {
  WorkflowViewSwitch,
  type WorkflowViewSwitchValue,
} from '@/features/workflow/components/workflow-view-switch'
import {
  useResetWorkflowCardPrefs,
  useUpdateWorkflowCardPrefs,
  useUpdateWorkflowUiPrefs,
  useWorkflowBoard,
  useWorkflowCardPrefs,
} from '@/features/workflow/hooks/use-workflow-queries'
import type { WorkflowFilters, WorkflowViewMode } from '@/features/workflow/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { useCreateIntent } from '@/shared/hooks/use-create-intent'
import { FormModal } from '@/shared/ui/form-modal'
import { PageContainer } from '@/shared/ui/page-container'
import { PageToolbar } from '@/shared/ui/page-toolbar'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

const VIEW_TO_PREF: Record<WorkflowViewSwitchValue, WorkflowViewMode> = {
  today: 'TODAY',
  columns: 'COLUMNS',
  list: 'LIST',
}
const PREF_TO_VIEW: Record<WorkflowViewMode, WorkflowViewSwitchValue> = {
  TODAY: 'today',
  COLUMNS: 'columns',
  LIST: 'list',
}
const VIEW_PARAM: Record<string, WorkflowViewSwitchValue> = {
  today: 'today',
  board: 'columns',
  columns: 'columns',
  list: 'list',
}

const SHOW_TODAY_VIEW = true
const CREATE_FORM_ID = 'workflow-create-work-order-form'

export function WorkflowPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const createIntent = useCreateIntent('work-order')
  const isAdmin = isAdminLike(user?.role)
  const canMove = canChangeWorkOrderStatus(user?.role)
  const canEditTags = isOperativeRole(user?.role)

  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [filters, setFilters] = useState<WorkflowFilters>({})
  const [columnsDialogOpen, setColumnsDialogOpen] = useState(false)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  // Hueco de la barra donde la vista Hoy pinta su fecha y su modo.
  const [todaySlot, setTodaySlot] = useState<HTMLDivElement | null>(null)
  // Hoy no tiene nada para este usuario (en el móvil, sin trabajo asignado): se abre el Tablero.
  const [todayUnavailable, setTodayUnavailable] = useState(false)
  const markTodayUnavailable = useCallback(() => setTodayUnavailable(true), [])
  const showToday = SHOW_TODAY_VIEW && !todayUnavailable

  const prefsQuery = useWorkflowCardPrefs()
  const updateUiPrefs = useUpdateWorkflowUiPrefs()
  const updateCardPrefs = useUpdateWorkflowCardPrefs()
  const resetCardPrefs = useResetWorkflowCardPrefs()

  const paramView = VIEW_PARAM[searchParams.get('view') ?? '']
  const prefView = prefsQuery.data?.workflowViewMode ? PREF_TO_VIEW[prefsQuery.data.workflowViewMode] : undefined
  let view: WorkflowViewSwitchValue = paramView ?? prefView ?? 'today'
  if (view === 'today' && !showToday) view = 'columns'

  const boardFilters = useMemo(() => ({ ...filters, search: deferredSearch || undefined }), [filters, deferredSearch])
  const boardQuery = useWorkflowBoard(boardFilters, view !== 'today')

  const createModalOpen = createOpen || createIntent.requested
  // El formulario vive aquí, por encima del modal: girar el móvil no lo vacía (T-0079).
  const createForm = useCreateWorkOrderForm({
    open: createModalOpen,
    formId: CREATE_FORM_ID,
    onCreated: async () => {
      await invalidateWorkOrderLifecycle()
      setCreateOpen(false)
      createIntent.clear()
    },
  })
  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
    enabled: createModalOpen,
  })
  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
    enabled: createModalOpen,
  })

  // Si la URL trae ?view=… lo guardamos como preferencia y limpiamos la URL.
  useEffect(() => {
    if (!paramView || !prefsQuery.data) return
    if (prefsQuery.data.workflowViewMode !== VIEW_TO_PREF[paramView]) {
      updateUiPrefs.mutate({ workflowViewMode: VIEW_TO_PREF[paramView] })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramView, prefsQuery.data?.workflowViewMode])

  const availableTags = useMemo(() => {
    if (!boardQuery.data) return []
    const tags = new Set<string>()
    for (const card of flattenBoard(boardQuery.data)) card.tags.forEach((tag) => tags.add(tag))
    return [...tags].sort((a, b) => a.localeCompare(b, 'es'))
  }, [boardQuery.data])

  function changeView(next: WorkflowViewSwitchValue) {
    const params = new URLSearchParams(searchParams)
    params.set('view', next === 'columns' ? 'board' : next)
    setSearchParams(params, { replace: true })
    updateUiPrefs.mutate({ workflowViewMode: VIEW_TO_PREF[next] })
  }

  const previewCard = useMemo(
    () => (boardQuery.data ? (flattenBoard(boardQuery.data)[0] ?? null) : null),
    [boardQuery.data],
  )

  const openWorkOrder = (id: string) => navigate(`/work-orders/${id}`)

  const toolbar = (
    <PageToolbar
      aria-label="Controles del workflow"
      className="shrink-0"
      viewOptions={<WorkflowViewSwitch value={view} onValueChange={changeView} showToday={showToday} />}
      search={
        view === 'today' ? (
          <div ref={setTodaySlot} className="min-w-0" />
        ) : (
          <div className="relative lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
              placeholder="Matrícula, nº de OT, cliente…"
              aria-label="Buscar órdenes"
            />
          </div>
        )
      }
      actions={
        <>
          {view !== 'today' ? (
            <WorkflowFiltersButton filters={filters} onChange={setFilters} availableTags={availableTags} />
          ) : null}
          {view === 'columns' ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" type="button" title="Modificar workflow">
                  <SlidersHorizontal className="h-4 w-4" />
                  <span className="sr-only">Modificar workflow</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setCustomizeOpen(true)}>Modificar tarjetas</DropdownMenuItem>
                {isAdmin ? (
                  <DropdownMenuItem onSelect={() => setColumnsDialogOpen(true)}>Modificar columnas</DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Button type="button" onClick={() => createIntent.request()} className="px-3">
            <Plus className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Nueva OT</span>
            <span className="sr-only sm:hidden">Nueva OT</span>
          </Button>
        </>
      }
    />
  )

  let content: React.ReactNode
  if (view === 'today') {
    content = <TodayView toolbarSlot={todaySlot} onUnavailable={markTodayUnavailable} />
  } else if (prefsQuery.isLoading || (!boardQuery.data && boardQuery.isLoading)) {
    content = (
      <div className="flex flex-1 items-center justify-center p-4">
        <LoadingState label="Cargando órdenes…" />
      </div>
    )
  } else if (!boardQuery.data && boardQuery.error) {
    content = (
      <div className="flex flex-1 items-center justify-center p-4">
        <ErrorState message={getErrorMessage(boardQuery.error)} />
      </div>
    )
  } else if (boardQuery.data) {
    const visibleColumns = boardQuery.data.columns.filter((column) => !column.isArchived)
    content =
      view === 'list' ? (
        <WorkflowListView board={boardQuery.data} prefs={prefsQuery.data} canChangeStatus={canMove} onOpen={openWorkOrder} />
      ) : visibleColumns.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <EmptyState title="Todas las columnas están ocultas" subtitle="Muestra alguna desde la configuración del tablero." />
        </div>
      ) : (
        <WorkflowBoardView
          board={boardQuery.data}
          prefs={prefsQuery.data}
          canMove={canMove}
          canEditTags={canEditTags}
          onOpen={openWorkOrder}
        />
      )
  }

  return (
    <PageContainer variant="viewport">
      {toolbar}
      {view !== 'today' && boardQuery.data && boardQuery.error ? (
        <p className="shrink-0 border-b bg-warning/10 px-4 py-1.5 text-xs text-warning" role="status">
          No se pudo actualizar: se muestran los últimos datos.
        </p>
      ) : null}
      {content}

      <CardCustomizeDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        prefs={prefsQuery.data}
        previewCard={previewCard}
        onSave={async (payload) => {
          await updateCardPrefs.mutateAsync(payload)
          setCustomizeOpen(false)
        }}
        onReset={() => resetCardPrefs.mutateAsync()}
        isSaving={updateCardPrefs.isPending}
        isResetting={resetCardPrefs.isPending}
      />

      <WorkflowColumnsDialog
        open={columnsDialogOpen}
        onOpenChange={setColumnsDialogOpen}
        columns={boardQuery.data?.columns ?? []}
      />

      <FormModal
        open={createModalOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) createIntent.clear()
        }}
        title="Nueva orden de trabajo"
        description="Puedes dejar cliente y vehículo sin asignar y completarlos después."
        formId={CREATE_FORM_ID}
        submitLabel="Crear OT"
        isSubmitting={createForm.isSaving}
        errorMessage={createForm.serverMessage}
        isDirty={createForm.form.formState.isDirty}
        guardNavigation
        draft={createForm.draft}
        maxWidthClassName="max-w-3xl"
      >
        <CreateWorkOrderForm
          state={createForm}
          customers={customersQuery.data ?? []}
          vehicles={vehiclesQuery.data ?? []}
          hideSubmitButton
        />
      </FormModal>
    </PageContainer>
  )
}
