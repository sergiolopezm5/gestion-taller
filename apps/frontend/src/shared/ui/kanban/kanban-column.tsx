import type { ReactNode } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useDroppable } from '@dnd-kit/core'
import { cn } from '@/lib/utils'

type KanbanColumnProps = {
  id: string
  itemIds: string[]
  header: ReactNode
  children: ReactNode
  className?: string
}

export function KanbanColumn({ id, itemIds, header, children, className }: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column:${id}`,
    data: { type: 'column', columnId: id },
  })

  return (
    <section
      ref={setNodeRef}
      className={cn(
        'flex h-full min-h-0 w-[min(calc(100vw-2rem),340px)] shrink-0 flex-col rounded-xl border bg-card md:min-h-[360px] md:w-[320px]',
        isOver && 'border-primary/60 ring-2 ring-primary/20',
        className,
      )}
    >
      <div className="sticky top-0 z-10 rounded-t-xl border-b bg-card/95 px-4 py-3 backdrop-blur">{header}</div>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain p-2.5 [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] md:min-h-[120px] md:gap-3 md:p-3">
          {children}
        </div>
      </SortableContext>
    </section>
  )
}
