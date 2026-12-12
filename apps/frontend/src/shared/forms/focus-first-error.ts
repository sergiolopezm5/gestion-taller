/** Campos con error: los controles propios llevan `aria-invalid="true"`; `data-invalid` es para los que no pueden. */
const INVALID_SELECTOR = '[aria-invalid="true"], [data-invalid]'

/**
 * Lleva el foco al primer campo con error en el orden del DOM (D-371), también en pickers y
 * switches que no son nativos, y lo centra en pantalla. Espera un frame para que React haya
 * pintado ya el `aria-invalid` de la validación que acaba de fallar. Sirve igual en el cuerpo con
 * scroll de un modal que en `<main>`.
 *
 * Devuelve el elemento enfocado (o `null`) solo para pruebas; llámala sin esperar el resultado.
 */
export function focusFirstError(root?: ParentNode | null): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const scope = root ?? document
      const target = scope.querySelector<HTMLElement>(INVALID_SELECTOR)
      if (!target) {
        resolve(null)
        return
      }
      target.focus({ preventScroll: true })
      target.scrollIntoView?.({ block: 'center' })
      resolve(target)
    })
  })
}
