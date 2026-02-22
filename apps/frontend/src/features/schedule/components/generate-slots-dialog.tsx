import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormModal } from '@/shared/ui/form-modal'
import type { TenantSettings } from '@/features/settings/model/types'

type WeekdaysState = Record<number, boolean>

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function mondayOfCurrentWeek() {
  const now = new Date()
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  const weekday = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() - (weekday - 1))
  return d
}

function defaultRange() {
  const monday = mondayOfCurrentWeek()
  const sunday = new Date(monday)
  sunday.setUTCDate(monday.getUTCDate() + 6)
  return { from: isoDate(monday), to: isoDate(sunday) }
}

const defaultWeekdays: WeekdaysState = {
  1: true,
  2: true,
  3: true,
  4: true,
  5: true,
  6: false,
  7: false,
}

export function GenerateSlotsDialog({
  open,
  onOpenChange,
  settings,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: TenantSettings
  isSubmitting?: boolean
  errorMessage?: string
  onSubmit: (payload: {
    from: string
    to: string
    weekdays: number[]
    startTime: string
    endTime: string
    slotMinutes: number
    capacityPerSlotMinutes: number
  }) => void
}) {
  const [range, setRange] = useState(defaultRange)
  const [weekdays, setWeekdays] = useState<WeekdaysState>(defaultWeekdays)
  const [startTime, setStartTime] = useState(settings.workdayStartTime)
  const [endTime, setEndTime] = useState(settings.workdayEndTime)
  const [slotMinutes, setSlotMinutes] = useState(settings.slotMinutes)
  const [capacityPerSlotMinutes, setCapacityPerSlotMinutes] = useState(settings.slotMinutes)

  useEffect(() => {
    if (!open) return
    setRange(defaultRange())
    setWeekdays(defaultWeekdays)
    setStartTime(settings.workdayStartTime)
    setEndTime(settings.workdayEndTime)
    setSlotMinutes(settings.slotMinutes)
    setCapacityPerSlotMinutes(settings.slotMinutes)
  }, [open, settings])

  const weekdayList = useMemo(
    () => Object.entries(weekdays).filter(([, enabled]) => enabled).map(([day]) => Number(day)),
    [weekdays],
  )

  const validationError =
    !range.from || !range.to
      ? 'Debes indicar rango.'
      : range.from > range.to
        ? 'El rango es inválido.'
        : !weekdayList.length
          ? 'Selecciona al menos un día.'
          : startTime >= endTime
            ? 'La hora de inicio debe ser anterior.'
            : slotMinutes <= 0 || capacityPerSlotMinutes <= 0
              ? 'slot/capacity deben ser > 0.'
              : null

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Generar slots por defecto"
      description="Crea o actualiza franjas de capacidad usando la configuración actual del taller."
      formId="generate-slots-form"
      submitLabel="Generar slots"
      isSubmitting={isSubmitting}
      submitDisabled={Boolean(validationError)}
      errorMessage={errorMessage || validationError || undefined}
    >
      <form
        id="generate-slots-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (validationError) return
          onSubmit({
            from: range.from,
            to: range.to,
            weekdays: weekdayList,
            startTime,
            endTime,
            slotMinutes,
            capacityPerSlotMinutes,
          })
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="slots-from">Desde</Label>
            <Input id="slots-from" type="date" value={range.from} onChange={(e) => setRange((prev) => ({ ...prev, from: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="slots-to">Hasta</Label>
            <Input id="slots-to" type="date" value={range.to} onChange={(e) => setRange((prev) => ({ ...prev, to: e.target.value }))} />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Días</Label>
          <div className="flex flex-wrap gap-2">
            {[
              [1, 'Lun'],
              [2, 'Mar'],
              [3, 'Mié'],
              [4, 'Jue'],
              [5, 'Vie'],
              [6, 'Sáb'],
              [7, 'Dom'],
            ].map(([day, label]) => (
              <Button
                key={day}
                type="button"
                variant={weekdays[day as number] ? 'default' : 'outline'}
                size="sm"
                onClick={() =>
                  setWeekdays((prev) => ({ ...prev, [day]: !prev[day as number] }))
                }
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="slots-start">Inicio jornada</Label>
            <Input id="slots-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="slots-end">Fin jornada</Label>
            <Input id="slots-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="slots-minutes">Minutos por franja</Label>
            <Input id="slots-minutes" type="number" min={1} step={1} value={slotMinutes} onChange={(e) => setSlotMinutes(Number(e.target.value || 0))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="slots-capacity">Capacidad por franja (min)</Label>
            <Input
              id="slots-capacity"
              type="number"
              min={1}
              step={1}
              value={capacityPerSlotMinutes}
              onChange={(e) => setCapacityPerSlotMinutes(Number(e.target.value || 0))}
            />
          </div>
        </div>
      </form>
    </FormModal>
  )
}

