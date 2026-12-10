import { useState } from 'react'
import { Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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

const QUICK = [30, 60, 120, 180, 240]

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
  const [minutes, setMinutes] = useState<number | null>(60)
  const [custom, setCustom] = useState(false)
  const [hours, setHours] = useState('1')
  const [mins, setMins] = useState('0')
  const customMinutes = (Number(hours) || 0) * 60 + (Number(mins) || 0)
  const chosen = custom ? customMinutes : (minutes ?? 0)
  const valid = chosen >= 5 && chosen <= 24 * 60
  const subject =
    request.missing.length === 1 ? `«${request.missing[0]}»` : `${request.missing.length} trabajos sin tiempo (${request.missing.join(', ')})`

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) onConfirm(request.knownMinutes + chosen)
      }}
    >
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
          {QUICK.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={!custom && minutes === value}
              className={cn(
                'rounded-control border px-2 py-2 text-sm font-medium',
                !custom && minutes === value ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted',
              )}
              onClick={() => {
                setCustom(false)
                setMinutes(value)
              }}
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
            onClick={() => setCustom(true)}
          >
            Otro
          </button>
        </div>
        {custom ? (
          <div className="flex items-end gap-2">
            <div className="w-24 space-y-1">
              <Label htmlFor="reserve-hours">Horas</Label>
              <Input id="reserve-hours" type="number" min={0} max={24} value={hours} onChange={(event) => setHours(event.target.value)} />
            </div>
            <div className="w-24 space-y-1">
              <Label htmlFor="reserve-minutes">Minutos</Label>
              <Input id="reserve-minutes" type="number" min={0} max={59} step={5} value={mins} onChange={(event) => setMins(event.target.value)} />
            </div>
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
        <Button type="submit" disabled={!valid || busy}>
          Reservar {valid ? formatDurationShort(request.knownMinutes + chosen) : ''}
        </Button>
      </DialogFooter>
    </form>
  )
}
