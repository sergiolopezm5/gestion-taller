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
        'flex h-full min-h-0 w-[85vw] max-w-[340px] shrink-0 snap-start flex-col border-r bg-background first:border-l lg:min-w-[345px] lg:max-w-none lg:flex-1',
        isOver && 'bg-info/[0.035] ring-2 ring-inset ring-info/20',
        className,
      )}
    >
      <div className="sticky top-0 z-10 border-b bg-background/95 px-3 py-2.5 backdrop-blur">{header}</div>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3 [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch]">
          {children}
        </div>
      </SortableContext>
    </section>
  )
}
