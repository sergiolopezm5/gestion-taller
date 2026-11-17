import { Check, Info, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { describeEstimate } from '@/features/estimations/model/describe'
import type { JobEstimateView } from '@/features/estimations/model/types'
import { formatDurationShort } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

/** Sugerencia de tiempo para un trabajo, con su origen y un botón para usarla. */
export function EstimateSuggestion({
  job,
  accepted,
  onAccept,
}: {
  job: JobEstimateView
  accepted: boolean
  onAccept: () => void
}) {
  const suggestion = job.suggestion
  if (!suggestion) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Sin datos para estimarlo todavía: indica el tiempo a mano.
          {job.requiresBay ? ' Probablemente necesita elevador.' : ''}
        </span>
      </p>
    )
  }
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-control border px-2.5 py-1.5 text-xs',
        accepted ? 'border-success/40 bg-success/5' : 'border-primary/30 bg-primary/5',
      )}
    >
      <span className="font-semibold tabular-nums text-foreground">{formatDurationShort(suggestion.minutes)}</span>
      <span className="min-w-0 flex-1 text-muted-foreground">{describeEstimate(job)}</span>
      {suggestion.requiresBay ? (
        <span className="inline-flex items-center gap-1 font-medium text-foreground">
          <Wrench className="h-3 w-3" /> Elevador
        </span>
      ) : null}
      {accepted ? (
        <span className="inline-flex items-center gap-1 font-medium text-success">
          <Check className="h-3.5 w-3.5" /> Aplicado
        </span>
      ) : (
        <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onAccept}>
          Usar
        </Button>
      )}
    </div>
  )
}
