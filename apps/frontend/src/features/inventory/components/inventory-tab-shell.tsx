import type { ReactNode } from 'react'
import { PageSurface } from '@/shared/ui/page-surface'
import { PageToolbar } from '@/shared/ui/page-toolbar'

export function InventoryTabShell({
  title,
  description,
  actions,
  mobileCompact = false,
  children,
}: {
  title: string
  description?: string
  actions?: ReactNode
  mobileCompact?: boolean
  children: ReactNode
}) {
  return (
    <PageSurface
      variant="plain"
      padding="none"
      className={mobileCompact ? 'space-y-3 md:space-y-4' : 'space-y-4'}
    >
      <span className="sr-only">{title}. {description}</span>
      {actions ? <PageToolbar className="px-0" actions={actions} /> : null}
      {children}
    </PageSurface>
  )
}
