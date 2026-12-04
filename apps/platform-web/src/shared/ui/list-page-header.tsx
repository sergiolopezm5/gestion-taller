import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PageToolbar } from '@/shared/ui/page-toolbar'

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
  const toolbarContent = controls || desktopAction

  if (!toolbarContent) {
    return description ? (
      <p className={cn('sr-only', className)}>{description}</p>
    ) : null
  }

  return (
    <PageToolbar
      aria-label={`Acciones de ${title}`}
      className={cn('-mx-3 -mt-3 mb-4 lg:-mx-4 lg:-mt-4', className, mobileClassName)}
      search={controls ? <div className="flex min-w-0 flex-wrap items-center gap-2">{controls}</div> : undefined}
      actions={desktopAction ? <div className="hidden md:flex">{desktopAction}</div> : undefined}
    />
  )
}
