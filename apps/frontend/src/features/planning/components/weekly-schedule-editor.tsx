import { Copy, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { WEEKDAYS } from '@/features/planning/model/labels'
import { DEFAULT_SPANS, scheduleHours } from '@/features/planning/lib/weekly-schedule'
import type { ScheduleSpan, WeeklySchedule } from '@/features/planning/model/types'
import { cn } from '@/lib/utils'

export function WeeklyScheduleEditor({
  value,
  onChange,
  disabled,
}: {
  value: WeeklySchedule
  onChange: (next: WeeklySchedule) => void
  disabled?: boolean
}) {
  function setDay(key: string, spans: ScheduleSpan[]) {
    onChange({ ...value, [key]: spans })
  }

  function copyToWorkdays(key: string) {
    const spans = value[key] ?? []
    const next = { ...value }
    for (const day of WEEKDAYS.slice(0, 5)) next[day.key] = spans.map((span) => ({ ...span }))
    onChange(next)
  }

  const totalHours = WEEKDAYS.reduce((sum, day) => sum + scheduleHours(value[day.key] ?? []), 0)

  return (
    <div className="space-y-2">
      <ul className="divide-y rounded-surface border">
        {WEEKDAYS.map((day) => {
          const spans = value[day.key] ?? []
          const open = spans.length > 0
          return (
            <li key={day.key} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
              <div className="flex w-36 shrink-0 items-center gap-3 pt-1">
                <Switch
                  checked={open}
                  disabled={disabled}
                  onCheckedChange={(checked) => setDay(day.key, checked ? DEFAULT_SPANS.map((s) => ({ ...s })) : [])}
                  aria-label={`${day.long} abierto`}
                />
                <span className={cn('text-sm font-medium', !open && 'text-muted-foreground')}>{day.long}</span>
              </div>
              {open ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  {spans.map((span, index) => (
                    <div key={index} className="flex items-center gap-1.5 rounded-control border bg-muted/40 px-2 py-1">
                      <Input
                        type="time"
                        value={span.start}
                        disabled={disabled}
                        className="h-8 w-[6.5rem] lg:h-8"
                        aria-label={`${day.long} tramo ${index + 1} inicio`}
                        onChange={(event) =>
                          setDay(day.key, spans.map((s, i) => (i === index ? { ...s, start: event.target.value } : s)))
                        }
                      />
                      <span className="text-muted-foreground">–</span>
                      <Input
                        type="time"
                        value={span.end}
                        disabled={disabled}
                        className="h-8 w-[6.5rem] lg:h-8"
                        aria-label={`${day.long} tramo ${index + 1} fin`}
                        onChange={(event) =>
                          setDay(day.key, spans.map((s, i) => (i === index ? { ...s, end: event.target.value } : s)))
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={disabled}
                        onClick={() => setDay(day.key, spans.filter((_, i) => i !== index))}
                        aria-label="Quitar tramo"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  {spans.length < 4 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      className="gap-1"
                      onClick={() => setDay(day.key, [...spans, { start: spans.at(-1)?.end ?? '15:00', end: '18:00' }])}
                    >
                      <Plus className="h-3.5 w-3.5" /> Tramo
                    </Button>
                  ) : null}
                  <span className="ml-auto text-xs text-muted-foreground">{scheduleHours(spans)} h</span>
                  {day.key === '1' ? (
                    <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs" disabled={disabled} onClick={() => copyToWorkdays('1')}>
                      <Copy className="h-3.5 w-3.5" /> Copiar a L–V
                    </Button>
                  ) : null}
                </div>
              ) : (
                <span className="pt-1 text-sm text-muted-foreground">Cerrado</span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-muted-foreground">Total semanal: {Math.round(totalHours * 10) / 10} h por puesto/mecánico.</p>
    </div>
  )
}
