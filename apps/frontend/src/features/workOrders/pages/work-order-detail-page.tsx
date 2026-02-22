import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/model/auth-store'
import { WorkOrderPartsTab } from '@/features/workOrderParts/components/work-order-parts-tab'
import { getWorkOrderDetailRequest } from '@/features/workOrders/api/work-orders-api'
import { CreateTaskForm } from '@/features/workTasks/components/create-task-form'
import { TaskList } from '@/features/workTasks/components/task-list'
import { useTaskTimer } from '@/features/workTasks/hooks/use-task-timer'
import { getWorkTasksRequest, updateWorkTaskStatusRequest } from '@/features/workTasks/api/work-tasks-api'
import type { WorkTaskStatus } from '@/features/workTasks/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { formatDate } from '@/shared/lib/format'
import { FormModal } from '@/shared/ui/form-modal'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function WorkOrderDetailPage() {
  const params = useParams<{ id: string }>()
  const orderId = params.id ?? ''
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState<'jobs' | 'parts'>('jobs')
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string>()

  const workOrderQuery = useQuery({
    queryKey: queryKeys.workOrderDetail(orderId),
    queryFn: () => getWorkOrderDetailRequest(orderId),
    enabled: Boolean(orderId),
  })

  const tasksQuery = useQuery({
    queryKey: queryKeys.workTasks(orderId),
    queryFn: () => getWorkTasksRequest(orderId),
    enabled: Boolean(orderId),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkTaskStatus }) => updateWorkTaskStatusRequest(id, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workTasks(orderId) })
    },
  })

  const timer = useTaskTimer(orderId)

  const timerPendingTaskId = timer.startTask.variables ?? timer.stopTask.variables
  const orderError = workOrderQuery.error
  const tasksError = tasksQuery.error || statusMutation.error || timer.startTask.error || timer.stopTask.error

  if (!orderId) {
    return <ErrorState message="Falta el id de la orden de trabajo en la URL." />
  }

  return (
    <section className="space-y-4">
      <header className="space-y-3">
        <Link to="/work-orders" className="text-sm text-primary underline-offset-2 hover:underline">
          Volver a órdenes de trabajo
        </Link>

        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Detalle de orden</h1>
            <p className="text-sm text-muted-foreground">Cabecera de OT + pestañas de trabajo y recambios.</p>
          </div>
        </div>
      </header>

      {user ? (
        <FormModal
          open={isCreateOpen}
          onOpenChange={(open) => {
            setIsCreateOpen(open)
            if (!open) {
              setFormError(undefined)
              setIsSubmitting(false)
            }
          }}
          title="Nueva tarea"
          description="Añade una tarea para esta orden de trabajo."
          formId="create-task-modal-form"
          submitLabel="Guardar tarea"
          isSubmitting={isSubmitting}
          errorMessage={formError}
        >
          <CreateTaskForm
            workOrderId={orderId}
            assignedUserId={user.userId}
            formId="create-task-modal-form"
            hideSubmitButton
            onSuccess={() => {
              setIsCreateOpen(false)
              setFormError(undefined)
            }}
            onSubmittingChange={setIsSubmitting}
            onErrorMessageChange={setFormError}
          />
        </FormModal>
      ) : null}

      {workOrderQuery.isLoading ? <LoadingState label="Cargando orden de trabajo..." /> : null}
      {orderError ? <ErrorState message={orderError.message} /> : null}

      {workOrderQuery.data ? (
        <article className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-2">
          <div>
            <p className="text-xs uppercase text-muted-foreground">Cliente</p>
            <p className="font-medium">{workOrderQuery.data.customer?.name ?? 'Pendiente asignar'}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Vehículo</p>
            <p className="font-medium">{workOrderQuery.data.vehicle?.plate ?? 'Pendiente asignar'}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Estado</p>
            <p className="font-medium">{workOrderQuery.data.status}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Creada</p>
            <p className="font-medium">{formatDate(workOrderQuery.data.createdAt)}</p>
          </div>
          <div className="md:col-span-2">
            <p className="text-xs uppercase text-muted-foreground">Notas</p>
            <p className="font-medium">{workOrderQuery.data.notes || '-'}</p>
          </div>
        </article>
      ) : null}

      <Tabs value={activeTab} onValueChange={(value: string) => setActiveTab(value as 'jobs' | 'parts')}>
        <TabsList className="w-full justify-start gap-2">
          <TabsTrigger value="jobs">Trabajos</TabsTrigger>
          <TabsTrigger value="parts">Recambios</TabsTrigger>
        </TabsList>

        <TabsContent value="jobs" className="space-y-4">
          {user ? (
            <div className="flex justify-end">
              <Button onClick={() => setIsCreateOpen(true)}>Nueva tarea</Button>
            </div>
          ) : null}

          {tasksQuery.isLoading ? <LoadingState label="Cargando tareas..." /> : null}
          {tasksError ? <ErrorState message={tasksError.message} /> : null}

          {tasksQuery.data && user ? (
            <TaskList
              tasks={tasksQuery.data}
              currentUser={user}
              changingStatusId={statusMutation.variables?.id}
              timerPendingTaskId={timerPendingTaskId}
              onStatusChange={(taskId, status) => statusMutation.mutate({ id: taskId, status })}
              onStart={(taskId) => timer.startTask.mutate(taskId)}
              onStop={(taskId) => timer.stopTask.mutate(taskId)}
            />
          ) : null}
        </TabsContent>

        <TabsContent value="parts">
          <WorkOrderPartsTab workOrderId={orderId} />
        </TabsContent>
      </Tabs>
    </section>
  )
}
