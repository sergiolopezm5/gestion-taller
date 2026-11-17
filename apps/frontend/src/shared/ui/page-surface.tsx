import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

type PageSurfaceVariant = 'plain' | 'bordered' | 'card'
type PageSurfacePadding = 'none' | 'compact' | 'default'

const VARIANT_CLASSES: Record<PageSurfaceVariant, string> = {
  plain: 'bg-background',
  bordered: 'rounded-surface border bg-background',
  card: 'rounded-surface border bg-card shadow-card',
}

const PADDING_CLASSES: Record<PageSurfacePadding, string> = {
  none: '',
  compact: 'p-3',
  default: 'p-3 lg:p-4',
}

export function PageSurface({
  variant = 'bordered',
  padding = 'default',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  variant?: PageSurfaceVariant
  padding?: PageSurfacePadding
}) {
  return (
    <div
      className={cn(VARIANT_CLASSES[variant], PADDING_CLASSES[padding], className)}
      {...props}
    />
  )
}
