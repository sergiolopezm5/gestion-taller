import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

type PageToolbarProps = HTMLAttributes<HTMLDivElement> & {
  viewOptions?: ReactNode
  search?: ReactNode
  filters?: ReactNode
  actions?: ReactNode
}

export function PageToolbar({
  viewOptions,
  search,
  filters,
  actions,
  children,
  className,
  ...props
}: PageToolbarProps) {
  return (
    <div
      role="toolbar"
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-2 border-b bg-background px-3 py-2 lg:px-4',
        className,
      )}
      {...props}
    >
      {viewOptions ? <div className="order-1 shrink-0 lg:order-none">{viewOptions}</div> : null}
      {search ? (
        <div className="order-3 min-w-0 basis-full lg:order-none lg:min-w-[12rem] lg:basis-auto lg:flex-1">
          {search}
        </div>
      ) : null}
      {filters ? <div className="order-4 min-w-0 lg:order-none">{filters}</div> : null}
      {children ? (
        <div className="order-4 flex min-w-0 flex-1 flex-wrap items-center gap-2 lg:order-none">
          {children}
        </div>
      ) : null}
      {actions ? (
        <div className="order-2 ml-auto flex shrink-0 items-center gap-2 lg:order-none">{actions}</div>
      ) : null}
    </div>
  )
}
