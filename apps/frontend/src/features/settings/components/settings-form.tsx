import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type {
  AgendaMode,
  TenantSettings,
  UpdateTenantSettingsDto,
} from '@/features/settings/model/types'

const agendaModeOptions: Array<{ value: AgendaMode; label: string; enabled: boolean }> = [
  { value: 'CAPACITY', label: 'CAPACITY', enabled: true },
  { value: 'MECHANICS', label: 'MECHANICS (coming soon)', enabled: false },
  { value: 'BAYS', label: 'BAYS (coming soon)', enabled: false },
  { value: 'MIXED', label: 'MIXED (coming soon)', enabled: false },
]

function toFormState(settings: TenantSettings): UpdateTenantSettingsDto {
  return {
    workdayStartTime: settings.workdayStartTime,
    workdayEndTime: settings.workdayEndTime,
    slotMinutes: settings.slotMinutes,
    agendaMode: settings.agendaMode,
    capacityMode: 'SLOTS',
    defaultDailyCapacityMinutes: settings.defaultDailyCapacityMinutes,
    trackInventory: settings.trackInventory,
    allowNegativeStock: settings.allowNegativeStock,
  }
}

export function SettingsForm({
  settings,
  isSaving,
  serverError,
  onSubmit,
}: {
  settings: TenantSettings
  isSaving: boolean
  serverError?: string
  onSubmit: (payload: UpdateTenantSettingsDto) => void
}) {
  const [form, setForm] = useState<UpdateTenantSettingsDto>(() => toFormState(settings))

  useEffect(() => {
    setForm(toFormState(settings))
  }, [settings])

  const validationError = useMemo(() => {
    if (!form.workdayStartTime || !form.workdayEndTime) return 'Debes completar el horario laboral.'
    if (form.workdayStartTime >= form.workdayEndTime) {
      return 'La hora de inicio debe ser anterior a la hora de fin.'
    }

    if (!Number.isInteger(form.slotMinutes) || form.slotMinutes <= 0) {
      return 'slotMinutes debe ser un entero mayor a 0.'
    }

    if (
      form.defaultDailyCapacityMinutes !== undefined &&
      form.defaultDailyCapacityMinutes !== null &&
      form.defaultDailyCapacityMinutes <= 0
    ) {
      return 'defaultDailyCapacityMinutes debe ser mayor a 0.'
    }

    return null
  }, [form])

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault()
        if (validationError) return
        onSubmit(form)
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="workdayStartTime">Hora inicio jornada</Label>
          <Input
            id="workdayStartTime"
            type="time"
            value={form.workdayStartTime}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, workdayStartTime: event.target.value }))
            }
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="workdayEndTime">Hora fin jornada</Label>
          <Input
            id="workdayEndTime"
            type="time"
            value={form.workdayEndTime}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, workdayEndTime: event.target.value }))
            }
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="slotMinutes">Minutos por franja</Label>
          <Input
            id="slotMinutes"
            type="number"
            min={1}
            step={1}
            value={form.slotMinutes}
            onChange={(event) =>
              setForm((prev) => ({
                ...prev,
                slotMinutes: Number(event.target.value || 0),
              }))
            }
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="agendaMode">Modo de agenda</Label>
          <Select
            id="agendaMode"
            value={form.agendaMode}
            onChange={(event) =>
              setForm((prev) => ({
                ...prev,
                agendaMode: event.target.value as AgendaMode,
              }))
            }
          >
            {agendaModeOptions.map((option) => (
              <option key={option.value} value={option.value} disabled={!option.enabled}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Track inventory</p>
            <p className="text-xs text-muted-foreground">Activa el control de stock en operaciones.</p>
          </div>
          <Switch
            checked={form.trackInventory}
            onCheckedChange={(checked) => setForm((prev) => ({ ...prev, trackInventory: checked }))}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Allow negative stock</p>
            <p className="text-xs text-muted-foreground">Permite consumir stock aunque quede por debajo de 0.</p>
          </div>
          <Switch
            checked={form.allowNegativeStock}
            onCheckedChange={(checked) =>
              setForm((prev) => ({ ...prev, allowNegativeStock: checked }))
            }
          />
        </div>
      </div>

      {validationError ? <p className="text-sm text-destructive">{validationError}</p> : null}
      {serverError ? <p className="text-sm text-destructive">{serverError}</p> : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={Boolean(isSaving || validationError)}>
          {isSaving ? 'Guardando...' : 'Guardar settings'}
        </Button>
      </div>
    </form>
  )
}
