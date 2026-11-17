import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import type { UniqueIdentifier } from '@dnd-kit/core'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

type KanbanCardProps = {
  id: UniqueIdentifier
  columnId: string
  disabled?: boolean
  className?: string
  onClick?: () => void
  children: ReactNode
}

function transformStyle(transform?: { x: number; y: number } | null) {
  if (!transform) return undefined
  return {
    transform: `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`,
  }
}

export function KanbanCard({ id, columnId, disabled, className, onClick, children }: KanbanCardProps) {
  const isMobile = useIsMobile()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
    data: { type: 'card', columnId },
  })
  const wasDraggingRef = useRef(false)
  const suppressClickUntilRef = useRef(0)

  useEffect(() => {
    if (isDragging) {
      wasDraggingRef.current = true
      return
    }

    if (wasDraggingRef.current) {
      suppressClickUntilRef.current = Date.now() + 250
      wasDraggingRef.current = false
    }
  }, [isDragging])

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!onClick) return
    if (Date.now() < suppressClickUntilRef.current) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    onClick()
  }

  return (
    <div
      ref={setNodeRef}
      style={{ ...transformStyle(transform), transition }}
      className={cn(
        'relative rounded-surface focus-visible:outline-none focus-visible:shadow-focus',
        isDragging && 'opacity-60',
        !disabled && !isMobile && 'cursor-grab touch-none active:cursor-grabbing',
        !disabled && isMobile && 'select-none [-webkit-touch-callout:none]',
        className,
      )}
      onClick={handleClick}
      onContextMenu={(event) => {
        if (!disabled && isMobile) event.preventDefault()
      }}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  )
}
