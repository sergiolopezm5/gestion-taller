import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { createWorkTaskRequest } from '@/features/workTasks/api/work-tasks-api'
import { queryKeys } from '@/shared/api/query-keys'

export function CreateTaskForm({
  workOrderId,
  assignedUserId,
  formId = 'create-task-form',
  hideSubmitButton = false,
  onSuccess,
  onSubmittingChange,
  onErrorMessageChange,
}: {
  workOrderId: string
  assignedUserId: string
  formId?: string
  hideSubmitButton?: boolean
  onSuccess?: () => void
  onSubmittingChange?: (isSubmitting: boolean) => void
  onErrorMessageChange?: (message?: string) => void
}) {
  const queryClient = useQueryClient()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState('NORMAL')

  const mutation = useMutation({
    mutationFn: createWorkTaskRequest,
    onSuccess: async () => {
      setTitle('')
      setDescription('')
      setType('NORMAL')
      await queryClient.invalidateQueries({ queryKey: queryKeys.workTasks(workOrderId) })
      onSuccess?.()
    },
  })

  useEffect(() => {
    onSubmittingChange?.(mutation.isPending)
  }, [mutation.isPending, onSubmittingChange])

  useEffect(() => {
    onErrorMessageChange?.(mutation.error?.message)
  }, [mutation.error, onErrorMessageChange])

  return (
    <form
      id={formId}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        mutation.mutate({
          workOrderId,
          title,
          description: description || undefined,
          type,
          assignedUserId,
        })
      }}
    >
      <div className="space-y-1">
        <label className="text-sm font-medium">Título</label>
        <input
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Cambiar aceite, revisión frenos..."
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Descripción</label>
        <input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Detalles opcionales"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <label className="text-sm font-medium">Tipo</label>
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        >
          <option value="NORMAL">Normal</option>
          <option value="URGENT">Urgente</option>
        </select>
      </div>

      {!hideSubmitButton ? (
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Guardando...' : 'Crear tarea'}
        </Button>
      ) : null}

      {!hideSubmitButton && mutation.error ? <p className="text-sm text-destructive">{mutation.error.message}</p> : null}
    </form>
  )
}
