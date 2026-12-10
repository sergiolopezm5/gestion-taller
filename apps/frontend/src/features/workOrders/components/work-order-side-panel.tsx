import { useEffect, useRef } from 'react'
import { FileText } from 'lucide-react'
import { WorkOrderInfoPanel } from '@/features/workOrders/components/work-order-info-panel'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'
import { useMediaQuery } from '@/shared/hooks/use-media-query'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: WorkOrderDetail
  desktopWidth?: number
  desktopMinWidth?: number
  desktopMaxWidth?: number
  onDesktopWidthChange?: (width: number) => void
  showDesktopResizeHandle?: boolean
}

/**
 * Right-hand panel with the work order general info. Renders as a fixed,
 * resizable aside on the XL split layout and as a drawer below it.
 * Entity editing (service/labor/part) lives in dedicated modal editors.
 */
export function WorkOrderSidePanel(props: Props) {
  const {
    open,
    onOpenChange,
    order,
    desktopWidth = 380,
    desktopMinWidth = 320,
    desktopMaxWidth = 520,
    onDesktopWidthChange,
    showDesktopResizeHandle = false,
  } = props
  const isDesktopSplit = useMediaQuery('(min-width: 1280px)')
  const resizeCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.()
    }
  }, [])

  if (isDesktopSplit) {
    return (
      <aside className="hidden h-full min-w-0 xl:block">
        <div className="relative h-full overflow-hidden border-l bg-white">
          {showDesktopResizeHandle && onDesktopWidthChange ? (
            <button
              type="button"
              aria-label="Redimensionar panel lateral"
              className="absolute inset-y-0 left-0 z-30 hidden w-3 -translate-x-1.5 cursor-col-resize bg-transparent xl:block"
              onDoubleClick={() => onDesktopWidthChange(380)}
              onPointerDown={(event) => {
                if (event.button !== 0) return
                event.preventDefault()

                const startX = event.clientX
                const startWidth = desktopWidth

                document.body.classList.add('cursor-col-resize', 'select-none')

                const onMove = (moveEvent: PointerEvent) => {
                  const deltaX = moveEvent.clientX - startX
                  const next = Math.min(
                    desktopMaxWidth,
                    Math.max(desktopMinWidth, Math.round(startWidth - deltaX)),
                  )
                  onDesktopWidthChange(next)
                }

                const cleanup = () => {
                  window.removeEventListener('pointermove', onMove)
                  window.removeEventListener('pointerup', onUp)
                  window.removeEventListener('pointercancel', onUp)
                  document.body.classList.remove('cursor-col-resize', 'select-none')
                  if (resizeCleanupRef.current === cleanup) {
                    resizeCleanupRef.current = null
                  }
                }

                const onUp = () => {
                  cleanup()
                }

                resizeCleanupRef.current?.()
                resizeCleanupRef.current = cleanup
                window.addEventListener('pointermove', onMove)
                window.addEventListener('pointerup', onUp, { once: true })
                window.addEventListener('pointercancel', onUp, { once: true })
              }}
            >
              <span className="sr-only">Arrastrar para cambiar ancho</span>
              <span className="absolute inset-y-6 left-1/2 w-px -translate-x-1/2 bg-border/60" />
            </button>
          ) : null}
          <div className="flex h-full flex-col">
            <div className="flex items-center gap-2 border-b bg-muted/10 px-4 py-3">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <h3 className="truncate text-lg font-semibold text-foreground">Orden de trabajo</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <WorkOrderInfoPanel order={order} />
            </div>
          </div>
        </div>
      </aside>
    )
  }

  return (
    <AdaptiveDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Orden de trabajo"
      isDirty={false}
      initialSnap="compact"
      contentClassName="p-0"
    >
      <div className="p-3">
        <WorkOrderInfoPanel order={order} />
      </div>
    </AdaptiveDrawer>
  )
}
