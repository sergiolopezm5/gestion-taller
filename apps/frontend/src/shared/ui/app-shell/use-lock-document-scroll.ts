import { useEffect } from 'react'
import { readKeyboardInset } from '@/shared/hooks/use-keyboard-inset'

export const APP_SHELL_LOCKED_CLASS = 'app-shell-locked'
/** Atributo en `<html>` mientras el teclado virtual está abierto (oculta la barra inferior). */
export const KEYBOARD_OPEN_ATTR = 'data-keyboard-open'
/** Variable CSS con el alto del teclado: la raíz del shell la usa como `bottom`. */
export const KEYBOARD_INSET_VAR = '--keyboard-inset'

type Listener = () => void

interface ViewportLike {
  addEventListener: (type: string, listener: Listener) => void
  removeEventListener: (type: string, listener: Listener) => void
}

export interface ScrollResetWindow {
  scrollY: number
  scrollTo: (x: number, y: number) => void
  addEventListener: (type: string, listener: Listener) => void
  removeEventListener: (type: string, listener: Listener) => void
  visualViewport?: ViewportLike | null
  requestAnimationFrame?: (callback: () => void) => number
  cancelAnimationFrame?: (handle: number) => void
}

/**
 * Red de seguridad: si iOS desplaza el documento al enfocar un campo, lo devuelve a 0.
 * En `focusout` se difiere un frame por si el foco pasa a otro campo. Devuelve la limpieza.
 */
export function attachScrollReset(win: ScrollResetWindow): () => void {
  const reset = () => {
    if (win.scrollY !== 0) win.scrollTo(0, 0)
  }
  let pending: number | null = null

  const onFocusOut = () => {
    if (!win.requestAnimationFrame) {
      reset()
      return
    }
    if (pending !== null) win.cancelAnimationFrame?.(pending)
    pending = win.requestAnimationFrame(() => {
      pending = null
      reset()
    })
  }

  const viewport = win.visualViewport ?? null
  win.addEventListener('focusout', onFocusOut)
  viewport?.addEventListener('resize', reset)
  viewport?.addEventListener('scroll', reset)

  return () => {
    win.removeEventListener('focusout', onFocusOut)
    viewport?.removeEventListener('resize', reset)
    viewport?.removeEventListener('scroll', reset)
    if (pending !== null) win.cancelAnimationFrame?.(pending)
    pending = null
  }
}

export interface RevealInput {
  elTop: number
  elBottom: number
  viewTop: number
  viewBottom: number
  scrollTop: number
  margin?: number
}

/**
 * `scrollTop` que deja el elemento enfocado a la vista dentro de su contenedor con scroll.
 * Si no cabe entero, manda su parte de arriba (donde está el cursor al enfocar).
 */
export function computeRevealScrollTop({
  elTop,
  elBottom,
  viewTop,
  viewBottom,
  scrollTop,
  margin = 16,
}: RevealInput): number {
  const available = viewBottom - viewTop - margin * 2
  if (elBottom - elTop > available || elTop - margin < viewTop) {
    return Math.max(0, scrollTop - (viewTop + margin - elTop))
  }
  if (elBottom + margin > viewBottom) {
    return scrollTop + (elBottom + margin - viewBottom)
  }
  return scrollTop
}

function revealFocusedInMain() {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) return
  const main = el.closest('main')
  if (!main) return
  const viewport = window.visualViewport
  const elRect = el.getBoundingClientRect()
  const mainRect = main.getBoundingClientRect()
  const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
  const next = computeRevealScrollTop({
    elTop: elRect.top,
    elBottom: elRect.bottom,
    viewTop: mainRect.top,
    viewBottom: Math.min(mainRect.bottom, visibleBottom),
    scrollTop: main.scrollTop,
  })
  if (next !== main.scrollTop) main.scrollTo({ top: next })
}

/**
 * Con el teclado abierto el shell se encoge hasta su borde (como una app nativa): el topbar no se
 * mueve, la barra inferior se oculta y el campo enfocado se trae a la vista dentro de `<main>`.
 */
function attachShellKeyboard(): () => void {
  const viewport = window.visualViewport
  if (!viewport) return () => {}
  const root = document.documentElement
  let inset = 0
  let frame: number | null = null

  const scheduleReveal = () => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      frame = null
      revealFocusedInMain()
    })
  }

  const update = () => {
    const next = readKeyboardInset()
    if (next === inset) return
    inset = next
    root.style.setProperty(KEYBOARD_INSET_VAR, `${next}px`)
    root.toggleAttribute(KEYBOARD_OPEN_ATTR, next > 0)
    if (next > 0) scheduleReveal()
  }

  const onFocusIn = () => {
    if (inset > 0) scheduleReveal()
  }

  update()
  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', update)
  window.addEventListener('focusin', onFocusIn)

  return () => {
    viewport.removeEventListener('resize', update)
    viewport.removeEventListener('scroll', update)
    window.removeEventListener('focusin', onFocusIn)
    if (frame !== null) cancelAnimationFrame(frame)
    root.style.removeProperty(KEYBOARD_INSET_VAR)
    root.removeAttribute(KEYBOARD_OPEN_ATTR)
  }
}

/** Bloquea el scroll del documento mientras el shell privado está montado (D-316). */
export function useLockDocumentScroll() {
  useEffect(() => {
    const root = document.documentElement
    root.classList.add(APP_SHELL_LOCKED_CLASS)
    const detachReset = attachScrollReset(window as unknown as ScrollResetWindow)
    const detachKeyboard = attachShellKeyboard()
    return () => {
      detachKeyboard()
      detachReset()
      root.classList.remove(APP_SHELL_LOCKED_CLASS)
    }
  }, [])
}
