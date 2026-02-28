import type { ElementType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

type PageContainerSize = 'default' | 'none'

const PAGE_CONTAINER_SIZE_CLASSES: Record<PageContainerSize, string> = {
  default: 'px-4 py-4 md:px-6 md:py-6',
  none: '',
}

export function PageContainer({
  as: Component = 'section',
  children,
  className,
  size = 'default',
}: {
  as?: ElementType
  children: ReactNode
  className?: string
  size?: PageContainerSize
}) {
  return (
    <Component className={cn(PAGE_CONTAINER_SIZE_CLASSES[size], className)}>
      {children}
    </Component>
  )
}
