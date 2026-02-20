import { useMutation } from '@tanstack/react-query'
import { startWorkTaskRequest, stopWorkTaskRequest } from '@/features/workTasks/api/work-tasks-api'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

export function useTaskTimer(workOrderId: string) {
  const startMutation = useMutation({
    mutationFn: startWorkTaskRequest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workTasks(workOrderId) })
    },
  })

  const stopMutation = useMutation({
    mutationFn: stopWorkTaskRequest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workTasks(workOrderId) })
    },
  })

  return {
    startTask: startMutation,
    stopTask: stopMutation,
  }
}
