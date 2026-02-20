import { Button } from '@/components/ui/button'
import type { WorkTask } from '@/features/workTasks/model/types'

export function TaskTimerActions({
  task,
  isCurrentUserAssigned,
  onStart,
  onStop,
  pending,
}: {
  task: WorkTask
  isCurrentUserAssigned: boolean
  onStart: (id: string) => void
  onStop: (id: string) => void
  pending?: boolean
}) {
  const isRunning = Boolean(task.startedAt && !task.finishedAt)

  if (!isCurrentUserAssigned) {
    return <span className="text-xs text-muted-foreground">Assigned to another user</span>
  }

  return isRunning ? (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => onStop(task.id)}>
      Stop
    </Button>
  ) : (
    <Button size="sm" disabled={pending} onClick={() => onStart(task.id)}>
      Start
    </Button>
  )
}
