import { useFormContext, useWatch } from 'react-hook-form'
import { Controller } from 'react-hook-form'
import { Switch } from '@/components/ui/switch'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { WeeklyScheduleEditor } from '@/features/planning/components/weekly-schedule-editor'
import { normalizeWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import { MECHANIC_COLORS } from '@/features/planning/model/labels'
import type { WeeklySchedule } from '@/features/planning/model/types'
import { scheduleDayFieldPaths, weeklyScheduleEditorErrors } from '@/features/planning/model/weekly-schedule-schema'
import { USER_LIMITS as L } from '@/features/users/model/limits'
import type { TenantUserFormValues } from '@/features/users/model/tenant-user-form-schema'
import { cn } from '@/lib/utils'

/** Sección «Planificación» del formulario de usuario: agenda, color, rendimiento y horario propio. */
export function TenantUserPlanningFields({ shopSchedule }: { shopSchedule?: WeeklySchedule }) {
  const form = useFormContext<TenantUserFormValues>()
  const isSchedulable = useWatch({ control: form.control, name: 'isSchedulable' })
  const ownSchedule = useWatch({ control: form.control, name: 'ownSchedule' })
  const scheduleErrors = weeklyScheduleEditorErrors(form.formState.errors.weeklySchedule)

  return (
    <fieldset className="space-y-3 rounded-control border p-3">
      <legend className="px-1 text-sm font-medium">Planificación</legend>
      <FormField
        name="isSchedulable"
        render={({ field }) => (
          <FormItem>
            <label className="flex items-start justify-between gap-3">
              <span>
                <span className="block text-sm">Recibe trabajo en la agenda</span>
                <span className="block text-xs text-muted-foreground">
                  Aparece como fila en la vista Hoy y suma capacidad al taller.
                </span>
              </span>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </label>
          </FormItem>
        )}
      />
      {isSchedulable ? (
        <>
          <FormField
            name="calendarColor"
            render={({ field }) => (
              <FormItem className="space-y-1.5">
                <span className="text-sm font-medium">Color en el calendario</span>
                <div className="flex flex-wrap gap-2">
                  {MECHANIC_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => field.onChange(color)}
                      className={cn(
                        'h-7 w-7 rounded-full border-2',
                        field.value === color ? 'border-foreground' : 'border-transparent',
                      )}
                      style={{ backgroundColor: color }}
                      aria-label={`Color ${color}`}
                      aria-pressed={field.value === color}
                    />
                  ))}
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            name="productivityPercent"
            render={({ field }) => (
              <FormItem className="space-y-1.5">
                <FormLabel className="font-normal">
                  Rendimiento: {field.value}% de su jornada es trabajo facturable
                </FormLabel>
                <FormControl>
                  <input
                    name={field.name}
                    ref={field.ref}
                    type="range"
                    min={L.productivityMin}
                    max={L.productivityMax}
                    step={5}
                    value={field.value}
                    onChange={(event) => field.onChange(Number(event.target.value))}
                    onBlur={field.onBlur}
                    className="w-full accent-[hsl(var(--primary))]"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            name="ownSchedule"
            render={({ field }) => (
              <FormItem>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm">Horario propio (si no, usa el del taller)</span>
                  <Switch
                    checked={field.value}
                    onCheckedChange={(checked) => {
                      field.onChange(checked)
                      if (checked) {
                        form.setValue('weeklySchedule', normalizeWeeklySchedule(null, shopSchedule), { shouldDirty: true })
                      }
                    }}
                  />
                </label>
              </FormItem>
            )}
          />
          {ownSchedule ? (
            <Controller
              control={form.control}
              name="weeklySchedule"
              render={({ field }) => (
                <WeeklyScheduleEditor
                  idPrefix="tenant-user-schedule"
                  value={field.value}
                  onChange={field.onChange}
                  errors={scheduleErrors}
                  onDayBlur={(day) => {
                    // Por campo: `trigger('weeklySchedule.N')` no valida bien los objetos en RHF.
                    void form.trigger(scheduleDayFieldPaths(form.getValues('weeklySchedule'), day) as never)
                  }}
                />
              )}
            />
          ) : null}
        </>
      ) : null}
    </fieldset>
  )
}
