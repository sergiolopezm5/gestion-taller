import type { HistoryStats, JobEstimateView } from '@/features/estimations/model/types'
import { formatDurationShort } from '@/shared/lib/date-time'

const LEVEL_TEXT: Record<HistoryStats['level'], string> = {
  ENGINE: 'este modelo y motor',
  MODEL: 'este modelo',
  BRAND: 'esta marca',
  ANY: 'cualquier vehículo',
}

export const CONFIDENCE_LABELS = { high: 'alta', medium: 'media', low: 'baja' } as const

/** "Histórico: 12 casos en este modelo, hasta 2 h" / "IA · confianza media". */
export function describeEstimate(job: JobEstimateView) {
  const suggestion = job.suggestion
  if (!suggestion) return null
  switch (suggestion.source) {
    case 'HISTORY': {
      const history = job.history!
      const range = history.p75Minutes > history.medianMinutes ? `, hasta ${formatDurationShort(history.p75Minutes)}` : ''
      return `Histórico del taller: ${history.cases} caso${history.cases === 1 ? '' : 's'} en ${LEVEL_TEXT[history.level]}${range}`
    }
    case 'AI':
      return `IA · confianza ${CONFIDENCE_LABELS[suggestion.confidence]}${job.ai?.assumptions ? ` · ${job.ai.assumptions}` : ''}`
    case 'TEMPLATE':
      return 'Tiempo de la plantilla'
    default:
      return null
  }
}
