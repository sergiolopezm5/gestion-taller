import type { ReactNode, RefObject } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useVisualViewportRect } from '@/shared/hooks/use-keyboard-inset'

/**
 * Presentación táctil de `EntityPicker` (T-0092, D-507): capa modal a pantalla completa pegada al
 * visual viewport, es decir, a lo que queda por encima del teclado. Un desplegable anclado al layout
 * viewport no sabe del teclado de iOS: la lista quedaba debajo y flotaba al arrastrar.
 *
 * El `Overlay` no es decorativo: en Radix el bloqueo de scroll del fondo vive en él, y es lo que
 * deja inerte el fondo y evita que arrastrar fuera de la lista desplace la vista.
 */
export function EntityPickerSheet({
  open,
  onOpenChange,
  title,
  autoFocusSearch,
  searchInputRef,
  returnFocusRef,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  autoFocusSearch: boolean
  searchInputRef: RefObject<HTMLInputElement | null>
  /** Al cerrar, el foco vuelve aquí (el selector) y no al input proxy que lo tenía al abrir. */
  returnFocusRef: RefObject<HTMLElement | null>
  children: ReactNode
}) {
  const rect = useVisualViewportRect(open)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          aria-modal="true"
          data-entity-picker-sheet
          className={cn('fixed z-50 flex justify-center outline-none', !rect && 'inset-0')}
          style={rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : undefined}
          onOpenAutoFocus={(event) => {
            // El foco ya está en el buscador (lo pasó el input proxy dentro del gesto, D-354): Radix no
            // debe llevárselo a otro sitio. Sin `autoFocusSearch`, al contenedor, sin abrir el teclado.
            event.preventDefault()
            const target = autoFocusSearch ? searchInputRef.current : (event.currentTarget as HTMLElement | null)
            target?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            returnFocusRef.current?.focus({ preventScroll: true })
          }}
          onClick={(event) => {
            // En tablet la columna no llena el ancho: pulsar a los lados cierra, como fuera de un menú.
            if (event.target === event.currentTarget) onOpenChange(false)
          }}
        >
          <div
            className={cn(
              'flex h-full w-full flex-col bg-background md:max-w-lg md:border-x md:shadow-xl',
              // Buscador y addons a 16 px también con `lg`: iOS amplía la vista al enfocar un campo menor.
              'lg:[&_input]:h-11 lg:[&_input]:text-base',
              !rect?.keyboardOpen && 'pb-[var(--safe-area-bottom)]',
            )}
          >
            <div className="flex shrink-0 items-center gap-2 border-b pl-4 pr-1 pt-[var(--safe-area-top)]">
              <DialogPrimitive.Title className="min-w-0 flex-1 truncate py-3 text-base font-semibold">
                {title}
              </DialogPrimitive.Title>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-11 w-11 shrink-0"
                onClick={() => onOpenChange(false)}
              >
                <X className="h-5 w-5" />
                <span className="sr-only">Cerrar</span>
              </Button>
            </div>
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
