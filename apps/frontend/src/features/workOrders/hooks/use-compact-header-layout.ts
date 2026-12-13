import { useEffect, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import {
  computeCompactHeaderLayout,
  fallbackCompactHeaderLayout,
  type CompactHeaderLayout,
} from '@/features/workOrders/lib/compact-header-layout'

/** Hueco entre el icono y el texto de la prioridad (`gap-1.5`). */
const PRIORITY_INNER_GAP = 6

/**
 * Reparto de la cabecera compacta del móvil (D-335) a partir de anchos reales.
 *
 * Mientras `measuring` es `true`, la cabecera pinta todo en la primera línea,
 * sin encoger y con los envoltorios `data-hl` (status, priority, shelf, date,
 * tag, add); antes de pintar (`useLayoutEffect`) se miden y se calcula el
 * reparto con `computeCompactHeaderLayout`. Se vuelve a medir al cambiar el
 * ancho de la fila o la `trialKey`.
 */
export function useCompactHeaderLayout(
  rowRef: RefObject<HTMLElement | null>,
  {
    enabled,
    priorityCandidate,
    tagCount,
    trialKey,
  }: { enabled: boolean; priorityCandidate: boolean; tagCount: number; trialKey: string },
) {
  const [width, setWidth] = useState<number | null>(null)
  const key = `${enabled ? 1 : 0}|${priorityCandidate ? 1 : 0}|${trialKey}|${width ?? ''}`
  const [state, setState] = useState<{ key: string; layout: CompactHeaderLayout | null }>({ key, layout: null })
  // Nueva medida al cambiar lo que se mide (patrón "ajustar estado al renderizar").
  if (state.key !== key) setState({ key, layout: null })
  const measuring = enabled && state.layout === null

  useEffect(() => {
    const element = rowRef.current
    if (!enabled || !element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [enabled, rowRef])

  useLayoutEffect(() => {
    if (!measuring) return
    const element = rowRef.current
    let layout = fallbackCompactHeaderLayout(tagCount)
    if (element) {
      const widthOf = (target: Element | null) => (target ? target.getBoundingClientRect().width : null)
      const item = (name: string) => element.querySelector(`[data-hl="${name}"]`)
      const priorityWidth = widthOf(item('priority')) ?? 0
      const extraWidth = widthOf(item('priority')?.querySelector('[data-priority-extra]') ?? null)
      const hasExtra = priorityCandidate && extraWidth != null && extraWidth > 0
      layout = computeCompactHeaderLayout({
        row: element.clientWidth,
        status: widthOf(item('status')) ?? 0,
        priorityShort: hasExtra ? priorityWidth - extraWidth - PRIORITY_INNER_GAP : priorityWidth,
        priorityLong: hasExtra ? priorityWidth : null,
        shelf: widthOf(item('shelf')),
        date: widthOf(item('date')),
        tags: Array.from(element.querySelectorAll('[data-hl="tag"]')).map((tag) => tag.getBoundingClientRect().width),
        add: widthOf(item('add')),
      })
    }
    // Medir el layout y corregir antes de pintar es justo el caso de useLayoutEffect.
    setState((current) => ({ ...current, layout }))
  }, [measuring, priorityCandidate, rowRef, tagCount])

  return { measuring, layout: state.layout ?? fallbackCompactHeaderLayout(tagCount) }
}
