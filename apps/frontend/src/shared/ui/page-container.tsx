import type { ElementType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type PageContainerVariant = 'standard' | 'flush' | 'viewport'
type LegacyPageContainerSize = 'default' | 'none'

const PAGE_CONTAINER_VARIANT_CLASSES: Record<PageContainerVariant, string> = {
  standard: 'px-3 py-3 lg:px-4 lg:py-4',
  flush: '',
  viewport: 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden',
}

export function PageContainer({
  as: Component = 'section',
  children,
  className,
  variant,
  size,
}: {
  as?: ElementType
  children: ReactNode
  className?: string
  variant?: PageContainerVariant
  /** @deprecated Prefer `variant`. Kept to avoid breaking existing screens. */
  size?: LegacyPageContainerSize
}) {
  const resolvedVariant = variant ?? (size === 'none' ? 'flush' : 'standard')

  return (
    <Component className={cn(PAGE_CONTAINER_VARIANT_CLASSES[resolvedVariant], className)}>
      {children}
    </Component>
  )
}
