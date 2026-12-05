import { useState } from 'react'
import { Clock, Search, TimerOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAutoPlaceWorkSlot, useUpdateWorkSlot } from '@/features/planning/hooks/use-planning'
import type { WorkSlot } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { toDateOnly } from '@/shared/lib/date-time'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** «Poner hora» a una visita de solo día: hora elegida o primer hueco libre de su día. */
export function GiveTimeActions({ slot }: { slot: WorkSlot }) {
  const { alert } = useAppAlert()
  const update = useUpdateWorkSlot()
  const autoPlace = useAutoPlaceWorkSlot()
  const [time, setTime] = useState('')
  const busy = update.isPending || autoPlace.isPending
  const day = slot.scheduledDate

  async function putTime() {
    if (!day || !time) return
    try {
      const result = await update.mutateAsync({ id: slot.id, payload: { startAt: new Date(`${day}T${time}`).toISOString() } })
      if (result.warnings?.length) await alert({ tone: 'warning', title: 'Hora puesta con avisos', description: result.warnings.join('. ') })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo poner la hora', description: getErrorMessage(error) })
    }
  }

  async function findGap() {
    try {
      const result = await autoPlace.mutateAsync(slot.id)
      if (result.warnings?.length) await alert({ tone: 'warning', title: 'Hora puesta con avisos', description: result.warnings.join('. ') })
    } catch (error) {
      // 409: no cabe en su día; la visita sigue sin hora.
      await alert({ tone: 'warning', title: 'No hay hueco ese día', description: getErrorMessage(error) })
    }
  }

  return (
    <div className="mt-2 space-y-2 rounded-control border border-dashed border-primary/40 bg-primary/5 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="time"
          step={900}
          value={time}
          aria-label="Hora de la visita"
          onChange={(event) => setTime(event.target.value)}
          className="h-9 w-[6.75rem] lg:h-9"
        />
        <Button type="button" size="sm" className="gap-1.5" disabled={busy || !time} onClick={() => void putTime()}>
          <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Poner hora
        </Button>
        <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => void findGap()}>
          <Search className="h-3.5 w-3.5" aria-hidden="true" /> Buscar hueco ese día
        </Button>
      </div>
    </div>
  )
}

/** «Quitar hora»: la visita se queda solo con su día. */
export function RemoveTimeButton({ slot, onDone }: { slot: WorkSlot; onDone?: () => void }) {
  const { alert, confirm } = useAppAlert()
  const update = useUpdateWorkSlot()
  if (!slot.startAt) return null
  const startAt = slot.startAt

  async function removeTime() {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Quitar la hora',
      description: 'La visita se queda solo con el día, sin hora ni elevador asignado. Podrás volver a darle hora cuando se sepa.',
      confirmAction: { label: 'Quitar hora' },
    })
    if (!accepted) return
    try {
      const result = await update.mutateAsync({ id: slot.id, payload: { scheduledDate: toDateOnly(new Date(startAt)) } })
      if (result.warnings?.length) await alert({ tone: 'warning', title: 'Hora quitada con avisos', description: result.warnings.join('. ') })
      onDone?.()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo quitar la hora', description: getErrorMessage(error) })
    }
  }

  return (
    <Button type="button" variant="outline" className="w-full gap-2" disabled={update.isPending} onClick={() => void removeTime()}>
      <TimerOff className="h-4 w-4" aria-hidden="true" /> Quitar hora
    </Button>
  )
}
