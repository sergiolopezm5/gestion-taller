import { useEffect, useState, type ReactNode, type UIEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPortal,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { useKeyboardInset } from '@/shared/hooks/use-keyboard-inset'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'

const COMPACT_SNAP = 0.45
const EXPANDED_SNAP = 1
/** Hueco mínimo para el primer pintado (antes de medir el pie) y aire entre el contenido y el pie. */
const FOOTER_FLOOR = '5.5rem'
const FOOTER_GAP = '1rem'

export function AdaptiveDrawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  initialSnap = 'expanded',
  contentClassName,
  onRequestClose,
  isDirty,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  initialSnap?: 'compact' | 'expanded'
  contentClassName?: string
  /**
   * Cierre propio: si viene, manda sobre «¿Descartar cambios?» (el llamador confirma por su cuenta).
   * Devuelve `true` para cerrar.
   */
  onRequestClose?: () => boolean | Promise<boolean>
  /** Fuerza el estado «con cambios»; `false` en paneles con autoguardado. */
  isDirty?: boolean
}) {
  const initialPoint = initialSnap === 'compact' ? COMPACT_SNAP : EXPANDED_SNAP
  const [activeSnapPoint, setActiveSnapPoint] = useState<number | string | null>(initialPoint)
  const [footerHeight, setFooterHeight] = useState(0)
  const keyboardInset = useKeyboardInset(open)
  // Estado y no `useRef`: el pie vive en un portal que se monta después del primer render, y solo
  // un callback ref nos avisa cuando el nodo existe para engancharle el ResizeObserver.
  const [footerNode, setFooterNode] = useState<HTMLDivElement | null>(null)
  const hasFooter = footer != null

  useEffect(() => {
    // A controlled drawer can be reopened without Vaul emitting a new snap event.
    // Resetting here guarantees that each opening starts at the requested detent.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setActiveSnapPoint(initialPoint)
  }, [initialPoint, open])

  useEffect(() => {
    if (!footerNode || typeof ResizeObserver === 'undefined') return

    const updateFooterHeight = () => {
      setFooterHeight(Math.ceil(footerNode.getBoundingClientRect().height))
    }
    const observer = new ResizeObserver(updateFooterHeight)
    observer.observe(footerNode)
    updateFooterHeight()

    return () => observer.disconnect()
  }, [footerNode])

  useEffect(() => {
    // Con el teclado abierto hace falta la hoja entera para que el pie quede sobre él.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (keyboardInset > 0) setActiveSnapPoint(EXPANDED_SNAP)
  }, [keyboardInset])

  function handleBodyScroll(event: UIEvent<HTMLDivElement>) {
    if (activeSnapPoint === COMPACT_SNAP && event.currentTarget.scrollTop > 0) {
      setActiveSnapPoint(EXPANDED_SNAP)
    }
  }

  const bottomClearance = `calc(max(${footerHeight}px, ${FOOTER_FLOOR}) + ${keyboardInset}px + ${FOOTER_GAP})`

  const guard = useDirtyGuard({ open, onOpenChange, isDirty })

  // Con `dismissible={false}` vaul solo cierra controlando `open`: la X y Escape llaman aquí.
  async function requestClose() {
    if (onRequestClose) {
      if (await onRequestClose()) onOpenChange(false)
      return
    }
    await guard.requestClose()
  }

  function keepFooterInteractionInsideDrawer(event: Event) {
    // The footer lives in its own portal (outside Content) so it can stay pinned to the
    // viewport bottom across snap points. Vaul/Radix would treat a tap on it as an
    // "interact outside" and dismiss the drawer, so we cancel that for footer taps.
    const target = event.target
    if (target instanceof Node && footerNode?.contains(target)) {
      event.preventDefault()
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={[COMPACT_SNAP, EXPANDED_SNAP]}
      activeSnapPoint={activeSnapPoint}
      setActiveSnapPoint={setActiveSnapPoint}
      fadeFromIndex={1}
      snapToSequentialPoint
      repositionInputs={false}
      noBodyStyles
      shouldScaleBackground={false}
    >
      <DrawerContent
        className="h-[calc(100dvh-var(--safe-area-top))] max-h-[calc(100dvh-var(--safe-area-top))]"
        onInteractOutside={keepFooterInteractionInsideDrawer}
        onRequestClose={requestClose}
        showHandle
      >
        <DrawerHeader className="relative shrink-0 border-b p-4 pr-16">
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="absolute right-2 top-1 h-11 w-11"
            onClick={requestClose}
          >
            <X className="h-5 w-5" />
            <span className="sr-only">Cerrar</span>
          </Button>
        </DrawerHeader>
        <div
          {...guard.dirtyProps}
          className={cn(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 [-webkit-overflow-scrolling:touch]',
            contentClassName,
          )}
          style={
            hasFooter
              ? {
                  // La altura medida del pie ya incluye el área segura; se suma el teclado (el pie
                  // sube con él) y un margen. El mínimo solo cubre el primer pintado, antes de medir.
                  paddingBottom: bottomClearance,
                  scrollPaddingBottom: bottomClearance,
                }
              : undefined
          }
          onScroll={handleBodyScroll}
        >
          {children}
        </div>
      </DrawerContent>
      {hasFooter ? (
        <DrawerPortal>
          <DrawerFooter
            ref={setFooterNode}
            // pointer-events-auto is required: a modal Radix dialog sets pointer-events:none
            // on everything outside Content, which would otherwise swallow taps on the footer.
            className="pointer-events-auto fixed inset-x-0 z-[60] w-full"
            style={{ bottom: keyboardInset }}
          >
            {footer}
          </DrawerFooter>
        </DrawerPortal>
      ) : null}
    </Drawer>
  )
}
