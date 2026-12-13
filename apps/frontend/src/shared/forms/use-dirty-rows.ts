import { useCallback, useEffect, useState } from 'react'

/** Avisa de si una fila (con su propio `useForm`) tiene cambios sin guardar. */
export type ReportRowDirty = (rowId: string, dirty: boolean) => void

/**
 * Lleva la cuenta de las filas de un diálogo con cambios sin guardar, para que el modal pregunte
 * «¿Descartar cambios?» solo por lo que se perdería de verdad y no por filas ya guardadas.
 * Cada fila avisa con `useReportRowDirty`.
 */
export function useDirtyRows() {
  const [dirtyIds, setDirtyIds] = useState<ReadonlySet<string>>(() => new Set())
  const report = useCallback<ReportRowDirty>((rowId, dirty) => {
    setDirtyIds((current) => {
      if (current.has(rowId) === dirty) return current
      const next = new Set(current)
      if (dirty) next.add(rowId)
      else next.delete(rowId)
      return next
    })
  }, [])
  return { hasDirtyRows: dirtyIds.size > 0, report }
}

/** La fila comunica su estado «sucio» y se da de baja al desmontarse. */
export function useReportRowDirty(report: ReportRowDirty | undefined, rowId: string, dirty: boolean) {
  useEffect(() => {
    report?.(rowId, dirty)
  }, [report, rowId, dirty])
  useEffect(() => () => report?.(rowId, false), [report, rowId])
}
