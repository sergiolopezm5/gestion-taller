import { useEffect, useRef, useState, type ReactNode, type UIEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPortal,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'

const COMPACT_SNAP = 0.45
const EXPANDED_SNAP = 1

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
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  initialSnap?: 'compact' | 'expanded'
  contentClassName?: string
  onRequestClose?: () => boolean | Promise<boolean>
}) {
  const initialPoint = initialSnap === 'compact' ? COMPACT_SNAP : EXPANDED_SNAP
  const [activeSnapPoint, setActiveSnapPoint] = useState<number | string | null>(initialPoint)
  const [footerHeight, setFooterHeight] = useState(0)
  const [keyboardInset, setKeyboardInset] = useState(0)
  const footerRef = useRef<HTMLDivElement>(null)
  const hasFooter = footer != null

  useEffect(() => {
    // A controlled drawer can be reopened without Vaul emitting a new snap event.
    // Resetting here guarantees that each opening starts at the requested detent.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setActiveSnapPoint(initialPoint)
  }, [initialPoint, open])

  useEffect(() => {
    const footerElement = footerRef.current
    if (!open || !hasFooter || !footerElement || typeof ResizeObserver === 'undefined') {
      return
    }

    const updateFooterHeight = () => {
      setFooterHeight(Math.ceil(footerElement.getBoundingClientRect().height))
    }
    const observer = new ResizeObserver(updateFooterHeight)
    observer.observe(footerElement)
    updateFooterHeight()

    return () => observer.disconnect()
  }, [hasFooter, open])

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !window.visualViewport) {
      return
    }

    const viewport = window.visualViewport
    const updateKeyboardInset = () => {
      const obscuredHeight = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      )
      const nextInset = obscuredHeight > 80 ? Math.round(obscuredHeight) : 0
      setKeyboardInset(nextInset)
      // While the keyboard is open we need the whole sheet on screen so the footer
      // can sit right above it; the compact detent would push content behind the keyboard.
      if (nextInset > 0) setActiveSnapPoint(EXPANDED_SNAP)
    }

    updateKeyboardInset()
    viewport.addEventListener('resize', updateKeyboardInset)
    viewport.addEventListener('scroll', updateKeyboardInset)

    return () => {
      viewport.removeEventListener('resize', updateKeyboardInset)
      viewport.removeEventListener('scroll', updateKeyboardInset)
    }
  }, [open])

  function handleBodyScroll(event: UIEvent<HTMLDivElement>) {
    if (activeSnapPoint === COMPACT_SNAP && event.currentTarget.scrollTop > 0) {
      setActiveSnapPoint(EXPANDED_SNAP)
    }
  }

  async function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      onOpenChange(true)
      return
    }
    const canClose = (await onRequestClose?.()) ?? true
    if (canClose) onOpenChange(false)
  }

  function keepFooterInteractionInsideDrawer(event: Event) {
    // The footer lives in its own portal (outside Content) so it can stay pinned to the
    // viewport bottom across snap points. Vaul/Radix would treat a tap on it as an
    // "interact outside" and dismiss the drawer, so we cancel that for footer taps.
    const target = event.target
    if (target instanceof Node && footerRef.current?.contains(target)) {
      event.preventDefault()
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={handleOpenChange}
      snapPoints={[COMPACT_SNAP, EXPANDED_SNAP]}
      activeSnapPoint={activeSnapPoint}
      setActiveSnapPoint={setActiveSnapPoint}
      fadeFromIndex={1}
      snapToSequentialPoint
      repositionInputs={false}
      shouldScaleBackground={false}
    >
      <DrawerContent
        className="h-[calc(100dvh-var(--safe-area-top))] max-h-[calc(100dvh-var(--safe-area-top))]"
        onInteractOutside={keepFooterInteractionInsideDrawer}
      >
        <DrawerHeader className="relative shrink-0 border-b px-4 pb-3 pt-3 pr-16">
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          <DrawerClose asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="absolute right-2 top-1 h-11 w-11"
            >
              <X className="h-5 w-5" />
              <span className="sr-only">Cerrar</span>
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <div
          className={cn(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 [-webkit-overflow-scrolling:touch]',
            contentClassName,
          )}
          style={
            hasFooter
              ? {
                  // A fixed-height floor guards against a racy/zero ResizeObserver measurement so the
                  // last field always clears the fixed footer; the measured height takes over when larger.
                  paddingBottom: `calc(max(${footerHeight}px, 5.5rem) + 0.75rem)`,
                  scrollPaddingBottom: `calc(max(${footerHeight}px, 5.5rem) + 0.75rem)`,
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
            ref={footerRef}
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
