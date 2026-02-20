import type { WorkTaskStatus } from '@/features/workTasks/model/types'

const options: WorkTaskStatus[] = ['PENDING', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED']

export function TaskStatusControl({
  status,
  disabled,
  onChange,
}: {
  status: WorkTaskStatus
  disabled?: boolean
  onChange: (status: WorkTaskStatus) => void
}) {
  return (
    <select
      value={status}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as WorkTaskStatus)}
      className="rounded-md border bg-background px-2 py-1 text-xs"
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}
