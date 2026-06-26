import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function ListPageHeader({
  title,
  description,
  controls,
  desktopAction,
  className,
  mobileClassName,
}: {
  title: string
  description?: ReactNode
  controls?: ReactNode
  desktopAction?: ReactNode
  className?: string
  mobileClassName?: string
}) {
  return (
    <header className={className}>
      <div className="hidden items-end justify-between gap-4 md:flex">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description ? (
            <div className="mt-1 text-sm text-muted-foreground">{description}</div>
          ) : null}
        </div>
        {controls || desktopAction ? (
          <div className="flex shrink-0 items-center gap-2">
            {controls}
            {desktopAction}
          </div>
        ) : null}
      </div>

      {controls ? (
        <div
          className={cn(
            '-mx-4 -mt-4 flex min-w-0 items-center gap-2 border-y bg-white px-3 py-2.5 md:hidden',
            mobileClassName,
          )}
        >
          {controls}
        </div>
      ) : null}
    </header>
  )
}
