import { useState } from 'react'
import { validateMinutes } from '@/features/assistant/lib/draft-edits'
import { DurationInput } from '@/shared/ui/duration-input'

/**
 * Tiempo en horas y minutos. Envía al salir del campo entero (no al pasar de horas a minutos)
 * o con Enter, solo si es válido (1 a 2.400 minutos).
 */
export function MinutesField({
  id,
  label,
  value,
  disabled,
  onCommit,
}: {
  id: string
  label: string
  value: number | null
  disabled?: boolean
  onCommit: (minutes: number) => void
}) {
  const [minutes, setMinutes] = useState<number | null>(value)
  const [seen, setSeen] = useState<number | null>(value)
  const [error, setError] = useState<string | null>(null)
  if (value !== seen) {
    setSeen(value)
    setMinutes(value)
    setError(null)
  }

  function commit() {
    if (minutes === value) return
    const result = validateMinutes(minutes)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(null)
    onCommit(result.value)
  }

  return (
    <div
      className="space-y-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) commit()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        }
      }}
    >
      <DurationInput
        id={id}
        variant="inline"
        label={label}
        value={minutes}
        invalid={Boolean(error)}
        disabled={disabled}
        onChange={setMinutes}
      />
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
