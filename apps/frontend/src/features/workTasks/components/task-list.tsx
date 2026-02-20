import type { CurrentUser } from '@/features/auth/model/types'
import { TaskStatusControl } from '@/features/workTasks/components/task-status-control'
import { TaskTimerActions } from '@/features/workTasks/components/task-timer-actions'
import type { WorkTask, WorkTaskStatus } from '@/features/workTasks/model/types'
import { formatMinutes } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function TaskList({
  tasks,
  currentUser,
  changingStatusId,
  timerPendingTaskId,
  onStatusChange,
  onStart,
  onStop,
}: {
  tasks: WorkTask[]
  currentUser: CurrentUser
  changingStatusId?: string
  timerPendingTaskId?: string
  onStatusChange: (taskId: string, status: WorkTaskStatus) => void
  onStart: (taskId: string) => void
  onStop: (taskId: string) => void
}) {
  if (tasks.length === 0) {
    return <EmptyState title="No tasks yet" subtitle="Create the first task in this work order." />
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[980px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Title</th>
            <th className="px-3 py-2">Type</th>
            <th className="px-3 py-2">Assigned</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Timer</th>
            <th className="px-3 py-2">Minutes</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const isCurrentUserAssigned = task.assignedUserId === currentUser.userId

            return (
              <tr key={task.id} className="border-t align-top">
                <td className="px-3 py-2">
                  <p className="font-medium">{task.title}</p>
                  {task.description ? <p className="text-xs text-muted-foreground">{task.description}</p> : null}
                </td>
                <td className="px-3 py-2">{task.type || '-'}</td>
                <td className="px-3 py-2">{task.assignedUserId || '-'}</td>
                <td className="px-3 py-2">
                  <TaskStatusControl
                    status={task.status}
                    disabled={changingStatusId === task.id}
                    onChange={(status) => onStatusChange(task.id, status)}
                  />
                </td>
                <td className="px-3 py-2">
                  <TaskTimerActions
                    task={task}
                    isCurrentUserAssigned={isCurrentUserAssigned}
                    pending={timerPendingTaskId === task.id}
                    onStart={onStart}
                    onStop={onStop}
                  />
                </td>
                <td className="px-3 py-2">{formatMinutes(task.minutesSpent)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
