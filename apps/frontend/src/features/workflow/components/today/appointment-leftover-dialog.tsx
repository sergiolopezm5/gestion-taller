import { CalendarPlus, Car } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export type AppointmentLeftoverRequest = {
  appointmentId: string
  plate: string | null
  /** Lo que queda con fecha. */
  planned: string[]
  /** Lo que se queda sin fecha. */
  leftover: Array<{ id: string; name: string }>
}

function names(list: string[]) {
  if (list.length <= 1) return `«${list[0] ?? ''}»`
  return `${list.slice(0, -1).map((name) => `«${name}»`).join(', ')} y «${list[list.length - 1]}»`
}

/**
 * Una cita queda con unos trabajos con fecha y otros sin fecha: ¿se harán en
 * la misma visita del coche o en otra (cita aparte)?
 */
export function AppointmentLeftoverDialog({
  request,
  busy,
  onSameVisit,
  onOtherVisit,
}: {
  request: AppointmentLeftoverRequest | null
  busy?: boolean
  onSameVisit: () => void
  onOtherVisit: () => void
}) {
  const leftover = request?.leftover.map((job) => job.name) ?? []
  const plural = leftover.length > 1
  return (
    <Dialog open={Boolean(request)} onOpenChange={(open) => (!open ? onSameVisit() : undefined)}>
      <DialogContent className="max-w-md p-0">
        {request ? (
          <>
            <DialogHeader>
              <DialogTitle className="break-words">
                {request.planned.length ? `${names(request.planned)} queda planificado.` : 'Queda sin fecha.'} ¿Y {names(leftover)}?
              </DialogTitle>
              <DialogDescription>
                {request.plate ? `${request.plate}: ` : ''}
                {plural ? 'Estos trabajos se quedan' : 'Este trabajo se queda'} sin fecha. ¿Se {plural ? 'harán' : 'hará'} cuando venga el coche o en otra visita?
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2 p-4">
              <button
                type="button"
                disabled={busy}
                className="flex items-start gap-3 rounded-control border p-3 text-left hover:bg-muted disabled:opacity-60"
                onClick={onSameVisit}
              >
                <Car className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <span className="block font-medium">En la misma visita del coche</span>
                  <span className="block text-sm text-muted-foreground">
                    Sigue en esta cita, sin fecha. Cuando llegue el coche lo verás en «En el taller» para planificarlo.
                  </span>
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                className="flex items-start gap-3 rounded-control border p-3 text-left hover:bg-muted disabled:opacity-60"
                onClick={onOtherVisit}
              >
                <CalendarPlus className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <span className="block font-medium">En otra visita</span>
                  <span className="block text-sm text-muted-foreground">
                    Se crea una cita aparte, sin fecha, para que el coche vuelva otro día. La verás en «Sin fecha».
                  </span>
                </span>
              </button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
