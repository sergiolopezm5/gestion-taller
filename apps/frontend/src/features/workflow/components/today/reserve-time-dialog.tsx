import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Form, TextFormField } from '@/components/ui/form'
import {
  CUSTOM_CHOICE,
  RESERVE_TIME_LIMITS,
  RESERVE_TIME_QUICK_MINUTES,
  reserveMinutes,
  reserveTimeDefaults,
  reserveTimeFormSchema,
  type ReserveTimeFormValues,
} from '@/features/workflow/model/reserve-time-form-schema'
import { formSubmitHandler } from '@/shared/forms/submit'
import { formatDurationShort } from '@/shared/lib/date-time'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'
import { cn } from '@/lib/utils'

export type ReserveTimeRequest = {
  /** Dónde se va a colocar ("lun 16 · 10:00 · Sergio"). */
  context: string
  /** Trabajos sin tiempo. */
  missing: string[]
  /** Minutos ya conocidos del resto de trabajos que se planifican a la vez. */
  knownMinutes: number
}

/** "¿Cuánto tiempo reservamos?": solo para reservar el hueco en la agenda. */
export function ReserveTimeDialog({
  request,
  busy,
  onCancel,
  onConfirm,
}: {
  request: ReserveTimeRequest | null
  busy?: boolean
  onCancel: () => void
  /** Minutos totales de la visita (lo conocido + lo elegido). */
  onConfirm: (totalMinutes: number) => void
}) {
  const guard = useDirtyGuard({
    open: Boolean(request),
    onOpenChange: (open) => (!open ? onCancel() : undefined),
  })
  return (
    <Dialog open={Boolean(request)} onOpenChange={(open) => (!open ? onCancel() : undefined)}>
      <DialogContent {...guard.dirtyProps} onRequestClose={guard.requestClose} className="max-w-md p-0">
        {request ? <ReserveTimeForm key={request.context + request.missing.join()} request={request} busy={busy} onCancel={() => void guard.requestClose()} onConfirm={onConfirm} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function ReserveTimeForm({
  request,
  busy,
  onCancel,
  onConfirm,
}: {
  request: ReserveTimeRequest
  busy?: boolean
  onCancel: () => void
  onConfirm: (totalMinutes: number) => void
}) {
  const form = useForm<ReserveTimeFormValues>({
    resolver: zodResolver(reserveTimeFormSchema),
    defaultValues: reserveTimeDefaults,
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const values = useWatch({ control: form.control }) as ReserveTimeFormValues
  const custom = values.choice === CUSTOM_CHOICE
  const chosen = reserveMinutes(values)
  const valid = chosen >= RESERVE_TIME_LIMITS.minMinutes && chosen <= RESERVE_TIME_LIMITS.maxMinutes
  const submit = formSubmitHandler(form, (parsed) => onConfirm(request.knownMinutes + reserveMinutes(parsed)))
  const subject =
    request.missing.length === 1 ? `«${request.missing[0]}»` : `${request.missing.length} trabajos sin tiempo (${request.missing.join(', ')})`

  return (
    <Form {...form}>
    <form noValidate onSubmit={submit}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" aria-hidden="true" /> ¿Cuánto tiempo reservamos?
        </DialogTitle>
        <DialogDescription>
          {subject} no tiene tiempo estimado. {request.context}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tiempo">
          {RESERVE_TIME_QUICK_MINUTES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={!custom && values.choice === String(value)}
              className={cn(
                'rounded-control border px-2 py-2 text-sm font-medium',
                !custom && values.choice === String(value) ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted',
              )}
              onClick={() => form.setValue('choice', String(value), { shouldDirty: true })}
            >
              {formatDurationShort(value)}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={custom}
            className={cn(
              'rounded-control border px-2 py-2 text-sm font-medium',
              custom ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted',
            )}
            onClick={() => form.setValue('choice', CUSTOM_CHOICE, { shouldDirty: true })}
          >
            Otro
          </button>
        </div>
        {custom ? (
          <div className="flex items-start gap-2">
            <TextFormField name="hours" label="Horas" type="number" inputMode="numeric" className="w-24" />
            <TextFormField name="mins" label="Minutos" type="number" inputMode="numeric" className="w-24" />
          </div>
        ) : null}
        {request.knownMinutes > 0 ? (
          <p className="text-sm">
            Se reservan <strong>{formatDurationShort(request.knownMinutes + chosen)}</strong> en total (
            {formatDurationShort(request.knownMinutes)} ya estimado del resto).
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">Solo se usa para reservar el hueco en la agenda; no cambia la orden ni la factura.</p>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          Reservar {valid ? formatDurationShort(request.knownMinutes + chosen) : ''}
        </Button>
      </DialogFooter>
    </form>
    </Form>
  )
}
