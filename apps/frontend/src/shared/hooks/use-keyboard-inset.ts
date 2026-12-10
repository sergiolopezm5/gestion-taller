import { useEffect, useState } from 'react'

export interface KeyboardInsetInput {
  /** Alto del bloque de referencia de los elementos `position: fixed` (lo que mide `bottom: 0`). */
  layoutHeight: number
  vvHeight: number
  vvOffsetTop: number
}

/** Alto tapado por el teclado en píxeles; 0 si no supera el umbral. */
export function computeKeyboardInset(
  { layoutHeight, vvHeight, vvOffsetTop }: KeyboardInsetInput,
  threshold = 80,
): number {
  const obscured = Math.max(0, layoutHeight - vvHeight - vvOffsetTop)
  return obscured > threshold ? Math.round(obscured) : 0
}

let layoutSentinel: HTMLDivElement | null = null

/**
 * Alto real del bloque de referencia de `position: fixed`, medido con un elemento fijo invisible.
 * En iOS `window.innerHeight` no siempre coincide con ese bloque (barras del navegador), y un
 * desfase ahí deja un hueco entre el drawer y el teclado.
 */
export function readLayoutHeight(): number {
  if (typeof document === 'undefined') return 0
  if (!layoutSentinel || !layoutSentinel.isConnected) {
    layoutSentinel = document.createElement('div')
    layoutSentinel.setAttribute('aria-hidden', 'true')
    layoutSentinel.style.cssText =
      'position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none'
    document.body.appendChild(layoutSentinel)
  }
  const bottom = layoutSentinel.getBoundingClientRect().bottom
  return bottom > 0 ? bottom : window.innerHeight
}

/** Teclado virtual en este momento (0 si no hay `visualViewport` o está cerrado). */
export function readKeyboardInset(): number {
  if (typeof window === 'undefined' || !window.visualViewport) return 0
  const viewport = window.visualViewport
  return computeKeyboardInset({
    layoutHeight: readLayoutHeight(),
    vvHeight: viewport.height,
    vvOffsetTop: viewport.offsetTop,
  })
}

/** Alto del teclado virtual mientras `open`; vuelve a 0 al cerrar. */
export function useKeyboardInset(open: boolean): number {
  const [inset, setInset] = useState(0)

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !window.visualViewport) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInset(0)
      return
    }
    const viewport = window.visualViewport
    const update = () => setInset(readKeyboardInset())
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      setInset(0)
    }
  }, [open])

  return inset
}
