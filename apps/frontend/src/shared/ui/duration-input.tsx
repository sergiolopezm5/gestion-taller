import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { numberInputNoSpinnerClassName } from '@/shared/lib/input-styles'

function normalizeMinutes(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : null
}

export function DurationInput({
  value,
  onChange,
  onCommit,
  disabled,
  className,
  label = 'Tiempo facturado',
  compact = false,
  variant = 'default',
  invalid = false,
  id,
  dense = false,
}: {
  value: string | number | null | undefined
  onChange?: (minutes: number | null) => void
  onCommit?: (minutes: number | null) => void
  disabled?: boolean
  className?: string
  label?: string
  compact?: boolean
  /** inline: dos números en línea con su sufijo ("h", "min") dentro del campo. */
  variant?: 'default' | 'table-clock' | 'inline'
  /** Marca los campos como inválidos (`aria-invalid`, borde de error). */
  invalid?: boolean
  id?: string
  /** Modo inline más bajo (alineado con campos de 36 px). */
  dense?: boolean
}) {
  const normalized = normalizeMinutes(value)
  const isTableClock = variant === 'table-clock'
  const hideLabels = compact || isTableClock
  const [hours, setHours] = useState(normalized === null ? '' : String(Math.floor(normalized / 60)))
  const [minutes, setMinutes] = useState(normalized === null ? '' : String(normalized % 60))

  useEffect(() => {
    const next = normalizeMinutes(value)
    // Keep the two visible fields synchronized when another record is selected.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHours(next === null ? '' : String(Math.floor(next / 60)))
    setMinutes(next === null ? '' : String(next % 60))
  }, [value])

  function emit(nextHours: string, nextMinutes: string, commit = false) {
    const isEmpty = nextHours === '' && nextMinutes === ''
    const total = isEmpty
      ? null
      : Math.round(
          Math.max(0, Number(nextHours || 0)) * 60 +
            Math.min(59, Math.max(0, Number(nextMinutes || 0))),
        )
    onChange?.(total)
    if (commit) onCommit?.(total)
  }

  if (variant === 'inline') {
    const field = (kind: 'hours' | 'minutes') => {
      const isHours = kind === 'hours'
      return (
        <div className="relative">
          <Input
            id={isHours ? id : undefined}
            type="number"
            inputMode="numeric"
            min={0}
            max={isHours ? undefined : 59}
            step={1}
            placeholder="0"
            value={isHours ? hours : minutes}
            aria-label={`${isHours ? 'Horas' : 'Minutos'} · ${label}`}
            aria-invalid={invalid || undefined}
            className={cn(
              'w-[4.75rem] pr-10 text-right tabular-nums',
              dense ? 'h-9 lg:h-9' : 'h-10 lg:h-10',
              numberInputNoSpinnerClassName,
            )}
            onChange={(event) => {
              const raw = event.target.value
              if (isHours) {
                setHours(raw)
                emit(raw, minutes)
              } else {
                const next = raw === '' ? '' : String(Math.min(59, Math.max(0, Number(raw))))
                setMinutes(next)
                emit(hours, next)
              }
            }}
            onBlur={() => emit(hours, minutes, true)}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground"
          >
            {isHours ? 'h' : 'min'}
          </span>
        </div>
      )
    }
    return (
      <fieldset className={cn('flex shrink-0 items-center gap-1.5', className)} disabled={disabled}>
        <legend className="sr-only">{label}</legend>
        {field('hours')}
        {field('minutes')}
      </fieldset>
    )
  }

  return (
    <fieldset className={cn(hideLabels ? 'space-y-0' : 'space-y-1.5', className)} disabled={disabled}>
      <legend className={cn(
        'text-xs font-medium uppercase tracking-wide text-muted-foreground',
        hideLabels && 'sr-only',
      )}>
        {label}
      </legend>
      <div className={cn(isTableClock ? 'flex items-center justify-center gap-1.5' : 'grid grid-cols-2 gap-2')}>
        <div className={cn(!hideLabels && 'space-y-1')}>
          <Label className={cn('text-xs text-muted-foreground', hideLabels && 'sr-only')}>Horas</Label>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="h"
            value={hours}
            aria-invalid={invalid || undefined}
            className={cn(
              compact && 'h-8 px-1 text-center text-xs',
              isTableClock && 'h-9 w-12 bg-muted/30 px-1 text-center text-sm tabular-nums',
              isTableClock && numberInputNoSpinnerClassName,
            )}
            onChange={(event) => {
              const next = event.target.value
              setHours(next)
              emit(next, minutes)
            }}
            onBlur={() => emit(hours, minutes, true)}
          />
        </div>
        {isTableClock ? (
          <span aria-hidden="true" className="font-semibold text-muted-foreground">:</span>
        ) : null}
        <div className={cn(!hideLabels && 'space-y-1')}>
          <Label className={cn('text-xs text-muted-foreground', hideLabels && 'sr-only')}>Minutos</Label>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            step={1}
            placeholder="min"
            value={minutes}
            aria-invalid={invalid || undefined}
            className={cn(
              compact && 'h-8 px-1 text-center text-xs',
              isTableClock && 'h-9 w-12 bg-muted/30 px-1 text-center text-sm tabular-nums',
              isTableClock && numberInputNoSpinnerClassName,
            )}
            onChange={(event) => {
              const raw = event.target.value
              const next = raw === '' ? '' : String(Math.min(59, Math.max(0, Number(raw))))
              setMinutes(next)
              emit(hours, next)
            }}
            onBlur={() => emit(hours, minutes, true)}
          />
        </div>
      </div>
    </fieldset>
  )
}
