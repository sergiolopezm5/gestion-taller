import { Button } from '@/components/ui/button'
import { formatClock } from '@/shared/lib/date-time'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export type DraftModalState = {
  /** Instante (ms) en que se guardó el borrador recuperado; `null` si el formulario empezó limpio. */
  restoredAt: number | null
  /** La firma no cupo al guardar: hay que firmar de nuevo. */
  signatureDropped: boolean
  /** Guarda el borrador ya (cierre por navegación, «Actualizar», aviso push). */
  flush: () => void
  /** Borra el borrador y no vuelve a guardar hasta la siguiente apertura. */
  clear: () => void
  /** Vuelve el formulario a sus valores iniciales (tras confirmar «Empezar de cero»). */
  onStartOver: () => void
}

function describeWhen(savedAt: number, now = new Date()) {
  const date = new Date(savedAt)
  if (date.toDateString() === now.toDateString()) return `de las ${formatClock(date)}`
  const pad = (n: number) => String(n).padStart(2, '0')
  return `del ${pad(date.getDate())}/${pad(date.getMonth() + 1)} a las ${formatClock(date)}`
}

/** Aviso dentro del modal cuando el formulario se ha rellenado con un borrador (T-0080). */
export function DraftRestoredNotice({ draft }: { draft: DraftModalState }) {
  const { confirm } = useAppAlert()
  if (draft.restoredAt === null) return null

  const startOver = async () => {
    const ok = await confirm({
      tone: 'warning',
      title: '¿Empezar de cero?',
      description: 'Se borrará el borrador y el formulario quedará vacío.',
      confirmAction: { label: 'Empezar de cero' },
    })
    if (!ok) return
    draft.clear()
    draft.onStartOver()
  }

  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-info/30 bg-info/5 px-3 py-2 text-sm text-foreground"
    >
      <p>
        Recuperado el borrador {describeWhen(draft.restoredAt)}.
        {draft.signatureDropped ? ' La firma no se pudo guardar: vuelve a firmar.' : ''}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={() => void startOver()}>
        Empezar de cero
      </Button>
    </div>
  )
}
