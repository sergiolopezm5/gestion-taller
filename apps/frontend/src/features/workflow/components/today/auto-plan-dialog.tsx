import { useEffect, useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useAutoPlan } from '@/features/workflow/hooks/use-shop-day'
import type { AutoPlanResult } from '@/features/workflow/model/shop-day-types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatClock } from '@/shared/lib/date-time'
import { LoadingState } from '@/shared/ui/states'

/** Propuesta de organización del día: se revisa y se aplica con un clic. */
export function AutoPlanDialog({ date, open, onOpenChange }: { date: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const mutation = useAutoPlan()
  const [includeBacklog, setIncludeBacklog] = useState(true)
  const [proposal, setProposal] = useState<AutoPlanResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError(null)
    setProposal(null)
    mutation
      .mutateAsync({ date, apply: false, includeBacklog })
      .then((result) => !cancelled && setProposal(result))
      .catch((nextError) => !cancelled && setError(getErrorMessage(nextError)))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, date, includeBacklog])

  async function apply() {
    setError(null)
    try {
      await mutation.mutateAsync({ date, apply: true, includeBacklog })
      onOpenChange(false)
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Organizar automáticamente
          </DialogTitle>
          <DialogDescription>
            Reparte el trabajo del día por prioridad y fecha de entrega, sin solapes y respetando horarios, ausencias y elevadores.
            Lo que se ha movido a mano (fijado) no se toca.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 p-4">
          <label className="flex items-center justify-between gap-3 rounded-control border p-3">
            <span className="text-sm">Incluir trabajo pendiente sin fecha (“Por organizar”)</span>
            <Switch checked={includeBacklog} onCheckedChange={setIncludeBacklog} />
          </label>
          {mutation.isPending && !proposal ? <LoadingState label="Calculando propuesta…" /> : null}
          {proposal ? (
            proposal.moves.length === 0 ? (
              <p className="rounded-control bg-muted/50 p-3 text-sm">El día ya está bien organizado: no hay cambios que proponer.</p>
            ) : (
              <ul className="max-h-80 divide-y overflow-y-auto rounded-control border">
                {proposal.moves.map((move) => (
                  <li key={move.slotId} className="flex flex-wrap items-center gap-2 p-2.5 text-sm">
                    <span className="font-mono font-bold">{move.plate ?? '—'}</span>
                    <span className="min-w-0 flex-1 truncate">{move.label}</span>
                    <span className="text-muted-foreground">
                      {move.from.startAt ? formatClock(move.from.startAt) : 'sin fecha'}
                      {move.from.mechanicName ? ` · ${move.from.mechanicName}` : ''}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-medium">
                      {formatClock(move.to.startAt)}
                      {move.to.mechanicName ? ` · ${move.to.mechanicName}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {proposal?.unplaced.length ? (
            <p className="text-sm text-warning">
              Sin hueco hoy: {proposal.unplaced.map((u) => u.label).join(', ')}. Muévelos a otro día desde la Agenda.
            </p>
          ) : null}
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={mutation.isPending || !proposal || proposal.moves.length === 0} onClick={() => void apply()}>
            Aplicar {proposal?.moves.length ? `${proposal.moves.length} cambios` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
